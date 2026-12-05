/* VHS Video Lab 0.1 — standalone experiment. No uploads; separate from photo app.
 * 23 built-in films + exact Lightroom XMP approximation from VHS Glitch Studio.
 * Video signal: VHSPhotoEngine (original JS stage). Rust/WASM ntsc-rs integration pending.
 */
'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 const glitchMeta=window.VHSVideoGlitchFX.EFFECTS;
 const glitchDefaults=Object.fromEntries(glitchMeta.map(d=>[d.id,d.default]));
 const correction=window.VHSVideoCorrection;
 const flash=window.VHSVideoFlash,flashShadow=window.VHSVideoFlashShadow;
 const defaults={flash:flash.defaults(),correction:correction.defaults(),masterBypass:false,vhsEnabled:true,filmEnabled:false,glitchEnabled:true,preset:'classic',master:65,
  mode:'vhs',modeStrength:75,tape:'used',signalWidth:'auto',eventDensity:48,glitchStrength:85,
  fxMode:'classic',music:{bassEffect:'vhold',highEffect:'dropouts',sensitivity:60,threshold:25,strength:85,release:35},timelineEvents:[],timelineStrength:85,
  mix:{videoEnabled:true,musicEnabled:true,videoVolume:100,musicVolume:75,musicStart:0,musicOffset:0,musicTrimEnd:0,musicLoop:true,fadeIn:0,fadeOut:0},
  selectedTrack:null,holdEvents:[],holdBalance:50,keyframesEnabled:true,keyframes:[],creative:window.VHSVideoCreative.defaults(),cassettes:[],selectedCassetteId:null,
  filmDamage:{enabled:false,type:'edge-left',leak:70,dust:23,grain:30,scratches:22,flicker:23,halation:30},
  speed:'SP',filmId:'builtin:Нейтральный / без плёнки',filmStrength:85,
  signal:{chromaBleed:52,composite:35,edgeWave:38,tracking:54,noise:38,chromaLoss:15,ringing:19},
  glitches:glitchDefaults,
  audio:{enabled:false,mode:'linear',strength:65,hiss:48,wow:42,flutter:32,drop:32,saturation:28},
  camera:{rec:false,play:false,battery:false,date:false,counter:false,zoom:false,modeInfo:false,focus:false,frame:false,frameSize:100,frameColor:'white',
   text:'PM 10:28 | JUN 16 1995',clockStart:'1995-06-16T22:28:00',zoomValue:3,
   positions:{rec:'left-top',play:'left-top',battery:'right-top',date:'right-bottom',counter:'left-bottom',zoom:'right-bottom',modeInfo:'right-top',focus:'left-bottom'},
   sizes:{rec:125,play:125,battery:125,date:125,counter:105,zoom:105,modeInfo:105,focus:105},batteryLevel:'LOW'},
  size:'480',fps:30,exportFpsV2:true,exportScope:'30',keepAudio:true,seed:91823710};
 let saved=null;
 try{saved=JSON.parse(localStorage.getItem('vhs.video.settings')||'null')}catch{}
 const state={...defaults,...(saved||{}),signal:{...defaults.signal,...(saved?.signal||{})},glitches:{...glitchDefaults,...(saved?.glitches||{})},music:{...defaults.music,...(saved?.music||{})},mix:{...defaults.mix,...(saved?.mix||{})},selectedTrack:saved?.selectedTrack||null,holdEvents:(Array.isArray(saved?.holdEvents)?saved.holdEvents.slice(0,150):[]).filter(e=>e&&Number.isFinite(e.start)&&Number.isFinite(e.end)&&Number.isInteger(e.clip)).map(e=>({...e,blend:Number.isFinite(Number(e.blend))?clamp(Number(e.blend),0,100):0})),holdBalance:clamp(Number(saved?.holdBalance??50)||0,0,100),keyframesEnabled:saved?.keyframesEnabled!==false,keyframes:window.VHSVideoKeyframes.normalizeAll(saved?.keyframes),creative:window.VHSVideoCreative.hydrate(saved?.creative),cassettes:(Array.isArray(saved?.cassettes)?saved.cassettes.slice(0,80):[]),filmDamage:{...defaults.filmDamage,...(saved?.filmDamage||{})},timelineEvents:(Array.isArray(saved?.timelineEvents)?saved.timelineEvents.slice(0,150):[]).map(e=>window.VHSVideoSpecialModes.cleanEvent(e)).filter(Boolean),audio:{...defaults.audio,...(saved?.audio||{})},camera:{...defaults.camera,...(saved?.camera||{}),positions:{...defaults.camera.positions,...(saved?.camera?.positions||{})},sizes:{...defaults.camera.sizes,...(saved?.camera?.sizes||{})}}};
 // Upgrade the old 15-fps default once; explicit future selections are preserved.
 if(!saved?.exportFpsV2&&Number(state.fps)===15)state.fps=30;
 state.fps=[15,24,30].includes(Number(state.fps))?Number(state.fps):30;
 state.exportFpsV2=true;
 state.correction=correction.normalize(saved?.correction);
 state.flash=flash.hydrate(saved?.flash);
 // Remove the obsolete persistent bypass: new effects must remain usable.
 state.masterBypass=false;
 const LAST_FX_KEY='vhs.video.last-effects.v1';
 let lastFxSnapshot=null;
 const CASSETTE_BACKUP_KEY='vhs.video.cassette-before.v1';
 let cassetteBefore=null;
 try{
  const record=JSON.parse(localStorage.getItem(CASSETTE_BACKUP_KEY)||'null');
  if(record?.version===1&&record.settings&&typeof record.settings==='object')cassetteBefore=record.settings;
 }catch{}
 try{
  const item=JSON.parse(localStorage.getItem(LAST_FX_KEY)||'null');
  if(item?.version===1&&item.settings&&typeof item.settings==='object')lastFxSnapshot=item;
 }catch{}
 // Old network tracks cannot be restored: v0.6 supports only local files.
 if(state.selectedTrack&&!['file','video'].includes(state.selectedTrack.kind))state.selectedTrack=null;
 let sourceUrl='',file=null,clips=[],clipIndex=0,builtin={},bundledXMP=[],sharedXMP=[],importedXMP=[],profiles=[],favoriteIds=[],filmGallery=null;
 let importedDB=null,recording=null,recordStream=null,exportBlob=null,exportMime='',exportOriginalFile=false;
 let downloadUrl='',exportStopRequested=false,audioContext=null,audioSource=null,audioMonitor=null;
 let lastExportUi=0,lastExportFrameAt=0,exportSlowFrames=0;
 let preciseJob=null,preciseAudio=null;
 let lastDraw=0,framePending=false,loopId=0,renderBusy=false,seedHistory=[],audioErrorShown=false,videoUI=null;
 const source=$('source'),preview=$('preview'),recordCanvas=$('recordCanvas'),stage=preview.getContext('2d',{alpha:false});
 const previewProcessor=window.VHSVideoGlitchFX.createProcessor();
 const exportProcessor=window.VHSVideoGlitchFX.createProcessor();
 const audioEngine=window.VHSVideoTapeAudio.create(source);
 const signalCanvas=document.createElement('canvas');
 const signalContext=signalCanvas.getContext('2d',{willReadFrequently:true});
 const filmGPU=window.VideoFilmCore?.createGPU?.();
 const damageGPU=window.VHSVideoFilmDamage.createGPU();
 // Fixed high-detail preview, independent of effect selection.
 const PREVIEW_LONG_SIDE=1920;
 const correctionRenderer=correction.create();
 const correctedActive=()=>correction.active(state.correction);
 function clipBounds(index=clipIndex){const clip=clips[index];return correction.bounds(index===clipIndex&&Number.isFinite(source.duration)?source.duration:clip?.duration,clip?.trim);}
 function clipIsTrimmed(index=clipIndex){const clip=clips[index];return correction.trimmed(index===clipIndex&&Number.isFinite(source.duration)?source.duration:clip?.duration||0,clip?.trim);}
 const previewLoop=()=>!recording&&clips.length===1&&!clipIsTrimmed();
 let advancingClip=false;
 function syncCorrectionUI(){
  const b=clipBounds(),d=Number(source.duration)||0,clip=clips[clipIndex];
  for(const [id,value] of Object.entries(state.correction)){const input=$('correct-'+id);if(!input)continue;if(input.type==='checkbox')input.checked=!!value;else input.value=String(value);const output=$('correctValue-'+id);if(output)output.textContent=String(value)+(id==='angle'?'°':id==='exposure'?' EV':'');}
  $('correctRotateValue').textContent=state.correction.rotate+'°';
  $('correctTrimName').textContent=clip?'Клип '+(clipIndex+1)+' / '+clips.length+' · '+clip.file.name:'Выбери видео';
  for(const [id,val] of [['correctTrimStart',b.start],['correctTrimEnd',b.end],['correctTrimStartNum',b.start],['correctTrimEndNum',b.end]]){const n=$(id);n.max=String(d);n.value=String(Number(val.toFixed(2)));n.disabled=!clip||!d||!!recording;}
  $('correctTrimDuration').textContent=b.length?b.length.toFixed(2)+' сек · исходник '+d.toFixed(2)+' сек':'—';
  const [w,h]=videoDimensions(Number(state.size)||1920);$('correctOutput').textContent=file?w+' × '+h+' px при выбранном качестве экспорта':'—';
 }
 function correctionChanged(){if(recording)return;persist();syncCorrectionUI();resetFrameHistory();renderCurrentFrame();syncSectionLights();}
 function mountCorrection(){
  const host=$('correctColorControls');
  function slider(parent,id,label,min,max,step){const wrap=document.createElement('div');wrap.className='control';const head=document.createElement('div');head.className='controlHead';const name=document.createElement('strong');name.textContent=label;const output=document.createElement('em');output.id='correctValue-'+id;head.append(name,output);const input=document.createElement('input');input.type='range';input.id='correct-'+id;input.min=min;input.max=max;input.step=step;input.value=state.correction[id];input.setAttribute('aria-label',label);input.oninput=()=>{if(recording){input.value=state.correction[id];return;}state.correction[id]=Number(input.value);correctionChanged();};wrap.append(head,input);parent.append(wrap);}
  for(const args of correction.controls)slider(host,...args);
  for(const args of [['angle','Точный угол',-45,45,.1],['left','Обрезать слева, %',0,45,1],['right','Обрезать справа, %',0,45,1],['top','Обрезать сверху, %',0,45,1],['bottom','Обрезать снизу, %',0,45,1]])slider($('correctGeometryControls'),...args);
  for(const [id,delta] of [['correctRotateLeft',-90],['correctRotateRight',90],['correctRotate180',180]])$(id).onclick=()=>{if(recording)return;state.correction.rotate=(state.correction.rotate+delta+360)%360;correctionChanged();};
  for(const id of ['flipX','flipY','aspect'])$('correct-'+id).onchange=()=>{if(recording){syncCorrectionUI();return;}state.correction[id]=id==='aspect'?$('correct-'+id).value:$('correct-'+id).checked;correctionChanged();};
  $('correctResetColor').onclick=()=>{if(recording)return;for(const [id] of correction.controls)state.correction[id]=0;correctionChanged();};
  $('correctResetGeometry').onclick=()=>{if(recording)return;const before=state.correction;state.correction=correction.defaults();for(const [id] of correction.controls)state.correction[id]=before[id];correctionChanged();};
  function setTrim(edge,value){if(recording||!clips[clipIndex]||!Number.isFinite(source.duration))return;const d=source.duration,b=clipBounds(),v=Number(value);if(!Number.isFinite(v))return;const min=Math.min(.1,d);const trim={start:edge==='start'?clamp(v,0,b.end-min):b.start,end:edge==='end'?clamp(v,b.start+min,d):b.end};clips[clipIndex].trim=trim;source.loop=previewLoop();state.exportScope='full';$('exportScope').value='full';if(source.currentTime<trim.start||source.currentTime>=trim.end)source.currentTime=trim.start;syncCorrectionUI();updateTime();videoUI?.sync();persist();resetFrameHistory();renderCurrentFrame();syncSectionLights();}
  for(const [id,edge] of [['correctTrimStart','start'],['correctTrimEnd','end'],['correctTrimStartNum','start'],['correctTrimEndNum','end']])$(id).addEventListener(id.endsWith('Num')?'change':'input',()=>setTrim(edge,$(id).value));
  $('correctTrimUseStart').onclick=()=>setTrim('start',source.currentTime);$('correctTrimUseEnd').onclick=()=>setTrim('end',source.currentTime);
  $('correctTrimReset').onclick=()=>{if(recording||!clips[clipIndex])return;delete clips[clipIndex].trim;source.loop=previewLoop();syncCorrectionUI();updateTime();videoUI?.sync();syncSectionLights();};
  syncCorrectionUI();
 }
 const transitions=window.VHSTransitions;
 const outgoing=document.createElement('canvas'),incoming=document.createElement('canvas'),fittedOutgoing=document.createElement('canvas');
 let transitionJoin=-1,workerFrameTime=0;
 function clearClipTransition(){transitionJoin=-1;outgoing.width=outgoing.height=2;}
 function activeClipTransition(time){const t=clips[clipIndex-1]?.transition,b=clipBounds(),local=time-b.start;return transitionJoin===clipIndex&&local>=0&&local<transitions.duration(t,b.length)?t:null;}
 function captureClipTransition(index){
  clearClipTransition();const t=clips[clipIndex]?.transition;
  if(!transitions||index!==clipIndex+1||!transitions.duration(t,clipBounds(index).length))return;
  const native=$('videoStage').querySelector('.stageCanvas').classList.contains('native-clean');
  const media=recording?recordCanvas:native?source:preview;
  const w=recording?recordCanvas.width:preview.width,h=recording?recordCanvas.height:preview.height;
  if(!w||!h)return;outgoing.width=w;outgoing.height=h;
  transitions.fitted(outgoing.getContext('2d'),media,w,h);transitionJoin=index;
 }
 function applyClipTransition(canvas,time){
  if(!transitions||(canvas===preview&&comparisonHeld))return;
  const t=activeClipTransition(time);if(!t)return;
  const w=canvas.width,h=canvas.height;
  if(incoming.width!==w)incoming.width=w;if(incoming.height!==h)incoming.height=h;
  incoming.getContext('2d').drawImage(canvas,0,0);
  let before=outgoing;
  if(outgoing.width!==w||outgoing.height!==h){if(fittedOutgoing.width!==w||fittedOutgoing.height!==h){fittedOutgoing.width=w;fittedOutgoing.height=h;}transitions.fitted(fittedOutgoing.getContext('2d'),outgoing,w,h);before=fittedOutgoing;}
  transitions.render(canvas.getContext('2d'),before,incoming,(time-clipBounds().start)/transitions.duration(t,clipBounds().length),t.type,w,h);
 }
 function refreshClipTransitions(){
  const panel=$('clipTransitionsPanel');if(!panel||!transitions)return;panel.hidden=clips.length<2;
  $('clipTransitionType').disabled=!!recording;$('clipTransitionSeconds').disabled=!!recording;$('clipTransitionApply').disabled=!!recording;
  const list=$('clipTransitionList');list.replaceChildren();
  for(let i=0;i<clips.length-1;i++)transitions.row(list,(i+1)+' → '+(i+2),clips[i].transition||transitions.spec('none',.5),value=>{clips[i].transition=value;if(value.type!=='none'){state.exportScope='full';$('exportScope').value='full';}persist();renderCurrentFrame();},!!recording);
 }
 let lastRenderedMediaTime=-1,lastAudioSync=0;
 let worker=null,workerBusy=false,workerDisabled=false,workerGeneration=0,workerNeedsRefresh=false,workerTimeout=0;
 function invalidateWorker(){workerGeneration++;if(workerBusy)workerNeedsRefresh=true;}
 function disableWorker(){
  clearTimeout(workerTimeout);worker?.terminate();worker=null;workerBusy=false;workerDisabled=true;
  if(!recording)renderCurrentFrame();
 }
 function getPreviewWorker(){
  if(workerDisabled||typeof Worker!=='function')return null;
  if(worker)return worker;
  try{
   worker=new Worker('./preview-worker.js?v=0.9.43');
   worker.onerror=disableWorker;
   worker.onmessage=({data:d})=>{
    clearTimeout(workerTimeout);workerBusy=false;
    if(d.error){console.warn('Background video processing:',d.error);disableWorker();return;}
    if(d.generation===workerGeneration&&!recording&&file&&source.readyState>=2){
     const img=new ImageData(new Uint8ClampedArray(d.buffer),d.w,d.h);
     if(d.w===preview.width&&d.h===preview.height)stage.putImageData(img,0,0);
     else{
      if(signalCanvas.width!==d.w)signalCanvas.width=d.w;
      if(signalCanvas.height!==d.h)signalCanvas.height=d.h;
      signalContext.putImageData(img,0,0);
      stage.drawImage(signalCanvas,0,0,preview.width,preview.height);
     }
     $('videoStage').querySelector('.stageCanvas').classList.remove('native-clean');
     applyClipTransition(preview,workerFrameTime);videoUI?.render();
    }
    if(workerNeedsRefresh){workerNeedsRefresh=false;if(!recording)renderCurrentFrame();}
   };
   return worker;
  }catch(e){workerDisabled=true;return null;}
 }
 function queuePreviewWorker(image,w,h,frameState,holdVideo,atTime,liveValues={}){
  if(flash.active(state.flash))return false;
  const target=getPreviewWorker();if(!target)return false;
  if(workerBusy){workerNeedsRefresh=true;return true;}
  const film=frameState.filmEnabled?selectedFilm():null,c=frameState.creative||{};
  const reduced={masterBypass:state.masterBypass,filmEnabled:frameState.filmEnabled,filmStrength:frameState.filmStrength,
   filmDamage:frameState.filmDamage,fxMode:frameState.fxMode,vhsEnabled:frameState.vhsEnabled,master:frameState.master,
   tape:state.tape,preset:state.preset,signal:frameState.signal,speed:state.speed,
   glitchEnabled:frameState.glitchEnabled,glitchStrength:frameState.glitchStrength,glitches:frameState.glitches,
   eventDensity:frameState.eventDensity,mode:state.mode,modeStrength:state.modeStrength,creative:{look:c.look,aging:c.aging}};
  const splicePulse=Math.max(clipIndex>0?clamp(1-atTime/.33,0,1):0,
   clipHasNext()&&Number.isFinite(source.duration)?clamp(1-(source.duration-atTime)/.30,0,1):0);
  const seed=(clipSeed()^Math.imul(Math.floor(atTime*(Number(state.fps)||15))+1,0x9e3779b9))>>>0;
  try{
   workerBusy=true;workerNeedsRefresh=false;workerFrameTime=atTime;
   target.postMessage({generation:workerGeneration,buffer:image.data.buffer,w,h,state:reduced,
    film:film?.type==='builtin'?{type:'builtin',recipe:builtin[film.name]}:film,
    time:atTime,globalTime:globalVideoTime(),duration:source.duration||0,clipSeed:clipSeed(),seed,
    splicePulse,intensity:holdVideo,liveValues,special:frameState.fxMode==='classic'?null:specialEffectsAt(atTime)},[image.data.buffer]);
   workerTimeout=setTimeout(disableWorker,8000);return true;
  }catch(e){workerBusy=false;workerDisabled=true;target.terminate();worker=null;return false;}
 }
 let selectedTimelineId='',lastMusicState={bass:0,high:0},lastMusicTime=0;
 let musicRequest=0,musicLoading=false,audioStudio=null,holdActive=null,comparisonHeld=false,creativeUI=null,liveActive=null;
 let videoImportBusy=false,videoImportCommitted=false,videoImportSerial=0,videoPickerPending=false;
 const holdPreviewProcessor=window.VHSVideoGlitchFX.createProcessor(),holdExportProcessor=window.VHSVideoGlitchFX.createProcessor();
 const livePreviewProcessor=window.VHSVideoGlitchFX.createProcessor(),liveExportProcessor=window.VHSVideoGlitchFX.createProcessor();
 const FILM_LIMIT=1200;
 const matches=(v,q)=>v.toLocaleLowerCase('ru').includes(q.toLocaleLowerCase('ru'));
 function persist(){
  try{localStorage.setItem('vhs.video.settings',JSON.stringify(state));}
  catch(e){console.warn('Unable to persist video settings',e);}
  if(exportBlob&&!recording)resetExportUi();
  syncSectionLights();
 }
 function setIndicator(el,on){
  if(!el)return;
  const enabled=!!on;
  el.classList.toggle('is-lit',enabled);
  el.dataset.indicator=enabled?'on':'off';
 }
 function syncSectionLights(){
  const engaged=!state.masterBypass;
  const hasMusic=!!audioEngine.musicBuffer;
  const hasTracks=(hasMusic&&state.mix.musicEnabled!==false&&Number(state.mix.musicVolume)>0)||audioEngine.extraAudio.some(t=>t.enabled!==false&&Number(t.volume)>0);
  const actualVhs=engaged&&state.fxMode==='classic'&&state.vhsEnabled&&state.master>0;
  const actualMode=engaged&&state.fxMode==='classic'&&state.mode!=='vhs'&&state.modeStrength>0;
  const actualGlitch=engaged&&state.fxMode==='classic'&&state.glitchEnabled&&state.glitchStrength>0&&
   window.VHSVideoGlitchFX.hasActiveSettings(state.glitches,state.eventDensity);
  const actualFilm=engaged&&state.filmEnabled&&state.filmStrength>0;
  const actualDamage=engaged&&state.filmDamage.enabled&&
   ['leak','dust','grain','scratches','flicker','halation'].some(k=>Number(state.filmDamage[k])>0);
  const actualCamera=engaged&&['rec','play','battery','date','counter','zoom','modeInfo','focus','frame'].some(k=>state.camera[k]);
  const actualTape=engaged&&state.audio.enabled&&state.audio.strength>0;
  const actualBeat=engaged&&state.fxMode==='music'&&state.music.strength>0;
  const actualTimeline=engaged&&(state.fxMode==='timeline'||state.timelineEvents.some(window.VHSVideoSpecialModes.isLive));
  const actualKeyframes=engaged&&state.keyframesEnabled&&state.keyframes.length>0;
  const duration=audioEngine.getMusicDuration();
  const actualTrim=engaged&&hasMusic&&state.mix.musicEnabled!==false&&Number(state.mix.musicVolume)>0&&(
   Number(state.mix.musicOffset)>0.001||
   (Number(state.mix.musicTrimEnd)>0&&Number(state.mix.musicTrimEnd)<duration-.01)||
   Number(state.mix.musicStart)>0||Number(state.mix.fadeIn)>0||Number(state.mix.fadeOut)>0||
   !state.mix.musicLoop
  );
  const active={
   vhs:actualVhs||actualMode,glitch:actualGlitch,
   audio:(engaged&&(hasTracks||actualTape||actualBeat)),timeline:actualTimeline,
   flash:engaged&&flash.active(state.flash),film:actualFilm,filmDamage:actualDamage,camera:actualCamera,correction:correctedActive()||clips.some((_,i)=>clipIsTrimmed(i)),
   cassettes:engaged&&(!!state.selectedCassetteId||state.creative.aging.enabled),keyframes:actualKeyframes,frameTools:false,
   touch:engaged&&!!(state.creative.touch.enabled||state.creative.touch.facesEnabled),
   speed:engaged&&state.creative.speed.enabled,live:engaged&&(!!liveActive||state.timelineEvents.some(window.VHSVideoSpecialModes.isLive))
  };
  document.querySelectorAll('.tabs [data-tab]').forEach(el=>setIndicator(el,active[el.dataset.tab]));
  const audioFlags={tracks:engaged&&hasTracks,trim:actualTrim||engaged&&audioEngine.extraAudio.some(t=>t.enabled!==false&&t.volume>0),beat:actualBeat,tape:actualTape};
  document.querySelectorAll('[data-audio-section]').forEach(el=>setIndicator(el,audioFlags[el.dataset.audioSection]));
  for(const [id,on] of [['fxClassic',actualVhs||actualMode||actualGlitch],
    ['fxMusic',actualBeat],['fxTimeline',actualTimeline],
    ['musicActivate',actualBeat],['timelineActivate',actualTimeline],
    ['holdGlitch',engaged&&!!holdActive],['holdClear',engaged&&state.holdEvents.length>0],
    ['viewerHoldGlitch',engaged&&!!holdActive],['dockHoldGlitch',engaged&&!!holdActive],
    ['cassetteSave',engaged&&!!$('cassetteName')?.value.trim()]])setIndicator($(id),on);
  for(const group of ['vhsControls','modeStrengthControl','glitchControls','eventControls',
    'filmControls','filmDamageControls','musicControls','timelineControls','audioControls','musicMixerControls']){
   let gate=false;
   if(group==='vhsControls')gate=actualVhs;
   else if(group==='modeStrengthControl')gate=actualMode;
   else if(group==='glitchControls'||group==='eventControls')gate=actualGlitch;
   else if(group==='filmControls')gate=actualFilm;
   else if(group==='filmDamageControls')gate=actualDamage;
   else if(group==='musicControls')gate=actualBeat;
   else if(group==='timelineControls')gate=actualTimeline;
   else if(group==='audioControls')gate=actualTape;
   const rows=$(group)?.querySelectorAll('.control')||[];
   rows.forEach((row,index)=>{
    const val=Number(row.querySelector('input[type=range]')?.value);
    let rowEnabled=gate&&Number.isFinite(val)&&val>0;
    if(group==='musicMixerControls'){
     rowEnabled=engaged&&val>0&&hasMusic&&state.mix.musicEnabled!==false;
    }
    setIndicator(row,rowEnabled);
   });
  }
  $('glitchControls')?.querySelectorAll('details').forEach(group=>{
   setIndicator(group,actualGlitch&&!!group.querySelector('.control.is-lit'));
  });
  $('vhsControls')?.querySelectorAll('label').forEach(label=>{
   setIndicator(label,actualVhs&&!!label.querySelector('select'));
  });
  $('panel-timeline')?.querySelectorAll('.timelinePair label').forEach(label=>setIndicator(label,actualTimeline));
  setIndicator($('timelineEffect')?.closest('label'),actualTimeline);
  const trimStartChanged=engaged&&hasMusic&&Number(state.mix.musicOffset)>0.001;
  const trimEndChanged=engaged&&hasMusic&&Number(state.mix.musicTrimEnd)>0&&Number(state.mix.musicTrimEnd)<duration-.01;
  setIndicator($('musicTrimStartLabel')?.closest('.musicTrimHead'),trimStartChanged);
  setIndicator($('musicTrimEndLabel')?.closest('.musicTrimHead'),trimEndChanged);

  const switches={
   vhsEnabled:actualVhs,glitchEnabled:actualGlitch,filmEnabled:actualFilm,
   filmDamageEnabled:actualDamage,audioEnabled:actualTape,
   musicLoop:engaged&&hasMusic&&state.mix.musicLoop,
   keepAudio:false
  };
  document.querySelectorAll('.switch').forEach(row=>{
   const input=row.querySelector('input[type=checkbox]');
   if(input)setIndicator(row,switches[input.id]??(engaged&&input.checked));
  });
  $('cameraControls')?.querySelectorAll('.cameraCard').forEach(card=>{
   const on=engaged&&!!card.querySelector('.cameraCardTitle input[type=checkbox]')?.checked;
   setIndicator(card,on);
   card.querySelectorAll('.cameraCardOptions label').forEach(label=>setIndicator(label,on));
  });
  const selectors={
   modeSelect:actualMode,vhsPreset:actualVhs,tapeKind:actualVhs,signalWidth:actualVhs,
   filmSelect:actualFilm,filmLeakType:actualDamage,
   bassEffect:actualBeat,highEffect:actualBeat,
   audioMode:actualTape,outputSize:false,fps:false,exportScope:false,
   musicVideoStart:engaged&&hasMusic&&state.mix.musicStart>0,
   musicFadeIn:engaged&&hasMusic&&state.mix.fadeIn>0,
   musicFadeOut:engaged&&hasMusic&&state.mix.fadeOut>0,
   musicTrimStartInput:engaged&&hasMusic&&Number(state.mix.musicOffset)>0,
   musicTrimEndInput:engaged&&hasMusic&&Number(state.mix.musicTrimEnd)<duration-.01
  };
  for(const [id,on] of Object.entries(selectors))setIndicator($(id)?.closest('label'),on);
  setIndicator($('keyframesEnabled')?.closest('.switch'),actualKeyframes);
  $('keyframeList')?.querySelectorAll('.keyframeItem').forEach(node=>setIndicator(node,actualKeyframes));
  setIndicator($('musicTrim'),actualTrim);
  setIndicator($('musicSelection'),engaged&&hasMusic&&state.mix.musicEnabled!==false&&state.mix.musicVolume>0);
  setIndicator($('musicWaveform'),engaged&&hasMusic&&state.mix.musicEnabled!==false&&state.mix.musicVolume>0);
  setIndicator($('musicMixerControls'),engaged&&hasTracks);
  setIndicator($('timelineTrack'),actualTimeline&&state.timelineEvents.some(e=>e.clip===clipIndex));
  $('timelineEvents')?.querySelectorAll('.timelineEvent').forEach(e=>setIndicator(e,engaged&&(state.fxMode==='timeline'||e.dataset.live==='true')));
  $('cassetteShelf')?.querySelectorAll('.cassetteCard').forEach(card=>setIndicator(card,engaged&&card.classList.contains('selected')));
  $('extraTrackList')?.querySelectorAll('.extraAudioCard').forEach((card,i)=>{
   const track=audioEngine.extraAudio[i],enabled=engaged&&!!track&&track.enabled!==false&&Number(track.volume)>0;
   setIndicator(card,enabled);
   card.querySelectorAll('.extraAudioFields label').forEach((label,index)=>{
    const value=Number(label.querySelector('input')?.value);
    let on=enabled&&value>0;
    if(index===2)on=enabled&&!!track&&Number(track.trimEnd)<track.buffer.duration-.01;
    setIndicator(label,on);
   });
   setIndicator(card.querySelector('.extraAudioLoop'),enabled&&!!card.querySelector('.extraAudioLoop input[type=checkbox]')?.checked);
  });
  $('masterFxStatus').textContent=lastFxSnapshot?
   'Последние настройки сохранены · новые эффекты доступны':
   'Все эффекты можно настраивать';
  $('allEffectsLabel').textContent='СБРОС';
  $('allEffectsToggle').disabled=!!recording;
  $('allEffectsToggle').setAttribute('aria-pressed','false');
  $('allEffectsToggle').classList.remove('is-bypassed');
  $('restoreEffects').disabled=!!recording||!lastFxSnapshot;
  document.body.classList.remove('effects-bypassed');
 }
 function resyncAfterEffectReset(){
  state.masterBypass=false;
  selectedTimelineId='';
  $('addTimelineEvent').textContent='＋ Добавить повреждение';
  syncCassetteUI(); // Refreshes VHS, GLITCH, FILM, CAMERA, FILM DAMAGE and AUDIO.
  state.correction=correction.normalize(state.correction);syncCorrectionUI();state.flash=flash.hydrate(state.flash);syncFlashUI();
  setControlByTitle($('timelineControls'),'Сила выбранного события',state.timelineStrength);
  setControlByTitle($('videoMixerControls'),'Громкость оригинального звука видео',state.mix.videoVolume);
  $('musicTrackEnabled').checked=state.mix.musicEnabled!==false;$('videoTrackEnabled').checked=state.mix.videoEnabled!==false;
  setControlByTitle($('musicMixerControls'),'Громкость добавленной музыки',state.mix.musicVolume);
  $('musicVideoStart').value=String(state.mix.musicStart);
  $('musicFadeIn').value=String(state.mix.fadeIn);
  $('musicFadeOut').value=String(state.mix.fadeOut);
  $('musicLoop').checked=!!state.mix.musicLoop;
  refreshMusicTrim();
  renderTimeline();
  renderKeyframes();
  creativeUI?.refresh();
  creativeUI?.stopReverse();
  try{source.playbackRate=1;source.defaultPlaybackRate=1;}catch{}
  renderCassetteShelf();
  resetFrameHistory();
  audioEngine.setMix(state.mix);
  syncAudio(!source.paused);
  syncHoldControls();
  syncSectionLights();
  renderCurrentFrame();
 }
 function resetAllEffects(){
  if(recording)return;
  if(holdActive)finishHold();
  const utility=window.VHSVideoEffectsReset;
  if(utility.isZero(state)&&(!audioStudio||audioStudio.isMuted())){
   textStatus('Все эффекты уже равны 0%. Теперь настрой новые.');
   return; // Never overwrite a useful backup with a second empty reset.
  }
  const previous={
   version:1,created:Date.now(),settings:utility.snapshot(state),
   cassetteBefore:cassetteBefore?JSON.parse(JSON.stringify(cassetteBefore)):null,
   tracks:audioStudio?.snapshotTracks()||[]
  };
  lastFxSnapshot=previous;
  try{localStorage.setItem(LAST_FX_KEY,JSON.stringify(previous));}
  catch(err){console.warn('Last effect settings could not be persisted',err);}
  utility.zero(state);
  clearCassetteBefore();
  audioStudio?.resetTrackSettings();
  resyncAfterEffectReset();
  persist();
  textStatus('Эффекты обнулены. Можно создавать новую обработку. «Вернуть последние» восстановит прежние значения.');
 }
 function restoreLastEffects(){
  if(recording||!lastFxSnapshot)return;
  if(holdActive)finishHold();
  const before=lastFxSnapshot;
  if(!window.VHSVideoEffectsReset.restore(state,before.settings))return;
  audioStudio?.restoreTrackSettings(before.tracks);
  if(before.cassetteBefore)setCassetteBefore(before.cassetteBefore);else clearCassetteBefore();
  lastFxSnapshot=null;
  try{localStorage.removeItem(LAST_FX_KEY);}catch{}
  resyncAfterEffectReset();
  persist();
  textStatus('Последние настройки возвращены. Исходные видео, звуковые дорожки и кассеты сохранены.');
 }
 function showAudioSection(key='tracks'){
  document.querySelectorAll('[data-audio-section]').forEach(b=>b.classList.toggle('active',b.dataset.audioSection===key));
  document.querySelectorAll('.audioArea').forEach(p=>p.classList.toggle('active',p.id==='audioArea-'+key));
 }
 function showMainTab(key){
  document.querySelectorAll('.tabs button[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===key));
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='panel-'+key));
  if(key==='keyframes')renderKeyframes();
  if(key==='frameTools')syncFrameTools();
  if(key==='film')filmGallery?.refresh();
  if(key==='flash')syncFlashUI();
  if(['touch','speed','live','cassettes'].includes(key))creativeUI?.refresh();
  // Safari may clamp scrollY after switching to a shorter tab without emitting
  // a scroll event. Re-evaluate the dock once the new layout has settled.
  requestAnimationFrame(()=>videoUI?.updateVisibility());
 }

 function textStatus(s){$('status').textContent=s;}
 function exportStatus(s){
  const message=String(s||'');
  const node=$('exportStatus');
  if(node&&node.textContent!==message)node.textContent=message;
  const banner=$('exportBanner'),label=$('exportBannerMessage');
  if(banner&&label){
   if(label.textContent!==message)label.textContent=message;
   banner.hidden=false;
  }
 }
 function markExportCanvas(active){
  const view=$('videoStage')?.querySelector('.stageCanvas');
  view?.classList.toggle('is-exporting',!!active);
 }
 function readyExportUi(){
  $('exportResult').hidden=false;
  $('export').disabled=false;
  $('export').textContent='↓ 2. СОХРАНИТЬ В «ФОТО» / «ФАЙЛЫ»';
 }
 function resetExportUi(){
  if(recording)return;
  exportBlob=null;exportMime='';exportOriginalFile=false;
  $('exportResult').hidden=true;
  $('export').textContent='↓ 1. СОЗДАТЬ ВИДЕО С ЭФФЕКТАМИ';
  if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl='';}
 }
 function randomSeed(){return crypto.getRandomValues(new Uint32Array(1))[0];}
 function timeString(sec){if(!Number.isFinite(sec))return'00:00';let n=Math.floor(sec);return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
 function videoDimensions(cap,raw=false){const w=source.videoWidth||640,h=source.videoHeight||360;const g=correction.geometry(w,h,raw?correction.defaults():state.correction,cap);return[g.width,g.height];}
 function control(parent,label,value,onInput){const wrap=document.createElement('div');wrap.className='control';
  const head=document.createElement('div');head.className='controlHead';
  const name=document.createElement('strong');name.textContent=label;
  const count=document.createElement('em');count.textContent=value+'%';head.append(name,count);
  const input=document.createElement('input');input.type='range';input.min='0';input.max='100';input.step='1';input.value=value;
  input.addEventListener('input',()=>{count.textContent=input.value+'%';onInput(Number(input.value));persist();renderCurrentFrame();});
  wrap.append(head,input);parent.append(wrap);return input;}
 const flashControls=[['intensity','Интенсивность'],['size','Размер'],['softness','Мягкость'],['warmth','Теплота'],['overexposure','Пересвет'],['contrast','Контраст'],['halo','Ореол'],['dust','Пыль / грязь'],['highlights','Блики']];
 const shadowControls=[['shadowOffset','Смещение тени'],['shadowSoftness','Мягкость тени'],['shadowOpacity','Плотность тени']];
 function syncFlashUI(){
  if(!$('videoFlashEnabled'))return;const s=state.flash;
  $('videoFlashEnabled').checked=s.look.enabled;$('videoFlashMode').value=s.mode;$('videoFlashType').value=s.look.type;$('videoFlashClassic').checked=s.look.classic;$('videoFlashPosition').value=s.look.position;
  $('videoFlashInterval').value=s.interval;$('videoFlashDuration').value=s.duration;$('videoFlashShadow').checked=s.shadow;$('videoFlashAngle').value=s.shadowAngle;
  $('videoFlashTiming').hidden=!['pulse','random'].includes(s.mode);$('videoFlashMusic').hidden=s.mode!=='music';$('videoFlashShadowControls').hidden=!s.shadow;
  for(const [key,label] of flashControls)setControlByTitle($('videoFlashControls'),label,s.look[key]);for(const [key,label] of shadowControls)setControlByTitle($('videoFlashShadowControls'),label,s[key]);setControlByTitle($('videoFlashMusic'),'Чувствительность к музыке',s.sensitivity);
 }
 function flashChange(){persist();renderCurrentFrame();}
 async function prepareFlashShadow(){if(!state.flash.shadow)return;try{await flashShadow.prepare(msg=>{$('videoFlashStatus').textContent=msg;});renderCurrentFrame();}catch(e){$('videoFlashStatus').textContent='Тень недоступна: '+e.message;throw e;}}
 function mountFlash(){
  const type=$('videoFlashType');for(const p of flash.pixels.presets)type.add(new Option(p.name,p.id));
  for(const [key,label] of flashControls){const input=control($('videoFlashControls'),label,state.flash.look[key],v=>{if(!recording)state.flash.look[key]=v;});if(key==='warmth'){input.min=-100;input.value=state.flash.look[key];}}
  for(const [key,label] of shadowControls)control($('videoFlashShadowControls'),label,state.flash[key],v=>{if(!recording)state.flash[key]=v;});
  control($('videoFlashMusic'),'Чувствительность к музыке',state.flash.sensitivity,v=>{if(!recording)state.flash.sensitivity=v;});
  const bind=(id,fn)=>{$(id).onchange=e=>{if(recording){syncFlashUI();return;}fn(e.target);syncFlashUI();flashChange();};};
  bind('videoFlashEnabled',x=>{state.flash.look.enabled=x.checked;});bind('videoFlashType',x=>{state.flash.look=flash.pixels.choose(state.flash.look,x.value);});
  bind('videoFlashClassic',x=>{const on=state.flash.look.enabled;state.flash.look=flash.pixels.choose({...state.flash.look,classic:x.checked},state.flash.look.type);state.flash.look.enabled=on;});
  bind('videoFlashPosition',x=>state.flash.look.position=x.value);bind('videoFlashMode',x=>{state.flash.mode=x.value;if(x.value==='music')audioEngine.start(true).then(()=>syncAudio(!source.paused)).catch(e=>textStatus('Включи звук: '+e.message));});
  bind('videoFlashInterval',x=>state.flash.interval=clamp(Number(x.value)||2,.8,12));bind('videoFlashDuration',x=>state.flash.duration=clamp(Number(x.value)||.18,.08,.65));bind('videoFlashAngle',x=>state.flash.shadowAngle=clamp(Number(x.value)||0,0,359));
  bind('videoFlashShadow',x=>{state.flash.shadow=x.checked;if(x.checked)prepareFlashShadow().catch(()=>{});});
  $('videoFlashRandom').onclick=()=>{if(recording)return;state.flash.look=flash.pixels.choose({...state.flash.look,seed:randomSeed()},'random');syncFlashUI();flashChange();};
  $('videoFlashReset').onclick=()=>{if(recording)return;state.flash=flash.defaults();syncFlashUI();flashChange();};
  syncFlashUI();if(state.flash.shadow)prepareFlashShadow().catch(()=>{});
 }
 function CFinite(x,a,b){return Number.isFinite(x)?clamp(x,a,b):b;}
 function resetFrameHistory(){invalidateWorker();lastRenderedMediaTime=-1;creativeUI?.resetTracking();previewProcessor.reset();exportProcessor.reset();holdPreviewProcessor.reset();holdExportProcessor.reset();livePreviewProcessor.reset();liveExportProcessor.reset();lastMusicState={bass:0,high:0};lastMusicTime=0;}
 function clipSeed(){return (state.seed^Math.imul(clipIndex+1,0x6c8e9cf5))>>>0;}
 function syncAudio(playing=!source.paused){
  const active=playing&&!!file&&!source.paused;
  audioEngine.setMix(state.masterBypass?{...state.mix,videoEnabled:true,musicEnabled:false,videoVolume:100,musicVolume:0}:state.mix);
  const held=holdStrengthsAt(source.currentTime||0,clipIndex);
  const age=window.VHSVideoCreative.agingAt(state.creative.aging,source.currentTime||0,source.duration||0);
  const audioCfg={...state.audio,
   enabled:!state.masterBypass&&(state.audio.enabled||age>.005),
   strength:Math.max(Number(state.audio.strength)||0,age*88),
   hiss:Math.max(Number(state.audio.hiss)||0,age*80),
   drop:Math.max(Number(state.audio.drop)||0,age*65),
   device:state.creative.audioDevice,
   holdGlitch:!state.masterBypass&&active?held.audio:0,seed:clipSeed()};
  audioEngine.update(audioCfg,source.currentTime||0,active);
  audioEngine.syncMusic(globalVideoTime(),active&&!state.masterBypass);
}
 function setSeed(value){state.seed=value>>>0;resetFrameHistory();$('undoGlitch').disabled=!seedHistory.length;persist();renderCurrentFrame();videoUI?.sync();}
 function regenerateSeed(){if(!file||recording)return;seedHistory.push(state.seed>>>0);if(seedHistory.length>50)seedHistory.shift();let next=randomSeed();if(next===state.seed)next=(next+1)>>>0;setSeed(next);}
 function undoSeed(){if(!file||recording||!seedHistory.length)return;setSeed(seedHistory.pop());}
 // Per-event balance is saved on each press: old events stay VIDEO-only.
 // Slider affects the HOLD effect, not other user-enabled video/audio filters.
 function holdStrengthsAt(time,index){
  let video=0,audio=0;
  const mix=(event,intensity)=>{
   const b=clamp(Number(event.blend??0)||0,0,100);
   video=Math.max(video,intensity*clamp((100-b)/50,0,1));
   audio=Math.max(audio,intensity*clamp(b/50,0,1));
  };
  for(const event of state.holdEvents){
   if(event.clip===index&&time>=event.start&&time<event.end)mix(event,.94);
  }
  if(holdActive&&holdActive.clip===index&&time>=holdActive.start)mix(holdActive,1);
  return{video,audio};
 }
 function holdBalanceText(value){
  const n=clamp(Math.round(Number(value)||0),0,100);
  return n===0?'ТОЛЬКО ВИДЕО':n===100?'ТОЛЬКО ЗВУК':n===50?'ВИДЕО + ЗВУК':
   n<50?'ВИДЕО 100% · ЗВУК '+n*2+'%':
    'ВИДЕО '+(200-n*2)+'% · ЗВУК 100%';
 }
 function syncHoldBalance(){
  for(const [rangeId,labelId] of [['holdBlendMain','holdBlendValueMain'],['holdBlendViewer','holdBlendValueViewer']]){
   $(rangeId).value=String(state.holdBalance);
   $(rangeId).disabled=!!recording;
   $(labelId).textContent=holdBalanceText(state.holdBalance);
   $(rangeId).style.setProperty('--hold-balance',state.holdBalance+'%');
  }
 }
 function syncHoldControls(){
  const usable=!!file&&!recording&&!state.masterBypass&&source.readyState>=2;
  for(const b of document.querySelectorAll('.holdGlitch')){
   b.disabled=!usable;b.classList.toggle('is-holding',!!holdActive);
   b.setAttribute('aria-pressed',holdActive?'true':'false');
  }
  $('holdClear').disabled=!state.holdEvents.length||!!recording;
  $('holdStatus').textContent=state.holdEvents.length+' записей';
  syncHoldBalance();
 }
 function beginHold(){
  if(!file||recording||state.masterBypass||holdActive||source.readyState<2)return;
  const time=Number(source.currentTime)||0;
  holdActive={clip:clipIndex,start:time,end:time,blend:state.holdBalance};
  resetFrameHistory();syncHoldControls();syncAudio(!source.paused);renderCurrentFrame();
 }
 function finishHold(){
  if(!holdActive)return;
  const event=holdActive;holdActive=null;
  const duration=Number(source.duration)||0;
  event.end=clamp(Math.max(event.start+.12,Number(source.currentTime)||0),event.start+.1,Math.max(event.start+.12,duration));
  state.holdEvents.push(event);
  if(state.holdEvents.length>120)state.holdEvents.shift();
  persist();resetFrameHistory();syncHoldControls();syncAudio(!source.paused);renderCurrentFrame();
 }
 function mountHoldControls(){
  for(const id of ['holdBlendMain','holdBlendViewer']){
   $(id).addEventListener('input',()=>{
    if(recording)return;
    state.holdBalance=clamp(Number($(id).value)||0,0,100);
    if(holdActive)holdActive.blend=state.holdBalance;
    syncHoldBalance();
    syncAudio(!source.paused);
    persist();renderCurrentFrame();
   });
  }
  syncHoldBalance();
  for(const button of document.querySelectorAll('.holdGlitch')){
   button.addEventListener('pointerdown',e=>{
    if(button.disabled)return;e.preventDefault();
    try{button.setPointerCapture(e.pointerId)}catch{}
    beginHold();
   });
   button.addEventListener('pointerup',e=>{e.preventDefault();finishHold();});
   button.addEventListener('pointercancel',finishHold);
   button.addEventListener('lostpointercapture',finishHold);
   button.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();beginHold();}});
   button.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();finishHold();}});
  }
  window.addEventListener('blur',finishHold);
  $('holdClear').onclick=()=>{
   if(recording)return;finishHold();state.holdEvents=[];persist();syncHoldControls();syncAudio(!source.paused);resetFrameHistory();renderCurrentFrame();
  };
  syncHoldControls();
 }
 function mountGlitchControls(){
  const groups={analogue:{label:'АНАЛОГОВЫЕ СБОИ',open:true},temporal:{label:'ВРЕМЕННЫЕ / МЕЖКАДРОВЫЕ',open:true},digital:{label:'ЦИФРОВЫЕ ПОВРЕЖДЕНИЯ',open:false},vcr:{label:'VCR FAILURE · СБОИ ВИДЕОМАГНИТОФОНА',open:true}};
  const parent=$('glitchControls');parent.replaceChildren();
  for(const key of Object.keys(groups)){
   const d=document.createElement('details');d.open=groups[key].open;
   const sum=document.createElement('summary');sum.textContent=groups[key].label+' · '+glitchMeta.filter(x=>x.group===key).length;
   d.append(sum);parent.append(d);
   for(const def of glitchMeta.filter(x=>x.group===key))control(d,def.name,state.glitches[def.id],v=>{state.glitches[def.id]=v;resetFrameHistory();});
  }
 }
 function mountCameraControls(){
  const parent=$('cameraControls');parent.replaceChildren();
  const corners=[
   ['left-top','Слева сверху'],['center-top','По центру сверху'],['right-top','Справа сверху'],
   ['left-bottom','Слева снизу'],['center-bottom','По центру снизу'],['right-bottom','Справа снизу']
  ];
  const frameCard=document.createElement('section');frameCard.className='cameraCard cameraFrameCard';
  const frameHead=document.createElement('div');frameHead.className='cameraCardTitle';
  const frameName=document.createElement('strong');frameName.textContent='Уголки видоискателя · 4 угла';
  const frameToggle=document.createElement('label');frameToggle.className='cameraSwitch';
  const frameCheck=document.createElement('input');frameCheck.type='checkbox';frameCheck.id='cameraFrameOn';
  frameCheck.checked=!!state.camera.frame;
  frameCheck.onchange=()=>{state.camera.frame=frameCheck.checked;persist();renderCurrentFrame();};
  frameToggle.append(frameCheck,document.createTextNode(' Вкл.'));frameHead.append(frameName,frameToggle);frameCard.append(frameHead);
  const frameOptions=document.createElement('div');frameOptions.className='cameraCardOptions';
  const scaleLabel=document.createElement('label');scaleLabel.textContent='Длина уголков';
  const scaleSelect=document.createElement('select');scaleSelect.id='cameraFrameSize';
  for(const size of [60,80,100,120,140,160])scaleSelect.add(new Option(size+'%',String(size)));
  scaleSelect.value=String(state.camera.frameSize||100);
  scaleSelect.onchange=()=>{state.camera.frameSize=Number(scaleSelect.value);persist();renderCurrentFrame();};
  scaleLabel.append(scaleSelect);frameOptions.append(scaleLabel);
  const colorLabel=document.createElement('label');colorLabel.textContent='Цвет уголков';
  const colorSelect=document.createElement('select');colorSelect.id='cameraFrameColor';
  for(const [value,label] of [['white','Белый'],['green','Зелёный'],['red','Красный']])
   colorSelect.add(new Option(label,value));
  colorSelect.value=state.camera.frameColor||'white';
  colorSelect.onchange=()=>{state.camera.frameColor=colorSelect.value;persist();renderCurrentFrame();};
  colorLabel.append(colorSelect);frameOptions.append(colorLabel);
  const frameHint=document.createElement('p');frameHint.className='hint fullRow';
  frameHint.textContent='Все включённые индикаторы автоматически размещаются внутри уголков, без наложения друг на друга. Положение и размер каждого индикатора ниже можно менять отдельно.';
  frameOptions.append(frameHint);frameCard.append(frameOptions);parent.append(frameCard);
  const descriptions={rec:'REC / Запись',play:'PLAY / Воспроизведение',date:'Дата и время (секунды идут)',battery:'Батарея',counter:'Счётчик кассеты',zoom:'Индикатор ZOOM',modeInfo:'Режим SP / LP / EP',focus:'Индикатор автофокуса'};
  for(const key of ['rec','play','date','battery','counter','zoom','modeInfo','focus']){
   const card=document.createElement('section');card.className='cameraCard';
   const header=document.createElement('div');header.className='cameraCardTitle';
   const title=document.createElement('strong');title.textContent=descriptions[key];
   const toggleLabel=document.createElement('label');toggleLabel.className='cameraSwitch';
   const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id=key+'On';checkbox.checked=!!state.camera[key];
   const toggleTxt=document.createElement('span');toggleTxt.textContent='Вкл.';
   toggleLabel.append(checkbox,toggleTxt);header.append(title,toggleLabel);card.append(header);
   checkbox.addEventListener('change',()=>{state.camera[key]=checkbox.checked;persist();renderCurrentFrame();});
   const options=document.createElement('div');options.className='cameraCardOptions';
   const posLabel=document.createElement('label');posLabel.textContent='Положение';
   const position=document.createElement('select');position.id=key+'Position';
   for(const [id,name] of corners)position.add(new Option(name,id));
   position.value=state.camera.positions[key];
   position.addEventListener('change',()=>{state.camera.positions[key]=position.value;persist();renderCurrentFrame();});
   posLabel.append(position);options.append(posLabel);
   const sizeLabel=document.createElement('label');sizeLabel.textContent='Размер';
   const size=document.createElement('select');size.id=key+'Size';
   for(const n of [20,30,40,50,60,70,85,100,125,150,180,220])size.add(new Option(n+'%',String(n)));
   size.value=String(state.camera.sizes[key]);
   if(![...size.options].some(x=>x.value===size.value))size.value='125';
   size.addEventListener('change',()=>{state.camera.sizes[key]=Number(size.value);persist();renderCurrentFrame();});
   sizeLabel.append(size);options.append(sizeLabel);
   if(key==='date'){
    const clockLabel=document.createElement('label');clockLabel.className='fullRow';
    clockLabel.textContent='Стартовые дата и время (с секундами)';
    const input=document.createElement('input');input.type='datetime-local';input.step='1';input.id='cameraClockStart';
    input.value=state.camera.clockStart||'1995-06-16T22:28:00';
    input.addEventListener('change',()=>{
     if(!Number.isFinite(new Date(input.value).getTime()))return;
     state.camera.clockStart=input.value.length===16?input.value+':'+(state.camera.clockStart||'00').slice(-2):input.value;persist();renderCurrentFrame();
    });
    clockLabel.append(input);options.append(clockLabel);
    const secondsLabel=document.createElement('label');secondsLabel.className='fullRow';
    secondsLabel.textContent='Секунды начала (00–59)';
    const seconds=document.createElement('input');seconds.type='number';seconds.min='0';seconds.max='59';seconds.step='1';
    seconds.value=(state.camera.clockStart||'1995-06-16T22:28:00').split(':')[2]||'00';
    seconds.onchange=()=>{
     const sec=String(clamp(Math.floor(Number(seconds.value)||0),0,59)).padStart(2,'0');
     state.camera.clockStart=(state.camera.clockStart||'1995-06-16T22:28:00').slice(0,16)+':'+sec;
     seconds.value=sec;persist();renderCurrentFrame();
    };
    secondsLabel.append(seconds);options.append(secondsLabel);
    const extraLabel=document.createElement('label');extraLabel.className='fullRow';extraLabel.textContent='Дополнительная подпись (необязательно)';
    const extra=document.createElement('input');extra.type='text';extra.id='dateText';extra.maxLength=64;
    extra.value=state.camera.text==='PM 10:28 | JUN 16 1995'?'':state.camera.text||'';
    extra.placeholder='Например: ЛЕТО 1997';
    extra.oninput=()=>{state.camera.text=extra.value;persist();renderCurrentFrame();};
    extraLabel.append(extra);options.append(extraLabel);
    const hint=document.createElement('p');hint.className='hint fullRow';
    hint.textContent='Часы идут от установленного времени по таймкоду видео и при экспорте сохраняют тот же отсчёт.';
    options.append(hint);
   }
   if(key==='zoom'){
    const z=document.createElement('label');z.className='fullRow';z.textContent='Число на индикаторе ZOOM (без цифрового увеличения)';
    const input=document.createElement('input');input.type='number';input.min='1';input.max='20';input.step='.5';input.value=state.camera.zoomValue||3;
    input.addEventListener('change',()=>{state.camera.zoomValue=clamp(Number(input.value)||1,1,20);persist();renderCurrentFrame();});
    z.append(input);options.append(z);
   }
   if(key==='battery'){
    const levelLabel=document.createElement('label');levelLabel.className='fullRow';levelLabel.textContent='Уровень заряда';
    const level=document.createElement('select');level.id='batteryLevel';
    for(const [k,label] of [['FULL','100% · зелёный'],['75%','75% · зелёный'],['50%','50% · жёлтый'],['25%','25% · оранжевый'],['LOW','10% · красный, мигает'],['EMPTY','0% · красный, быстро мигает']])level.add(new Option(label,k));
    level.value=state.camera.batteryLevel||'LOW';
    level.addEventListener('change',()=>{state.camera.batteryLevel=level.value;persist();renderCurrentFrame();});
    levelLabel.append(level);options.append(levelLabel);
   }
   card.append(options);parent.append(card);
  }
 }
 function syncModeUI(){
  const labels={classic:'ОБЫЧНЫЙ VHS',music:'♫ В ТАКТ МУЗЫКЕ',timeline:'▤ РУЧНОЙ ТАЙМЛАЙН'};
  if(!(state.fxMode in labels))state.fxMode='classic';
  $('activeFxMode').textContent=state.masterBypass?'ВСЁ ВЫКЛЮЧЕНО':labels[state.fxMode];
  for(const [id,mode,label] of [
   ['musicActivate','music','♫'],['timelineActivate','timeline','▤']
  ]){
   const active=state.fxMode===mode;
   $(id).textContent=active?label+' Режим включён ✓':label+' Включить только '+(mode==='music'?'музыкальные помехи':'таймлайн');
   $(id).setAttribute('aria-pressed',String(active));
  }
  for(const [id,mode] of [['fxClassic','classic'],['fxMusic','music'],['fxTimeline','timeline']]){
   $(id).classList.toggle('active',state.fxMode===mode);
   $(id).setAttribute('aria-pressed',String(state.fxMode===mode));
  }
 }
 function selectMode(mode){
  if(recording||!['classic','music','timeline'].includes(mode))return;
  state.fxMode=mode;
  if(mode==='music'&&state.music.strength===0){
   Object.assign(state.music,{sensitivity:60,threshold:25,strength:85,release:35});
   for(const [key,label] of [['sensitivity','Чувствительность к музыке'],['threshold','Порог срабатывания'],
    ['strength','Сила музыкальных повреждений'],['release','Длительность затухания эффекта']])
     setControlByTitle($('musicControls'),label,state.music[key]);
  }
  if(mode==='timeline'&&state.timelineStrength===0){
   state.timelineStrength=85;
   setControlByTitle($('timelineControls'),'Сила выбранного события',85);
  }
  resetFrameHistory();syncModeUI();persist();renderCurrentFrame();
  if(mode!=='classic'){
   showMainTab(mode==='music'?'audio':'timeline');
   if(mode==='music')showAudioSection('beat');
  }
 }
 function updateKeyframePlayhead(){
  const marker=$('keyframePlayhead');
  if(!marker)return;
  const duration=Number(source.duration)||1;
  marker.style.left=clamp((Number(source.currentTime)||0)/duration*100,0,100)+'%';
 }
 function renderKeyframes(){
  const engine=window.VHSVideoKeyframes;
  const track=$('keyframeTrack').value;
  const list=$('keyframeList'),markers=$('keyframeMarkers');
  list.replaceChildren();markers.replaceChildren();
  $('keyframesEnabled').checked=state.keyframesEnabled!==false;
  const entries=state.keyframes.filter(item=>item.clip===clipIndex&&item.track===track)
   .sort((a,b)=>a.time-b.time);
  const duration=Math.max(1,Number(source.duration)||1);
  for(const item of entries){
   const dot=document.createElement('button');dot.type='button';dot.className='keyframeMarker';
   dot.style.left=clamp(item.time/duration*100,0,100)+'%';
   dot.setAttribute('aria-label',item.time.toFixed(2)+' секунд · '+item.value+' процентов');
   dot.title=dot.getAttribute('aria-label');
   dot.onclick=()=>{
    $('keyframeTime').value=String(item.time);$('keyframeValue').value=String(item.value);
    $('keyframeValueRange').value=String(item.value);
    if(file&&!recording)source.currentTime=item.time;
   };
   markers.append(dot);
   const row=document.createElement('div');row.className='keyframeItem';
   const go=document.createElement('button');go.type='button';go.className='button';
   go.textContent=item.time.toFixed(2)+' с · '+item.value+'%';
   go.onclick=dot.onclick;
   const del=document.createElement('button');del.type='button';del.className='button keyframeDelete';
   del.textContent='✕';del.title='Удалить точку';del.setAttribute('aria-label','Удалить ключевой кадр '+item.time);
   del.disabled=!!recording;
   del.onclick=()=>{
    if(recording)return;
    state.keyframes=state.keyframes.filter(e=>e.id!==item.id);
    persist();resetFrameHistory();renderKeyframes();renderCurrentFrame();
   };
   row.append(go,del);list.append(row);
  }
  if(!entries.length){
   const empty=document.createElement('p');empty.className='hint';
   empty.textContent='Для этого эффекта пока нет ключевых кадров. Добавь минимум две точки.';
   list.append(empty);
  }
  $('keyframeStatus').textContent='Клип '+(clipIndex+1)+' · '+entries.length+' точек для «'+engine.TRACKS[track]+'». Значения между точками меняются плавно.';
  updateKeyframePlayhead();
 }
 function addKeyframe(){
  if(!file||recording){$('keyframeStatus').textContent='Сначала выбери видео и останови экспорт.';return;}
  const track=$('keyframeTrack').value,time=Number($('keyframeTime').value),
   value=Number($('keyframeValue').value),duration=Number(source.duration);
  if(!Number.isFinite(time)||time<0||!Number.isFinite(value)||value<0||value>100||
   !Number.isFinite(duration)||duration<=0||time>duration){
   $('keyframeStatus').textContent='Время должно быть внутри ролика, а сила — от 0 до 100%.';
   return;
  }
  const item=window.VHSVideoKeyframes.normalize({id:'kf-'+Date.now().toString(36),clip:clipIndex,track,time,value});
  if(!item)return;
  const exist=state.keyframes.findIndex(old=>old.clip===clipIndex&&old.track===track&&Math.abs(old.time-item.time)<.001);
  if(exist<0&&state.keyframes.length>=120){
   $('keyframeStatus').textContent='Достигнут предел 120 точек на проект.';return;
  }
  if(exist>=0)state.keyframes.splice(exist,1);
  state.keyframes=window.VHSVideoKeyframes.normalizeAll([...state.keyframes,item]);
  state.keyframesEnabled=true;
  if((track==='vhs'||track==='glitch')&&state.fxMode!=='classic'){
   state.fxMode='classic';syncModeUI();
  }
  if(track==='vhs'&&Object.values(state.signal).every(x=>Number(x)===0)){
   Object.assign(state.signal,defaults.signal);
   syncCassetteUI();
  }
  if(track==='glitch'){
   if(Object.values(state.glitches).every(x=>Number(x)===0)){
    Object.assign(state.glitches,glitchDefaults);
    mountGlitchControls();
   }
   if(state.eventDensity===0)state.eventDensity=48;
  }
  persist();resetFrameHistory();renderKeyframes();renderCurrentFrame();
 }
 function mountKeyframes(){
  $('keyframesEnabled').checked=state.keyframesEnabled!==false;
  $('keyframesEnabled').onchange=()=>{
   state.keyframesEnabled=$('keyframesEnabled').checked;
   persist();resetFrameHistory();renderCurrentFrame();
  };
  $('keyframeTrack').onchange=renderKeyframes;
  $('keyframeValue').addEventListener('input',()=>{$('keyframeValueRange').value=$('keyframeValue').value;});
  $('keyframeValueRange').addEventListener('input',()=>{$('keyframeValue').value=$('keyframeValueRange').value;});
  $('keyframeUseTime').onclick=()=>{
   if(!file)return;
   $('keyframeTime').value=(Number(source.currentTime)||0).toFixed(2);
  };
  $('keyframeAdd').onclick=addKeyframe;
  renderKeyframes();
 }
 function syncCompareButtons(){
  const disabled=!file||recording||source.readyState<2;
  for(const id of ['compareMain','compareViewer']){
   $(id).disabled=disabled;
   $(id).classList.toggle('is-holding',comparisonHeld&&!disabled);
  }
 }
 function setComparing(enabled){
  const usable=!!file&&!recording&&source.readyState>=2;
  const next=!!enabled&&usable;
  if(comparisonHeld===next)return;
  comparisonHeld=next;
  if(!next)resetFrameHistory(); // avoid temporal effect ghosting after raw frames
  syncCompareButtons();
  renderCurrentFrame();
 }
 function mountCompare(){
  for(const id of ['compareMain','compareViewer']){
   const node=$(id);
   node.addEventListener('pointerdown',event=>{
    if(node.disabled)return;
    if(event.cancelable)event.preventDefault();
    try{node.setPointerCapture?.(event.pointerId);}catch{}
    setComparing(true);
   });
   node.addEventListener('contextmenu',event=>event.preventDefault());
   node.addEventListener('pointercancel',()=>setComparing(false));
   node.addEventListener('lostpointercapture',()=>setComparing(false));
   // Keyboard accessibility: Space/Enter hold also compares the original.
   node.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();setComparing(true);}});
   node.addEventListener('keyup',e=>{if(e.code==='Space'||e.code==='Enter')setComparing(false);});
   node.addEventListener('blur',()=>setComparing(false));
  }
  window.addEventListener('pointerup',()=>setComparing(false));
  window.addEventListener('pointercancel',()=>setComparing(false));
  window.addEventListener('blur',()=>setComparing(false));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setComparing(false);});
  syncCompareButtons();
 }
 function frameTimestamp(seconds){
  const millis=Math.round(Math.max(0,Number(seconds)||0)*1000);
  const total=Math.floor(millis/1000);
  return String(Math.floor(total/3600)).padStart(2,'0')+':'+
   String(Math.floor(total/60)%60).padStart(2,'0')+':'+
   String(total%60).padStart(2,'0')+'.'+String(millis%1000).padStart(3,'0');
 }
 function syncFrameTools(){
  const ready=!!file&&!recording&&source.readyState>=2;
  for(const id of ['frameBack','frameForward','frameSavePng'])$(id).disabled=!ready||framePngBusy;
  $('frameTimeExact').textContent=frameTimestamp(source.currentTime||0);
 }
 function stepFrame(direction){
  if(!file||recording||source.readyState<2)return;
  source.pause();
  const fps=clamp(Number($('frameStepFps').value)||30,1,120);
  const duration=Number(source.duration);
  if(!Number.isFinite(duration)||duration<=0)return;
  const count=Math.round((Number(source.currentTime)||0)*fps);
  const target=clamp((count+direction)/fps,0,Math.max(0,duration-.001));
  source.currentTime=target;
  $('frameToolStatus').textContent='Переход к '+frameTimestamp(target)+'. На iPhone Safari показывает ближайший декодируемый кадр.';
  syncFrameTools();
 }
 let framePngUrl='',framePngBusy=false;
 async function saveFramePng(){
  if(!file||recording||source.readyState<2||framePngBusy)return;
  framePngBusy=true;source.pause();
  const capturedAt=Number(source.currentTime)||0;
  $('frameSavePng').disabled=true;
  try{
   const [w,h]=videoDimensions(1920);
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
   if($('frameSaveEffects').checked){
    // The same renderer and timestamp as the encoded video, not a screenshot
    // of the scaled preview and not the temporary BEFORE/AFTER comparison.
    exportProcessor.reset();holdExportProcessor.reset();
    drawFrame(canvas,true);
    exportProcessor.reset();holdExportProcessor.reset();
   }else window.VHSVideoCleanPath.drawClean(source,canvas);
   if(typeof canvas.toBlob!=='function')throw Error('Этот Safari не поддерживает PNG из Canvas.');
   const png=await new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Не удалось создать PNG.')),'image/png');
   });
   if(framePngUrl)URL.revokeObjectURL(framePngUrl);
   framePngUrl=URL.createObjectURL(png);
   const name=(file.name||'video').replace(/\.[^.]+$/,'').slice(0,50);
   const link=$('framePngDownload');link.href=framePngUrl;
   link.download=name+'_frame_'+capturedAt.toFixed(3).replace('.','-')+'.png';
   link.hidden=false;
   $('frameToolStatus').textContent='PNG готов: '+w+' × '+h+' пикс. Нажми «Скачать созданный PNG» для сохранения в iPhone.';
   // Safari can block an automatic download after an async toBlob; leave the
   // visible link for a second direct user tap.
  }catch(err){$('frameToolStatus').textContent='PNG не создан: '+err.message;}
  finally{framePngBusy=false;syncFrameTools();renderCurrentFrame();}
 }
 function mountFrameTools(){
  $('frameBack').onclick=()=>stepFrame(-1);
  $('frameForward').onclick=()=>stepFrame(1);
  $('frameSavePng').onclick=saveFramePng;
  syncFrameTools();
 }
 function buildModeControls(){
  const fx=window.VHSVideoSpecialModes;
  for(const id of ['bassEffect','highEffect','timelineEffect']){
   const el=$(id);el.replaceChildren();
   fx.EFFECT_IDS.forEach((key,i)=>el.add(new Option(fx.LABELS[i],key)));
  }
  $('bassEffect').value=state.music.bassEffect;
  $('highEffect').value=state.music.highEffect;
  $('timelineEffect').value='tapeChew';
  $('bassEffect').onchange=()=>{state.music.bassEffect=$('bassEffect').value;resetFrameHistory();persist();};
  $('highEffect').onchange=()=>{state.music.highEffect=$('highEffect').value;resetFrameHistory();persist();};
  for(const [key,name] of [
   ['sensitivity','Чувствительность к музыке'],['threshold','Порог срабатывания'],
   ['strength','Сила музыкальных повреждений'],['release','Длительность затухания эффекта']
  ])control($('musicControls'),name,state.music[key],v=>{state.music[key]=v;resetFrameHistory();});
  control($('timelineControls'),'Сила выбранного события',state.timelineStrength,v=>{state.timelineStrength=v;});
  $('fxClassic').onclick=()=>selectMode('classic');
  $('fxMusic').onclick=()=>selectMode('music');
  $('fxTimeline').onclick=()=>selectMode('timeline');
  $('musicActivate').onclick=()=>selectMode(state.fxMode==='music'?'classic':'music');
  $('timelineActivate').onclick=()=>selectMode(state.fxMode==='timeline'?'classic':'timeline');
  $('usePlayhead').onclick=()=>{$('timelineStart').value=Number(source.currentTime||0).toFixed(1);};
  $('addTimelineEvent').onclick=saveTimelineEvent;
  syncModeUI();renderTimeline();
 }
 function renderTimeline(){
  const clipEvents=state.timelineEvents.filter(e=>e.clip===clipIndex).sort((a,b)=>a.time-b.time);
  $('timelineCount').textContent=clipEvents.length+' событий';
  const list=$('timelineEvents'),track=$('timelineTrack');
  list.replaceChildren();track.replaceChildren();
  if(!clipEvents.length){
   const hint=document.createElement('div');hint.className='timelineEmpty';
   hint.textContent='Пока нет событий. Укажи момент, выбери эффект и нажми «Добавить».';
   list.append(hint);
  }
  const duration=Number.isFinite(source.duration)&&source.duration>0?source.duration:1;
  const fx=window.VHSVideoSpecialModes;
  for(const event of clipEvents){
   const display=fx.LABELS[fx.EFFECT_IDS.indexOf(event.effect)]||event.effect;
   const mark=document.createElement('button');mark.type='button';mark.className='timelineMarker';
   mark.style.left=Math.max(0,Math.min(99,event.time/duration*100))+'%';
   mark.style.width=Math.max(.7,Math.min(100,event.duration/duration*100))+'%';
   mark.title=display+' · '+event.time.toFixed(1)+' с';
   mark.setAttribute('aria-label',mark.title);
   mark.addEventListener('click',()=>selectTimelineEvent(event));
   track.append(mark);
   const row=document.createElement('div');row.className='timelineEvent';row.dataset.live=String(fx.isLive(event));
   const go=document.createElement('button');go.type='button';go.className='timelineGo';
   const title=document.createElement('strong');title.textContent=(fx.isLive(event)?'ЖИВАЯ · ':'')+display;
   const desc=document.createElement('small');desc.textContent=event.time.toFixed(1)+' с • '+event.duration.toFixed(1)+' с • '+event.strength+'%';
   go.append(title,desc);
   go.addEventListener('click',()=>selectTimelineEvent(event));
   const del=document.createElement('button');del.type='button';del.className='timelineDelete';
   del.textContent='✕';del.title='Удалить '+display;del.setAttribute('aria-label',del.title);
   del.addEventListener('click',()=>{
    if(recording)return;
    state.timelineEvents=state.timelineEvents.filter(e=>e.id!==event.id);
    if(selectedTimelineId===event.id){selectedTimelineId='';$('addTimelineEvent').textContent='＋ Добавить повреждение';}
    persist();resetFrameHistory();renderTimeline();renderCurrentFrame();
   });
   row.append(go,del);list.append(row);
  }
  $('timelineNow').textContent=timeString(source.currentTime);
  updateKeyframePlayhead();
 }
 function selectTimelineEvent(event){
  if(recording||!file)return;
  selectedTimelineId=event.id;
  $('timelineStart').value=event.time.toFixed(1);
  $('timelineDuration').value=event.duration.toFixed(1);
  $('timelineEffect').value=event.effect;
  $('addTimelineEvent').textContent='✓ Сохранить изменения';
  state.timelineStrength=event.strength;
  // Slider display and slider value stay synchronized with the selected event.
  const slider=$('timelineControls').querySelector('input[type=range]');
  if(slider){slider.value=event.strength;slider.dispatchEvent(new Event('input',{bubbles:true}));}
  source.currentTime=Math.min(source.duration||event.time+1,event.time+Math.min(event.duration*.15,.15));
  updateTime();
 }
 function saveTimelineEvent(){
  if(!file||recording){textStatus('Сначала загрузи видео и останови экспорт.');return;}
  const fx=window.VHSVideoSpecialModes;
  const input={id:selectedTimelineId||('ev'+Date.now().toString(36)+Math.floor(Math.random()*999)),
   clip:clipIndex,time:Number($('timelineStart').value),duration:Number($('timelineDuration').value),
   effect:$('timelineEffect').value,strength:Number(state.timelineStrength)};
  const e=fx.cleanEvent(input);
  if(!e){textStatus('Проверь время, длительность и тип повреждения.');return;}
  if(Number.isFinite(source.duration)&&source.duration>0&&e.time>=source.duration){
   textStatus('Начало события должно быть внутри загруженного клипа.');return;
  }
  if(!selectedTimelineId&&state.timelineEvents.length>=120){textStatus('Лимит: 120 событий. Удали ненужные.');return;}
  if(selectedTimelineId)state.timelineEvents=state.timelineEvents.map(old=>old.id===selectedTimelineId?e:old);
  else state.timelineEvents.push(e);
  selectedTimelineId='';$('addTimelineEvent').textContent='＋ Добавить повреждение';
  persist();resetFrameHistory();renderTimeline();renderCurrentFrame();
  if(!fx.isLive(e)&&state.fxMode!=='timeline')selectMode('timeline');
 }
 function specialEffectsAt(time){
  const special=window.VHSVideoSpecialModes;
  if(state.fxMode==='timeline')return special.eventsAt(time,clipIndex,special.baseEvents(state.timelineEvents));
  if(state.fxMode==='music'){
   const readings=preciseJob?window.VHSPreciseExport.levels(preciseAudio,globalVideoTime()):audioEngine.getLevels();
   const dt=Math.max(0,Math.min(.5,time-lastMusicTime))||.08;
   if(time<lastMusicTime-.1)lastMusicState={bass:0,high:0};
   const m=special.musicAt(readings,state.music,lastMusicState,dt);
   lastMusicState=m.levels;lastMusicTime=time;
   $('bassMeter').value=Math.round(m.raw.bass*100);
   $('highMeter').value=Math.round(m.raw.high*100);
   $('bassLevel').textContent=Math.round(m.raw.bass*100)+'%';
   $('highLevel').textContent=Math.round(m.raw.high*100)+'%';
   $('musicStatus').textContent=readings.available?
    'Анализ звука видео включён. Басы и высокие частоты управляют выбранными эффектами.':
    'Нажми ▶ для анализа звуковой дорожки. Без звука эффекты не запускаются.';
   return m.values;
  }
  return null;
 }
 function musicLoadStatus(message){$('musicLoadStatus').textContent=message;}
 function musicDuration(){return audioEngine.getMusicDuration();}
 function trimState(){
  const duration=musicDuration();
  if(!duration)return{duration:0,start:0,end:0};
  const start=clamp(Number(state.mix.musicOffset)||0,0,Math.max(0,duration-.1));
  const end=state.mix.musicTrimEnd>0?clamp(Number(state.mix.musicTrimEnd),start+.05,duration):duration;
  return{duration,start,end};
 }
 function refreshMusicTrim(){
  const {duration,start,end}=trimState();
  $('musicTrim').hidden=!duration;
  if(!duration){audioStudio?.redrawMain();return;}
  for(const id of ['musicTrimStartRange','musicTrimEndRange'])$(id).max=String(duration);
  $('musicTrimStartRange').value=String(start);
  $('musicTrimEndRange').value=String(end);
  $('musicTrimStartInput').value=String(Number(start.toFixed(2)));
  $('musicTrimEndInput').value=String(Number(end.toFixed(2)));
  $('musicTrimStartLabel').textContent=timeString(start);
  $('musicTrimEndLabel').textContent=timeString(end);
  $('musicTrimDuration').textContent='Длительность выбранного отрывка: '+(end-start).toFixed(1)+' сек. из '+duration.toFixed(1)+' сек.';
  audioStudio?.redrawMain();
 }
 function changeMusicTrim(edge,value){
  const {duration,start,end}=trimState();
  if(!duration||recording)return;
  const requested=Number(value);
  if(!Number.isFinite(requested))return;
  if(edge==='start')state.mix.musicOffset=clamp(requested,0,Math.max(0,end-.1));
  else state.mix.musicTrimEnd=clamp(requested,Math.min(duration,start+.1),duration);
  audioEngine.setMix(state.mix);
  syncAudio(!source.paused);persist();refreshMusicTrim();
 }
 function showMusicSelection(){
  const track=state.selectedTrack;
  $('musicSelection').hidden=!track;
  $('mainTrackEditor').hidden=!track;
  $('mainTrackName').textContent=track?.title||'Основная дорожка';
  $('musicTrackEnabled').checked=state.mix.musicEnabled!==false;
  $('mainTrackEditor').classList.toggle('trackMuted',state.mix.musicEnabled===false);
  $('musicTrackEnabledText').textContent=state.mix.musicEnabled===false?'Дорожка выключена':'Дорожка включена';
  if(track){
   $('musicTitle').textContent=track.title||'Без названия';
   $('musicArtist').textContent=track.kind==='video'?'Аудиодорожка из видео': 'Локальный аудиофайл';
   $('musicMemoryStatus').textContent=musicDuration()?
    'Длительность: '+timeString(musicDuration())+(track.kind==='video'?' · звук читается из видео локально.':' · загружен в память для обработки.') :
    'Файл нужно выбрать заново после перезапуска приложения.';
  }
  refreshMusicTrim();
 }
 function clearMusicSource(){audioEngine.setMusicBuffer(null);}
 async function prepareMusicVideo(inputFile,request){
  // Never play the second video in a hidden <video>. iOS Safari may interrupt
  // the primary video, including leaving the primary play control unresponsive.
  const bytes=await window.VHSVideoAudioExtract.extract(inputFile);
  if(request!==musicRequest)return 0;
  const buffer=await audioEngine.ctx.decodeAudioData(bytes);
  if(request!==musicRequest)return 0;
  if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<=0)
   throw Error('Safari не смог декодировать извлечённую аудиодорожку.');
  const pcm=buffer.length*buffer.numberOfChannels*4;
  if(pcm>120*1024*1024)
   throw Error('Дорожка слишком длинная для памяти iPhone. Выбери более короткое видео.');
  audioEngine.setMusicBuffer(buffer);
  return buffer.duration;
 }
 async function loadMusicTrack(inputFile,kind='file'){
  if(recording){musicLoadStatus('Нельзя менять музыку во время экспорта.');return;}
  if(!inputFile)return;
  const request=++musicRequest;musicLoading=true;
  clearMusicSource();state.selectedTrack=null;showMusicSelection();
  musicLoadStatus(kind==='video'?'Извлекаю только звуковые данные из видео, не включая видеоплеер…':'Открываю аудиофайл…');
  try{
   await audioEngine.start(false);
   if(request!==musicRequest)return;
   let duration;
   if(kind==='video'){
    duration=await prepareMusicVideo(inputFile,request);
   }else{
    if(inputFile.size>100*1024*1024)throw Error('Аудиофайл больше 100 МБ. Выбери файл поменьше.');
    const bytes=await inputFile.arrayBuffer();
    if(request!==musicRequest)return;
    const buffer=await audioEngine.ctx.decodeAudioData(bytes);
    if(request!==musicRequest)return;
    if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<=0)throw Error('Safari не может прочитать это аудио.');
    const pcmSize=buffer.length*buffer.numberOfChannels*4;
    const extraPcm=audioEngine.extraAudio.reduce((sum,t)=>sum+t.buffer.length*t.buffer.numberOfChannels*4,0);
    if(pcmSize>120*1024*1024||pcmSize+extraPcm>160*1024*1024)
     throw Error('Недостаточно памяти для всех аудиодорожек. Убери одну из дополнительных или выбери файл короче.');
    audioEngine.setMusicBuffer(buffer);
    duration=buffer.duration;
   }
   if(request!==musicRequest)return;
   state.selectedTrack={kind,title:inputFile.name,duration};
   // New tracks must not inherit a silent timeline from the previous track.
   if(!Number.isFinite(Number(state.mix.musicVolume))||Number(state.mix.musicVolume)<=0)state.mix.musicVolume=75;
   Object.assign(state.mix,{musicEnabled:true,musicStart:0,musicOffset:0,musicTrimEnd:duration,musicLoop:true,fadeIn:0,fadeOut:0});
   state.keepAudio=true;
   $('keepAudio').checked=true;$('musicVideoStart').value='0';$('musicFadeIn').value='0';$('musicFadeOut').value='0';$('musicLoop').checked=true;
   setControlByTitle($('musicMixerControls'),'Громкость добавленной музыки',state.mix.musicVolume);
   audioEngine.setMix(state.mix);syncAudio(!source.paused);
   showMusicSelection();persist();
   musicLoadStatus('Готово: '+timeString(duration)+'. Нажми ▶ для просмотра со звуком. Если iPhone блокирует звук, нажми «Включить звук».');
   updateAudioAccess();
  }catch(e){
   if(request===musicRequest){
    clearMusicSource();state.selectedTrack=null;showMusicSelection();persist();
    musicLoadStatus('Не удалось добавить дорожку: '+e.message);
   }
  }finally{if(request===musicRequest)musicLoading=false;}
 }
 function removeMusicTrack(){
  if(recording){musicLoadStatus('Останови экспорт перед удалением музыки.');return;}
  musicRequest++;musicLoading=false;clearMusicSource();
  state.selectedTrack=null;state.mix.musicOffset=0;state.mix.musicTrimEnd=0;
  audioEngine.setMix(state.mix);syncAudio(!source.paused);
  showMusicSelection();persist();
  musicLoadStatus('Дорожка удалена. Оригинальный звук видео сохранён.');
 }
 function releaseOnLeave(event){
  if(event?.persisted){audioEngine.stopMusic();return;}
  musicRequest++;musicLoading=false;
  clearMusicSource();audioStudio?.clear();
  if(!event?.persisted)audioEngine.release();
 }
 function updateAudioAccess(){
  const el=$('audioAccessStatus');if(!el)return;
  const status=audioEngine.ctx?.state;
  el.textContent=status==='running'?'Аудиодвижок активен.':status==='interrupted'?'iPhone прервал звук. Нажми «Включить звук».':status==='suspended'?'Звук ожидает разрешения iPhone. Нажми «Включить звук».':'Звук запускается при воспроизведении.';
 }
 async function unlockAudio(){
  await audioEngine.start(true);audioErrorShown=false;updateAudioAccess();syncAudio(!source.paused);
 }
 function mountMusicLibrary(){
  audioEngine.onStateChange=()=>{updateAudioAccess();if(audioEngine.ctx?.state==='running')syncAudio(!source.paused);};
  $('audioUnlock').onclick=async()=>{
   try{
    const unlock=unlockAudio();
    let playback=Promise.resolve();
    if(file&&source.paused){try{playback=source.play();}catch(err){playback=Promise.reject(err);}}
    await Promise.all([unlock,playback]);syncAudio(!source.paused);
    musicLoadStatus(file?'Звук включён. Проверь воспроизведение.':'Звук включён. Добавь видео для воспроизведения.');
   }catch(err){updateAudioAccess();musicLoadStatus('Не удалось включить звук: '+err.message);}
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&audioEngine.connected){void audioEngine.resume(false).catch(()=>{});updateAudioAccess();}});
  updateAudioAccess();
  const mix=$('musicMixerControls');
  control($('videoMixerControls'),'Громкость оригинального звука видео',state.mix.videoVolume,v=>{if(recording)return;state.mix.videoVolume=v;syncAudio(!source.paused);});
  $('videoTrackEnabled').checked=state.mix.videoEnabled!==false;
  $('videoTrackEnabled').onchange=()=>{if(recording){$('videoTrackEnabled').checked=state.mix.videoEnabled!==false;return;}state.mix.videoEnabled=$('videoTrackEnabled').checked;persist();syncAudio(!source.paused);};
  $('musicTrackEnabled').checked=state.mix.musicEnabled!==false;
  $('musicTrackEnabled').onchange=()=>{if(recording){$('musicTrackEnabled').checked=state.mix.musicEnabled!==false;return;}state.mix.musicEnabled=$('musicTrackEnabled').checked;showMusicSelection();persist();syncAudio(!source.paused);syncSectionLights();};
  control(mix,'Громкость добавленной музыки',state.mix.musicVolume,v=>{if(recording)return;state.mix.musicVolume=v;syncAudio(!source.paused);});
  $('musicVideoStart').value=String(state.mix.musicStart);
  $('musicVideoStart').onchange=()=>{
   const v=Number($('musicVideoStart').value);
   state.mix.musicStart=Number.isFinite(v)?clamp(v,0,7200):0;
   $('musicVideoStart').value=String(state.mix.musicStart);
   persist();syncAudio(!source.paused);
  };
  for(const [id,key] of [['musicFadeIn','fadeIn'],['musicFadeOut','fadeOut']]){
   $(id).value=String(state.mix[key]||0);
   $(id).onchange=()=>{state.mix[key]=clamp(Number($(id).value)||0,0,30);audioEngine.setMix(state.mix);persist();syncAudio(!source.paused);};
  }
  $('musicLoop').checked=!!state.mix.musicLoop;
  $('musicLoop').onchange=()=>{state.mix.musicLoop=$('musicLoop').checked;persist();syncAudio(!source.paused);};
  $('musicFileInput').onchange=e=>{
   const selected=e.target.files?.[0];
   if(selected)loadMusicTrack(selected,'file');
   e.target.value='';
  };
  $('musicVideoInput').onchange=e=>{
   const selected=e.target.files?.[0];
   if(selected)loadMusicTrack(selected,'video');
   e.target.value='';
  };
  for(const [id,edge] of [['musicTrimStartRange','start'],['musicTrimEndRange','end']]){
   $(id).oninput=()=>changeMusicTrim(edge,$(id).value);
  }
  for(const [id,edge] of [['musicTrimStartInput','start'],['musicTrimEndInput','end']]){
   $(id).onchange=()=>changeMusicTrim(edge,$(id).value);
  }
  $('musicTrimReset').onclick=()=>{
   const duration=musicDuration();if(!duration||recording)return;
   state.mix.musicOffset=0;state.mix.musicTrimEnd=duration;
   audioEngine.setMix(state.mix);syncAudio(!source.paused);persist();refreshMusicTrim();
  };
  audioStudio=window.VHSVideoAudioStudio.create({
   engine:audioEngine,mix:state.mix,sync:()=>syncAudio(!source.paused),
   status:musicLoadStatus,isRecording:()=>!!recording,onChange:()=>{persist();refreshMusicTrim();syncSectionLights();}
  });
  $('removeMusic').onclick=removeMusicTrack;
  $('openTrackTrim').onclick=()=>showAudioSection('trim');
  showMusicSelection();
  if(state.selectedTrack)musicLoadStatus('После перезапуска выбери локальный файл или видео заново: '+state.selectedTrack.title);
 }
 function mountFilmDamageControls(){
  const box=$('filmDamageControls');box.replaceChildren();
  $('filmDamageEnabled').checked=!!state.filmDamage.enabled;
  $('filmDamageEnabled').onchange=()=>{
   state.filmDamage.enabled=$('filmDamageEnabled').checked;
   if(state.filmDamage.enabled&&['leak','dust','grain','scratches','flicker','halation'].every(k=>state.filmDamage[k]===0)){
    state.filmDamage.leak=70;
    setControlByTitle($('filmDamageControls'),'Сила засветов',70);
   }
   persist();renderCurrentFrame();
  };
  $('filmLeakType').value=state.filmDamage.type;
  $('filmLeakType').onchange=()=>{
   state.filmDamage.type=$('filmLeakType').value;
   if(!state.filmDamage.enabled&&['leak','dust','grain','scratches','flicker','halation'].every(k=>Number(state.filmDamage[k])===0)){
    state.filmDamage.leak=70;
    setControlByTitle($('filmDamageControls'),'Сила засветов',70);
   }
   if(!state.filmDamage.enabled)enableAfterZero('damage');
   persist();renderCurrentFrame();
  };
  const names={leak:'Сила засветов',dust:'Пыль и грязь',grain:'Живое зерно',scratches:'Царапины',
   flicker:'Мерцание экспозиции',halation:'Свечение света (halation)'};
  for(const [id,label] of Object.entries(names))
   control(box,label,state.filmDamage[id],v=>{state.filmDamage[id]=v;});
 }
 const CASSETTE_FIELDS=['vhsEnabled','filmEnabled','glitchEnabled','preset','master','mode','modeStrength','tape','signalWidth',
  'eventDensity','glitchStrength','fxMode','music','speed','filmId','filmStrength','signal','glitches','audio','camera','filmDamage'];
 function cassetteSnapshot(){
  const result={};
  for(const key of CASSETTE_FIELDS)result[key]=JSON.parse(JSON.stringify(state[key]));
  return result;
 }
 function setCassetteBefore(snapshot){
  cassetteBefore=JSON.parse(JSON.stringify(snapshot));
  try{localStorage.setItem(CASSETTE_BACKUP_KEY,JSON.stringify({version:1,settings:cassetteBefore}));}catch{}
 }
 function clearCassetteBefore(){
  cassetteBefore=null;
  try{localStorage.removeItem(CASSETTE_BACKUP_KEY);}catch{}
 }
 function cancelCassette(){
  if(recording||!state.selectedCassetteId)return;
  if(cassetteBefore){
   applyCassetteSnapshot(cassetteBefore,null);
  }else{
   // Old 0.7.5 installs have no prior-cassette snapshot. In that one case
   // disable the cassette's processing without wiping media or audio.
   const neutral=JSON.parse(JSON.stringify(state));
   window.VHSVideoEffectsReset.zero(neutral);
   applyCassetteSnapshot(neutral,null);
  }
  clearCassetteBefore();
  renderCassetteShelf();
  $('cassetteStatus').textContent='Кассета снята. Настройки до её выбора восстановлены (для старой кассеты — эффекты обнулены).';
 }
 function selectCassette(cassette){
  if(recording)return;
  if(state.selectedCassetteId===cassette.id){cancelCassette();return;}
  if(!state.selectedCassetteId||!cassetteBefore)setCassetteBefore(cassetteSnapshot());
  applyCassetteSnapshot(cassette.settings,cassette.id);
  renderCassetteShelf();
  $('cassetteStatus').textContent='Применена кассета «'+cassette.name+'». Нажми на неё ещё раз или «✕ Снять кассету» для отмены.';
 }
 function applyCassetteSnapshot(snapshot,id){
  if(recording)return;
  if(!snapshot||typeof snapshot!=='object')return;
  for(const key of CASSETTE_FIELDS){
   if(!Object.prototype.hasOwnProperty.call(snapshot,key))continue;
   const value=snapshot[key],original=defaults[key];
   if(value===null||(Array.isArray(value))||typeof value!==typeof original)continue;
   if(original&&typeof original==='object'){
    state[key]={...original,...state[key],...value};
    if(key==='camera'){
     state.camera.positions={...defaults.camera.positions,...state.camera.positions,...value.positions};
     state.camera.sizes={...defaults.camera.sizes,...state.camera.sizes,...value.sizes};
    }
   }else state[key]=value;
  }
  state.selectedCassetteId=id;
  syncCassetteUI();persist();resetFrameHistory();syncAudio(!source.paused);renderCurrentFrame();
 }
 function setControlByTitle(parent,title,value){
  if(!parent||value===undefined)return;
  for(const item of parent.querySelectorAll('.control')){
   if(item.querySelector('strong')?.textContent!==title)continue;
   const slider=item.querySelector('input[type="range"]'),count=item.querySelector('em');
   if(slider)slider.value=String(value);
   if(count)count.textContent=String(value)+'%';
  }
 }
 function syncCassetteUI(){
  for(const [id,key] of [['vhsEnabled','vhsEnabled'],['filmEnabled','filmEnabled'],['glitchEnabled','glitchEnabled']])
   $(id).checked=!!state[key];
  $('vhsPreset').value=state.preset;$('tapeKind').value=state.tape;
  $('signalWidth').value=state.signalWidth;$('modeSelect').value=state.mode;
  $('filmSelect').value=state.filmId;
  $('audioEnabled').checked=!!state.audio.enabled;$('audioMode').value=state.audio.mode;
  setControlByTitle($('vhsControls'),'Общая сила VHS',state.master);
  const sig={chromaBleed:'Растекание цвета',composite:'Артефакты композитного сигнала',edgeWave:'Нестабильность видеострок',
   tracking:'Помехи видеоголовки (1–4 полосы)',noise:'Шум и снег',chromaLoss:'Выпадения цвета',ringing:'Контурное эхо'};
  for(const [key,label] of Object.entries(sig))setControlByTitle($('vhsControls'),label,state.signal[key]);
  setControlByTitle($('modeStrengthControl'),'Сила режима (MiniDV / CRT / Night Vision)',state.modeStrength);
  setControlByTitle($('filmControls'),'Сила плёнки',state.filmStrength);
  for(const [key,label] of [['strength','Сила деградации аудио'],['hiss','Шипение ленты'],['wow','Плавание звука / Wow'],
   ['flutter','Дрожание звука / Flutter'],['drop','Выпадения звука'],['saturation','Перегрузка и насыщение']])
   setControlByTitle($('audioControls'),label,state.audio[key]);
  mountGlitchControls();
  $('eventControls').replaceChildren();
  control($('eventControls'),'Частота случайных сбоев',state.eventDensity,v=>{state.eventDensity=v;resetFrameHistory();});
  control($('eventControls'),'Общая сила дополнительных помех',state.glitchStrength,v=>{state.glitchStrength=v;resetFrameHistory();});
  for(const [key,label] of [['sensitivity','Чувствительность к музыке'],['threshold','Порог срабатывания'],
   ['strength','Сила музыкальных повреждений'],['release','Длительность затухания эффекта']])
   setControlByTitle($('musicControls'),label,state.music[key]);
  $('bassEffect').value=state.music.bassEffect;$('highEffect').value=state.music.highEffect;
  mountCameraControls();mountFilmDamageControls();syncModeUI();renderFilmSelect();
  const sp=$('vhsControls').querySelector('select');if(sp)sp.value=state.speed;
 }
 function builtInCassettes(){
  const base=Object.fromEntries(CASSETTE_FIELDS.map(k=>[k,JSON.parse(JSON.stringify(defaults[k]))]));
  const make=(id,name,patch)=>({id,name,builtin:true,settings:{...JSON.parse(JSON.stringify(base)),...patch}});
  return [
   make('builtin-home','ДОМАШНЯЯ VHS · 1997',{vhsEnabled:true,tape:'used',preset:'classic',master:57,
    filmDamage:{...base.filmDamage,enabled:true,type:'edge-left',leak:40,dust:8,grain:20,scratches:8,flicker:12,halation:12}}),
   make('builtin-chewed','ЗАЖЁВАННАЯ · RENTAL',{vhsEnabled:true,tape:'chewed',preset:'damaged',master:85,
    eventDensity:85,glitchStrength:90,glitchEnabled:true,glitches:{...base.glitches,tapeChew:85,dropouts:83,headClog:75}}),
   make('builtin-film','ЗАСВЕЧЕННАЯ ПЛЁНКА',{filmEnabled:true,vhsEnabled:false,filmDamage:{...base.filmDamage,enabled:true,type:'random',
    leak:80,dust:40,scratches:48,grain:57,halation:70,flicker:39}}),
   make('builtin-hi8','HI8 · ЧИСТАЯ ЗАПИСЬ',{vhsEnabled:true,tape:'hi8',preset:'camcorder',master:40,
    filmDamage:{...base.filmDamage,enabled:false},glitchEnabled:false})
  ];
 }
 function renderCassetteShelf(){
  const shelf=$('cassetteShelf');shelf.replaceChildren();
  const all=[...builtInCassettes(),...(Array.isArray(state.cassettes)?state.cassettes:[])];
  for(const cassette of all){
   if(!cassette||!cassette.settings)continue;
   const card=document.createElement('div');card.className='cassetteCard';
   card.classList.toggle('selected',state.selectedCassetteId===cassette.id);
   const face=document.createElement('button');face.type='button';face.className='cassetteFace';
   face.setAttribute('aria-label',(state.selectedCassetteId===cassette.id?'Снять кассету ':'Применить кассету ')+cassette.name);
   face.setAttribute('aria-pressed',String(state.selectedCassetteId===cassette.id));
   const top=document.createElement('div');top.className='cassetteTop';
   top.textContent=cassette.builtin?'VHS VIDEO LAB  ·  FACTORY TAPE':'VHS VIDEO LAB  ·  MY TAPE';
   const reels=document.createElement('div');reels.className='cassetteReels';
   reels.innerHTML='<span class="cassetteReel"></span><span class="cassetteReel"></span>';
   const stripe=document.createElement('div');stripe.className='cassetteLabel';stripe.textContent=cassette.name;
   face.append(top,reels,stripe);
   face.onclick=()=>selectCassette(cassette);
   const footer=document.createElement('div');footer.className='cassetteFooter';
   const name=document.createElement('span');name.textContent=cassette.builtin?'ВСТРОЕННАЯ':'МОЯ КАССЕТА';
   footer.append(name);
   if(state.selectedCassetteId===cassette.id){const checked=document.createElement('span');checked.textContent='✓ ВЫБРАНА';checked.className='cassetteSelectedTag';footer.append(checked);}
   if(!cassette.builtin){
    const del=document.createElement('button');del.className='cassetteDelete';del.type='button';del.textContent='Удалить';
    del.onclick=()=>{if(recording)return;if(state.selectedCassetteId===cassette.id)cancelCassette();state.cassettes=state.cassettes.filter(x=>x.id!==cassette.id);persist();renderCassetteShelf();};
    footer.append(del);
   }
   card.append(face,footer);shelf.append(card);
  }
  $('cassetteDeselect').disabled=recording||!state.selectedCassetteId;
  syncSectionLights();
 }
 function mountCassetteShelf(){
  $('cassetteDeselect').onclick=cancelCassette;
  $('cassetteSave').onclick=()=>{
   if(recording)return;
   const name=$('cassetteName').value.trim().slice(0,44);
   if(!name){$('cassetteStatus').textContent='Введи название кассеты.';return;}
   if(state.cassettes.length>=40){$('cassetteStatus').textContent='Максимум 40 своих кассет.';return;}
   const item={id:'user-'+Date.now().toString(36)+'-'+Math.floor(Math.random()*1000),name,settings:cassetteSnapshot()};
   state.cassettes.push(item);
   if(!state.selectedCassetteId||!cassetteBefore)setCassetteBefore(cassetteSnapshot());
   state.selectedCassetteId=item.id;persist();renderCassetteShelf();
   $('cassetteName').value='';$('cassetteStatus').textContent='Кассета сохранена: '+name;
  };
  $('cassetteExport').onclick=()=>{
   const blob=new Blob([JSON.stringify({kind:'VHS_VIDEO_CASSETTES',version:1,cassettes:state.cassettes},null,2)],{type:'application/json'});
   const link=document.createElement('a'),url=URL.createObjectURL(blob);
   link.href=url;link.download='VHS_VIDEO_CASSETTES.json';document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),2000);
   $('cassetteStatus').textContent='Файл JSON создан. Сохрани его через меню iPhone.';
  };
  $('cassetteImport').onchange=async e=>{
   const file=e.target.files?.[0];e.target.value='';
   if(!file||recording)return;
   try{
    if(file.size>300000)throw Error('JSON-файл слишком большой.');
    const content=JSON.parse(await file.text());
    if(content?.kind!=='VHS_VIDEO_CASSETTES'||!Array.isArray(content.cassettes))throw Error('Не найден архив видеокассет.');
    let n=0;
    for(const item of content.cassettes){
     if(state.cassettes.length>=40)break;
     if(!item||typeof item.name!=='string'||!item.settings||typeof item.settings!=='object')continue;
     const settings=Object.fromEntries(CASSETTE_FIELDS.filter(k=>k in item.settings).map(k=>[k,item.settings[k]]));
     state.cassettes.push({id:'import-'+Date.now().toString(36)+'-'+n,name:item.name.slice(0,44),settings});n++;
    }
    persist();renderCassetteShelf();$('cassetteStatus').textContent='Импортировано '+n+' кассет.';
   }catch(err){$('cassetteStatus').textContent='Не удалось импортировать: '+err.message;}
  };
  renderCassetteShelf();
 }
 function enableAfterZero(group){
  // Reactivate an effect on the user's next deliberate adjustment.
  if(group==='vhs'){
   state.vhsEnabled=true;
   if(state.master===0)state.master=65;
   $('vhsEnabled').checked=true;
   setControlByTitle($('vhsControls'),'Общая сила VHS',state.master);
  }else if(group==='glitch'){
   state.glitchEnabled=true;
   if(state.glitchStrength===0)state.glitchStrength=85;
   $('glitchEnabled').checked=true;
   setControlByTitle($('eventControls'),'Общая сила дополнительных помех',state.glitchStrength);
  }else if(group==='film'){
   state.filmEnabled=true;
   if(state.filmStrength===0)state.filmStrength=85;
   $('filmEnabled').checked=true;
   setControlByTitle($('filmControls'),'Сила плёнки',state.filmStrength);
  }else if(group==='damage'){
   state.filmDamage.enabled=true;
   $('filmDamageEnabled').checked=true;
  }else if(group==='audio'){
   state.audio.enabled=true;
   if(state.audio.strength===0)state.audio.strength=65;
   $('audioEnabled').checked=true;
   setControlByTitle($('audioControls'),'Сила деградации аудио',state.audio.strength);
  }
  persist();syncAudio(!source.paused);renderCurrentFrame();
 }
 function enableAfterResetInput(input){
  if(!input||input.type!=='range'||Number(input.value)<=0)return;
  if(input.closest('#filmDamageControls')&&!state.filmDamage.enabled)enableAfterZero('damage');
  else if(input.closest('#filmControls')&&!state.filmEnabled)enableAfterZero('film');
  else if(input.closest('#audioControls')&&!state.audio.enabled)enableAfterZero('audio');
  else if(input.closest('#vhsControls')&&!state.vhsEnabled)enableAfterZero('vhs');
  else if(input.closest('#glitchControls')&&!state.glitchEnabled)enableAfterZero('glitch');
  else if(input.closest('#eventControls')&&!state.glitchEnabled)enableAfterZero('glitch');
 }
 function mountControls(){
  control($('vhsControls'),'Общая сила VHS',state.master,v=>{state.master=v;resetFrameHistory();});
  const tape=document.createElement('label');tape.textContent='Режим видеокассеты';
  const sp=document.createElement('select');for(const p of ['SP','LP','EP'])sp.add(new Option(p,p));sp.value=state.speed;
  sp.addEventListener('change',()=>{state.speed=sp.value;persist();renderCurrentFrame();});tape.append(sp);$('vhsControls').append(tape);
  for(const [id,label] of [['chromaBleed','Растекание цвета'],['composite','Артефакты композитного сигнала'],['edgeWave','Нестабильность видеострок'],['tracking','Помехи видеоголовки (1–4 полосы)'],['noise','Шум и снег'],['chromaLoss','Выпадения цвета'],['ringing','Контурное эхо']]){
   control($('vhsControls'),label,state.signal[id],v=>state.signal[id]=v);
  }
  control($('modeStrengthControl'),'Сила режима (MiniDV / CRT / Night Vision)',state.modeStrength,v=>{state.modeStrength=v;resetFrameHistory();});
  function mountEventControls(){
   const parent=$('eventControls');parent.replaceChildren();
   control(parent,'Частота случайных сбоев',state.eventDensity,v=>{state.eventDensity=v;resetFrameHistory();});
   control(parent,'Общая сила дополнительных помех',state.glitchStrength,v=>{state.glitchStrength=v;resetFrameHistory();});
  }
  mountEventControls();mountGlitchControls();
  const tapes=$('tapeKind');
  for(const def of window.VHSVideoGlitchFX.TAPES)tapes.add(new Option(def.name,def.id));
  tapes.value=state.tape;
  tapes.onchange=()=>{
   state.tape=tapes.value;
   if(!state.vhsEnabled||state.master===0)enableAfterZero('vhs');
   persist();resetFrameHistory();renderCurrentFrame();
  };
  $('signalWidth').value=state.signalWidth;
  $('signalWidth').onchange=()=>{
   state.signalWidth=$('signalWidth').value;resetFrameHistory();persist();renderCurrentFrame();
  };
  $('modeSelect').value=state.mode;
  $('modeSelect').onchange=()=>{
   state.mode=$('modeSelect').value;
   if(state.mode!=='vhs'&&state.modeStrength===0){
    state.modeStrength=75;
    setControlByTitle($('modeStrengthControl'),'Сила режима (MiniDV / CRT / Night Vision)',75);
   }
   persist();resetFrameHistory();renderCurrentFrame();
  };
  $('glitchEnabled').checked=state.glitchEnabled;
  $('glitchEnabled').onchange=()=>{
   state.glitchEnabled=$('glitchEnabled').checked;
   if(state.glitchEnabled&&state.glitchStrength===0){
    state.glitchStrength=85;
    if(Object.values(state.glitches).every(v=>Number(v)===0))Object.assign(state.glitches,glitchDefaults);
    syncCassetteUI();
   }
   persist();resetFrameHistory();renderCurrentFrame();
  };
  for(const [name,fn] of [
    ['gentleGlitch',d=>d.group==='digital'?0:Math.min(d.default,22)],
    ['chaosGlitch',d=>Math.min(100,Math.round(d.default*1.75))],
    ['offGlitch',()=>0]
  ])$(name).onclick=()=>{
    for(const def of glitchMeta)state.glitches[def.id]=fn(def);
    if(name==='chaosGlitch')state.eventDensity=80;
    if(name==='gentleGlitch')state.eventDensity=35;
    if(name==='offGlitch')state.eventDensity=0;
    if(name!=='offGlitch'){
     state.glitchEnabled=true;
     if(state.glitchStrength===0)state.glitchStrength=85;
     $('glitchEnabled').checked=true;
    }
    mountEventControls();mountGlitchControls();
    setControlByTitle($('eventControls'),'Общая сила дополнительных помех',state.glitchStrength);
    persist();resetFrameHistory();renderCurrentFrame();
  };
  const audio=$('audioControls');
  for(const [id,label] of [
    ['strength','Сила деградации аудио'],['hiss','Шипение ленты'],
    ['wow','Плавание звука / Wow'],['flutter','Дрожание звука / Flutter'],
    ['drop','Выпадения звука'],['saturation','Перегрузка и насыщение']
  ])control(audio,label,state.audio[id],v=>{state.audio[id]=v;syncAudio();});
  $('audioEnabled').checked=state.audio.enabled;
  $('audioEnabled').onchange=()=>{
   state.audio.enabled=$('audioEnabled').checked;
   if(state.audio.enabled&&state.audio.strength===0){
    state.audio.strength=65;
    setControlByTitle($('audioControls'),'Сила деградации аудио',65);
   }
   syncAudio();persist();
  };
  $('audioMode').value=state.audio.mode;
  $('audioMode').onchange=()=>{state.audio.mode=$('audioMode').value;syncAudio();persist();};
  control($('filmControls'),'Сила плёнки',state.filmStrength,v=>state.filmStrength=v);
  $('vhsEnabled').checked=state.vhsEnabled;$('filmEnabled').checked=state.filmEnabled;
  $('vhsPreset').value=state.preset;
  $('outputSize').value=state.size;$('fps').value=String(state.fps);
  $('exportScope').value=state.exportScope;
  $('keepAudio').checked=state.keepAudio;
  mountCameraControls();mountFilmDamageControls();buildModeControls();mountMusicLibrary();mountCassetteShelf();
  $('vhsEnabled').onchange=()=>{
   state.vhsEnabled=$('vhsEnabled').checked;
   if(state.vhsEnabled&&state.master===0){
    state.master=65;
    if(Object.values(state.signal).every(v=>Number(v)===0))Object.assign(state.signal,defaults.signal);
    syncCassetteUI();
   }
   persist();renderCurrentFrame();
  };
  $('filmEnabled').onchange=()=>{
   state.filmEnabled=$('filmEnabled').checked;
   if(state.filmEnabled&&state.filmStrength===0){
    state.filmStrength=85;setControlByTitle($('filmControls'),'Сила плёнки',85);
   }
   persist();renderCurrentFrame();
  };
  $('vhsPreset').onchange=()=>{
   state.preset=$('vhsPreset').value;
   if(!state.vhsEnabled||state.master===0)enableAfterZero('vhs');
   persist();renderCurrentFrame();
  };
  $('outputSize').onchange=()=>{state.size=$('outputSize').value;persist();syncCorrectionUI();};
  $('fps').onchange=()=>{state.fps=Number($('fps').value);persist();};
  $('keepAudio').onchange=()=>{state.keepAudio=$('keepAudio').checked;persist();};
  $('exportScope').onchange=()=>{state.exportScope=$('exportScope').value;persist();};
  // Camera controls mount their own event handlers with independent corner/size state.
 }
 function selectedFilm(){return profiles.find(p=>p.id===state.filmId)||null;}
 // Common library of 451 Lightroom presets, converted into app-native grading profiles.
 // Same data file is shared with PHOTO VHS; installed PWA caches it for offline use.
 async function loadBundledXMP(){
  try{
   const response=await fetch('../assets/emulsion-451.json');
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=await response.json();
   if(data?.count!==451||!Array.isArray(data.presets)||data.presets.length!==451)
    throw Error('Библиотека XMP неполная');
   if(data.presets.some(p=>!p?.id?.startsWith('xmp:')||!p.fields||!p.name||!p.category))
    throw Error('Неверные данные XMP');
   bundledXMP=data.presets;
  }catch(error){
   console.warn('Bundled films could not be loaded; local imports still work',error);
   bundledXMP=[];
  }
 }
 function rebuildFilmList(){
  profiles=[
   ...Object.keys(builtin).map(name=>({id:'builtin:'+name,name,type:'builtin'})),
   ...[...new Map([...bundledXMP,...sharedXMP,...importedXMP].map(p=>[p.id,p])).values()].map(p=>({...p,type:'xmp'}))
  ];
  profiles.sort((a,b)=>Number(favoriteIds.includes(b.id))-Number(favoriteIds.includes(a.id))||a.name.localeCompare(b.name,'ru'));
  const count=profiles.filter(p=>p.type==='xmp').length;
  $('filmCount').textContent=profiles.length+' плёнок · '+Object.keys(builtin).length+' авторских · '+bundledXMP.length+' XMP в комплекте · '+count+' XMP всего';
  renderFilmSelect();
  filmGallery?.refresh();
 }
 function renderFilmSelect(){
  const search=$('filmSearch').value.trim(),select=$('filmSelect'),matching=profiles.filter(p=>!search||matches(p.name,search)).slice(0,150);
  select.replaceChildren();
  for(const p of matching){const option=document.createElement('option');option.value=p.id;option.textContent=(favoriteIds.includes(p.id)?'★ ':'')+p.name;select.append(option);}
  if(!matching.length){select.add(new Option('Не найдено',''));select.disabled=true;return;}
  select.disabled=false;
  if(matching.some(x=>x.id===state.filmId))select.value=state.filmId;
  else if(search)select.selectedIndex=0;
  else{state.filmId=matching[0].id;select.value=state.filmId;}
 }
 function selectFilmProfile(id){
  if(!id)return;
  const profile=profiles.find(p=>p.id===id);
  if(!profile)return;
  state.filmId=id;state.filmEnabled=true;$('filmEnabled').checked=true;
  if(state.filmStrength===0){
   state.filmStrength=85;
   setControlByTitle($('filmControls'),'Сила плёнки',85);
  }
  // The dropdown remains a fallback if many XMP entries have filled it.
  const dropdown=$('filmSelect');
  if([...dropdown.options].some(o=>o.value===id))dropdown.value=id;
  persist();renderCurrentFrame();
  filmGallery?.refreshSelection();
 }
 function updateFavoriteFilm(id){
  if(favoriteIds.includes(id))favoriteIds=favoriteIds.filter(x=>x!==id);
  else favoriteIds=[...favoriteIds,id];
  try{localStorage.setItem('vhs.video.filmFavorites',JSON.stringify(favoriteIds));}
  catch(e){console.warn('Cannot persist video film favorites:',e);}
 }
 function mountFilmGallery(){
  if(!window.VHSVideoFilmGallery?.mount)throw Error('Галерея плёнок не загрузилась');
  filmGallery=window.VHSVideoFilmGallery.mount({
   getProfiles:()=>profiles,getSelected:()=>state.filmId,
   getVideo:()=>source,
   getRecipe:profile=>builtin[profile.name],
   onSelect:selectFilmProfile,
   getFavorites:()=>favoriteIds,
   onFavorite:updateFavoriteFilm
  });
 }
 function addImported(items){
  const existing=new Map(importedXMP.map(x=>[x.id,x]));
  for(const p of items){if(p?.id&&p?.fields&&p?.name)existing.set(p.id,p);}
  importedXMP=[...existing.values()].slice(0,FILM_LIMIT);
  rebuildFilmList();
 }
 function openVideoDB(){return new Promise(resolve=>{
  try{
   const req=indexedDB.open('vhs-video-lab',1);
   req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('xmp'))req.result.createObjectStore('xmp',{keyPath:'id'});};
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null);
  }catch{resolve(null);}
 });}
 function readAll(db,store){return new Promise(resolve=>{
  if(!db||!db.objectStoreNames.contains(store))return resolve([]);
  try{const tx=db.transaction(store,'readonly');const req=tx.objectStore(store).getAll();
   req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>resolve([]);
  }catch{resolve([]);}
 });}
 function readSharedPhotoProfiles(){return new Promise(resolve=>{
  // Open only existing photo database. Do not create a new empty photo database.
  try{
   const req=indexedDB.open('vhs-studio-mobile',1);
   req.onupgradeneeded=()=>req.transaction.abort();
   req.onsuccess=async()=>{const db=req.result;const records=await readAll(db,'xmp');db.close();resolve(records);};
   req.onerror=()=>resolve([]);
   req.onblocked=()=>resolve([]);
  }catch{resolve([]);}
 });}
 async function saveImported(items){
  if(!importedDB||!items.length)return;
  await new Promise((resolve,reject)=>{
   const tx=importedDB.transaction('xmp','readwrite'),store=tx.objectStore('xmp');
   for(const p of items)store.put(p);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });
 }
 async function importPresets(file){
  if(!file)return;
  if(file.size>40*1024*1024)throw Error('Файл больше 40 МБ — раздели библиотеку на части.');
  let added=[],favorites=[];
  const lower=file.name.toLowerCase();
  if(lower.endsWith('.json')){
   const backup=JSON.parse(await file.text());
   if(backup.kind!=='VHS_STUDIO_MOBILE_BACKUP'||!Array.isArray(backup.xmpProfiles))throw Error('Нужна резервная копия из фото-версии VHS Studio.');
   added=backup.xmpProfiles.filter(p=>p?.fields&&p?.id&&p?.name).slice(0,FILM_LIMIT);
   favorites=Array.isArray(backup.settings?.favoriteFilms)?backup.settings.favoriteFilms:[];
  }else if(lower.endsWith('.xmp')){
   const rec=window.VideoFilmCore.parseXMP(await file.text(),file.name);if(rec)added.push(rec);
  }else if(lower.endsWith('.zip')){
   if(typeof JSZip==='undefined')throw Error('Модуль ZIP ещё не загрузился.');
   const zip=await JSZip.loadAsync(file);
   let scanned=0;
   for(const [name,entry] of Object.entries(zip.files)){
    if(entry.dir||!name.toLowerCase().endsWith('.xmp'))continue;
    if(++scanned>FILM_LIMIT)throw Error('В архиве больше 1200 профилей.');
    const s=await entry.async('string');
    if(s.length>512000)continue;
    const rec=window.VideoFilmCore.parseXMP(s,name.split('/').pop());
    if(rec)added.push(rec);
   }
  }else throw Error('Поддерживаются .xmp, .zip или резервная копия .json.');
  if(!added.length)throw Error('В файле нет распознанных плёночных профилей.');
  await saveImported(added);
  if(favorites.length)favoriteIds=[...new Set([...favoriteIds,...favorites])];
  addImported(added);
  $('filmImportStatus').textContent='Импортировано '+added.length+' профилей; всего доступно '+profiles.length+'.';
  if(!state.filmEnabled){state.filmEnabled=true;$('filmEnabled').checked=true;}
  persist();renderCurrentFrame();
 }
 function drawOsd(ctx,w,h){
  window.VHSVideoCameraOSD.draw(ctx,w,h,state.camera,state.speed,globalVideoTime());
 }
 function drawFrame(canvas,forExport=false){
  drawFrameCore(canvas,forExport);
  if(file&&source.readyState>=2&&flash.active(state.flash)&&!state.masterBypass&&!(canvas===preview&&comparisonHeld)){
   const t=globalVideoTime(),levels=flash.music(state.flash)?(preciseJob?window.VHSPreciseExport.levels(preciseAudio,t):audioEngine.getLevels()):null;
   const amount=flash.envelope(state.flash,t,levels);
   if(amount>.0001){
    let mask=null;
    if(state.flash.shadow&&flashShadow.ready()){
     try{mask=flashShadow.mask(canvas);}catch(e){if(forExport)throw Error('Тень: '+e.message);$('videoFlashStatus').textContent='Тень: '+e.message;}
    }
    flash.apply(canvas,state.flash,amount);
    if(mask)flashShadow.paint(canvas,mask,state.flash,amount);
   }
  }
  if(!(canvas===preview&&workerBusy))applyClipTransition(canvas,source.currentTime||0);
 }
 function drawFrameCore(canvas,forExport=false){
  if(!file||source.readyState<2||!source.videoWidth)return;
  // A zero-effects frame must never pass through the 192–240px VHS signal
  // buffer: that downsample was blurring the original even after "Reset all".
  const atTime=source.currentTime||0;
  // Tape aging runs once in its dedicated damage pass below. Turning it on
  // must not multiply VHS, film-damage and grain passes on every iPhone frame.
  const frameState=window.VHSVideoKeyframes.effective(state,clipIndex,atTime);
  const holdVideo=holdStrengthsAt(atTime,clipIndex).video;
  const comparing=comparisonHeld&&canvas===preview;
  const correct=!comparing&&correctedActive();
  const flashOn=!comparing&&!state.masterBypass&&flash.active(state.flash);
  const liveValues=state.masterBypass||comparing?{}:window.VHSVideoSpecialModes.liveAt(atTime,clipIndex,state.timelineEvents,liveActive);
  const liveOn=Object.keys(liveValues).length>0;
  const coreState={...frameState,flash:null,timelineEvents:[],liveLayerActive:liveOn};
  const clean=comparing||!window.VHSVideoCleanPath.hasVisualEffects(coreState,holdVideo);
  const touch=frameState.creative?.touch;
  const hasLocalEdits=!!(touch&&((touch.enabled&&touch.strokes?.length)||
   (touch.facesEnabled&&(touch.manualFaces?.length||touch.faceAutodetect))));
  // Face/brush effects must not route the *entire* picture through a 240px
  // VHS buffer when no global visual filter is enabled.
  const withoutLocal={...coreState,creative:{...frameState.creative,
   touch:{...touch,enabled:false,facesEnabled:false}}};
  const localOnly=hasLocalEdits&&!window.VHSVideoCleanPath.hasVisualEffects(withoutLocal,holdVideo);
  if(canvas===preview){
   // Full original quality is provided by the native video element, not a
   // continuously redrawn 1080p canvas (too costly for mobile Safari).
   // Keep native playback visible until a processed frame is ready.
   if(clean&&!correct&&!flashOn&&(!activeClipTransition(atTime)||comparisonHeld))$('videoStage').querySelector('.stageCanvas').classList.add('native-clean');
   const [width,height]=videoDimensions(PREVIEW_LONG_SIDE,comparing);
   if(canvas.width!==width)canvas.width=width;
   if(canvas.height!==height)canvas.height=height;
  }
  if(clean&&!correct&&!flashOn&&canvas===preview&&(!activeClipTransition(atTime)||comparisonHeld)){return;}
  const media=correct?correctionRenderer.render(source,canvas.width,canvas.height,state.correction):source;
  if(clean||localOnly){
   if(canvas===preview)$('videoStage').querySelector('.stageCanvas').classList.remove('native-clean');
   window.VHSVideoCleanPath.drawClean(media,canvas);
   if(localOnly&&!comparisonHeld)creativeUI?.drawTouch(canvas.getContext('2d'),atTime,clipIndex);
   return;
  }
  const osdActive=Object.keys(frameState.camera||{}).some(k=>frameState.camera[k]===true&&['rec','play','battery','date','counter','zoom','modeInfo','focus','frame'].includes(k));
  const withoutFilmAndOsd={...coreState,filmEnabled:false,filmDamage:{enabled:false},camera:{}};
  const onlyFilmOrOsd=!window.VHSVideoCleanPath.hasVisualEffects(withoutFilmAndOsd,holdVideo);
  if(onlyFilmOrOsd){
   const damage=!state.masterBypass&&frameState.filmDamage.enabled;
   const damageConfig={...frameState.filmDamage,time:globalVideoTime(),seed:clipSeed()};
   // With sparse dust/scratches use the optimized worker for preview, so
   // the UI thread does not process a full-HD pixel buffer every frame.
   const sparse=damage&&(Number(damageConfig.dust)>0||Number(damageConfig.scratches)>0);
   if(sparse&&canvas===preview&&!forExport&&!recording&&!osdActive&&!flashOn){
    const ctx=canvas.getContext('2d');window.VHSVideoCleanPath.drawClean(media,canvas);
    const img=ctx.getImageData(0,0,canvas.width,canvas.height);
    if(queuePreviewWorker(img,canvas.width,canvas.height,frameState,holdVideo,atTime,liveValues))return;
   }
   const f=frameState.filmEnabled&&frameState.filmStrength>0?selectedFilm():null;
   const profile=f?.type==='builtin'?{...f,recipe:builtin[f.name]}:f;
   if(!f){window.VHSVideoCleanPath.drawClean(media,canvas);}
   else if(!filmGPU?.render(media,canvas,profile,frameState.filmStrength/100)){
    window.VHSVideoCleanPath.drawClean(media,canvas);
    const out=canvas.getContext('2d'),img=out.getImageData(0,0,canvas.width,canvas.height);
    if(canvas===preview&&!forExport&&!recording&&!osdActive&&!damage&&queuePreviewWorker(img,canvas.width,canvas.height,frameState,holdVideo,atTime))return;
    if(f.type==='builtin')window.VideoFilmCore.filmBuiltin(img.data,builtin[f.name],frameState.filmStrength/100);
    else if(f.fields)window.VideoFilmCore.filmXMP(img.data,f,frameState.filmStrength/100);
    out.putImageData(img,0,0);
   }
   if(damage&&!damageGPU.render(canvas,damageConfig)){
    const out=canvas.getContext('2d'),img=out.getImageData(0,0,canvas.width,canvas.height);
    window.VHSVideoFilmDamage.apply(img.data,canvas.width,canvas.height,damageConfig);out.putImageData(img,0,0);
   }
   if(osdActive&&!state.masterBypass)drawOsd(canvas.getContext('2d'),canvas.width,canvas.height);
   if(canvas===preview)$('videoStage').querySelector('.stageCanvas').classList.remove('native-clean');
   return;
  }
  // Automatic mode preserves the canvas resolution. Only a deliberately
  // selected VHS signal width simulates a low-bandwidth tape.
  const vhsActive=!state.masterBypass&&frameState.fxMode==='classic'&&frameState.vhsEnabled&&frameState.master>0;
  const limit=vhsActive&&state.signalWidth!=='auto'?Number(state.signalWidth):Math.max(canvas.width,canvas.height);
  const ratio=CFinite(Math.min(1,limit/Math.max(canvas.width,canvas.height)),.1,1);
  const iw=Math.max(2,Math.round(canvas.width*ratio/2)*2),ih=Math.max(2,Math.round(canvas.height*ratio/2)*2);
  if(signalCanvas.width!==iw)signalCanvas.width=iw;
  if(signalCanvas.height!==ih)signalCanvas.height=ih;
  const ctx=signalContext;
  // Letterbox video; source aspect ratio is never stretched.
  const mw=media.videoWidth||media.width,mh=media.videoHeight||media.height;
  const scale=Math.min(iw/mw,ih/mh);
  const tw=Math.max(1,mw*scale),th=Math.max(1,mh*scale);
  ctx.fillStyle='#050707';ctx.fillRect(0,0,iw,ih);
  ctx.drawImage(media,(iw-tw)/2,(ih-th)/2,tw,th);
  const time=source.currentTime||0;
  let image=ctx.getImageData(0,0,iw,ih);
  if(canvas===preview&&!forExport&&!recording&&!hasLocalEdits&&!osdActive&&queuePreviewWorker(image,iw,ih,frameState,holdVideo,time,liveValues))return;
  if(frameState.creative?.look?.enabled&&frameState.creative.look.target&&frameState.creative.look.strength>0)
   window.VHSVideoCreative.transfer(image.data,iw,ih,frameState.creative.look.target,frameState.creative.look.strength);
  if(!state.masterBypass&&frameState.filmEnabled){
   const f=selectedFilm(),strength=frameState.filmStrength/100;
   if(f?.type==='builtin')window.VideoFilmCore.filmBuiltin(image.data,builtin[f.name],strength);
   else if(f?.fields)window.VideoFilmCore.filmXMP(image.data,f,strength);
  }
  if(!state.masterBypass&&frameState.filmDamage.enabled)window.VHSVideoFilmDamage.apply(image.data,iw,ih,{...frameState.filmDamage,time:globalVideoTime(),seed:clipSeed()});
  // Flush only for drawing operations that genuinely require the canvas.
  if(hasLocalEdits||osdActive){ctx.putImageData(image,0,0);if(hasLocalEdits)creativeUI?.drawTouch(ctx,atTime,clipIndex);if(osdActive&&!state.masterBypass)drawOsd(ctx,iw,ih);image=ctx.getImageData(0,0,iw,ih);}
  const frameIndex=Math.floor(time*(Number(state.fps)||15));
  // A mechanical tape splice is strongest at real clip joins.
  const splicePulse=Math.max(
   clipIndex>0?clamp(1-time/.33,0,1):0,
   clipHasNext()&&Number.isFinite(source.duration)?clamp(1-(source.duration-time)/.30,0,1):0
  );
  const seed=(clipSeed()^Math.imul(frameIndex+1,0x9e3779b9))>>>0;
  if(!state.masterBypass&&frameState.fxMode==='classic'&&frameState.vhsEnabled&&frameState.master>0){
   const signal=image;
   const tape=window.VHSVideoGlitchFX.TAPES.find(t=>t.id===state.tape)||window.VHSVideoGlitchFX.TAPES[1];
   const preset=state.preset==='damaged'?1.25:state.preset==='camcorder'?.75:1;
   window.VHSPhotoEngine.apply(signal.data,iw,ih,{
    master:clamp(frameState.master/100*preset*tape.level,0,1.4),seed,
    signal:{...frameState.signal,noise:Math.min(100,frameState.signal.noise*tape.noise),tracking:Math.min(100,frameState.signal.tracking*tape.head),tapeSpeed:state.speed}
   });
  }
  const runningGlitch=frameState.glitchEnabled&&frameState.glitchStrength>0&&
   window.VHSVideoGlitchFX.hasActiveSettings(frameState.glitches,frameState.eventDensity);
  if(!state.masterBypass&&(frameState.fxMode!=='classic'||runningGlitch||
     (frameState.mode!=='vhs'&&frameState.modeStrength>0))){
   const signal=image;
   const engine=forExport||recording?exportProcessor:previewProcessor;
   engine.apply(signal.data,iw,ih,{
    time,seed:clipSeed(),mode:state.fxMode==='classic'?state.mode:'vhs',
    modeStrength:state.modeStrength,splicePulse:state.fxMode==='classic'?splicePulse:0,
    tape:state.tape,density:frameState.eventDensity,
    manualEffects:state.fxMode==='classic'?null:specialEffectsAt(time),
    strength:frameState.fxMode==='classic'?(runningGlitch?frameState.glitchStrength/100:0):1,
    effects:frameState.fxMode==='classic'&&runningGlitch?frameState.glitches:{}
   });
  }
  // Independent live layer: manual events are applied over the base VHS,
  // film, music or timeline render without changing its settings or mode.
  if(liveOn&&!state.masterBypass){
   const engine=forExport||recording?liveExportProcessor:livePreviewProcessor;
   engine.apply(image.data,iw,ih,{time,seed:clipSeed()^0x4c495645,mode:'vhs',tape:state.tape,strength:1,density:0,manualEffects:liveValues,effects:{}});
  }else if(!state.masterBypass){(forExport||recording?liveExportProcessor:livePreviewProcessor).reset();}
  const intensity=holdStrengthsAt(time,clipIndex).video;
  if(!state.masterBypass&&intensity>0){
   const signal=image;
   const engine=forExport||recording?holdExportProcessor:holdPreviewProcessor;
   engine.apply(signal.data,iw,ih,{
    time,seed:clipSeed(),mode:'vhs',tape:state.tape,strength:1,density:0,
    manualEffects:{tapeChew:intensity,vhold:intensity*.77,dropouts:intensity*.85,
     colorBurst:intensity*.77,rf:intensity*.8,headClog:intensity*.45}
   });
  }
  // Independent aging overlay: visible in every mode and in saved video.
  const age=window.VHSVideoCreative.agingAt(frameState.creative?.aging,time,source.duration||0);
  if(!state.masterBypass&&age>.002){
   const agedImage=image;
   window.VHSVideoCreative.damageTape(agedImage.data,iw,ih,age,time,clipSeed());
  }
  const output=canvas.getContext('2d');
  if(iw===canvas.width&&ih===canvas.height)output.putImageData(image,0,0);
  else{ctx.putImageData(image,0,0);output.imageSmoothingEnabled=true;output.drawImage(signalCanvas,0,0,canvas.width,canvas.height);}
  if(canvas===preview)$('videoStage').querySelector('.stageCanvas').classList.remove('native-clean');
 }
 function renderCurrentFrame(){
  if(!file||source.readyState<2||recording)return;
  invalidateWorker();if(framePending)return;
  // Coalesce slider input and UI changes; never draw multiple frames in one paint.
  framePending=true;requestAnimationFrame(()=>{
   framePending=false;if(!file||source.readyState<2||recording||renderBusy)return;
   renderBusy=true;
   try{drawFrame(preview);lastRenderedMediaTime=source.currentTime;if(!workerBusy)videoUI?.render();}catch(e){textStatus('Ошибка обработки: '+e.message);console.error(e);}
   finally{renderBusy=false;}
  });
 }
 function tick(now){
  // Always schedule the next paint first. A broken speed plug-in must never
  // kill video painting while the native audio clock continues running.
  loopId=requestAnimationFrame(tick);
  if(preciseJob)return; // offline frames are driven only by their explicit timestamps
  try{creativeUI?.updateSpeed(now);}
  catch(err){
   console.error('Speed synchronization failed',err);
   creativeUI?.stopReverse();
   try{source.playbackRate=1;}catch{}
  }
  if(!file||(source.paused&&!creativeUI?.isReverse())||source.ended||advancingClip)return;
  if(recording&&recording.state==='inactive')return; // do not render while starting the encoder
  if(clipIsTrimmed()&&!creativeUI?.isReverse()&&source.currentTime>=clipBounds().end-.015){void handleClipEnd();return;}
  if(!recording&&now-lastAudioSync>=100){lastAudioSync=now;try{syncAudio(true);}catch(err){console.warn('Audio sync',err);}}
  if(!recording&&(framePending||renderBusy||workerBusy))return;
  const nativeClean=$('videoStage').querySelector('.stageCanvas').classList.contains('native-clean');
  const fps=recording?Number(state.fps):30;
  if(now-lastDraw<1000/fps-2)return;
  const mediaTime=source.currentTime||0;
  if(!recording&&mediaTime===lastRenderedMediaTime)return;
  lastDraw=now;lastRenderedMediaTime=mediaTime;
  try{
   if(now-lastAudioSync>=(recording?50:100)){lastAudioSync=now;syncAudio(true);}
   if(recording){
    // Prioritize capture. The actual recordCanvas is visible; the full-size
    // preview/dock copy and DOM updates are not part of the encoded video.
    if(lastExportFrameAt&&now-lastExportFrameAt>Math.max(120,2500/fps))exportSlowFrames++;
    lastExportFrameAt=now;
    drawFrame(recordCanvas,true);
    const max=state.exportScope==='full'?(clipTotalTime()||source.duration||30):Math.min(30,clipTotalTime()||source.duration||30);
    const elapsed=globalVideoTime();
    if(now-lastExportUi>=125){
     lastExportUi=now;
     if(!$('monitorDock').hidden||$('videoViewer').open){
      stage.drawImage(recordCanvas,0,0,preview.width,preview.height);
      if(!workerBusy)videoUI?.render();
     }
     $('progress').value=clamp(elapsed/max*100,0,100);
     exportStatus('Запись: '+timeString(elapsed)+' / '+timeString(max)+' · клип '+(clipIndex+1)+'/'+clips.length);
     creativeUI?.syncButtons();
    }
    if(elapsed>=max-.04||(!clipHasNext()&&source.ended))stopExport();
   }else{
    drawFrame(preview);
    if(now-lastAudioSync<20)creativeUI?.syncButtons();
    if(!workerBusy)videoUI?.render();
   }

  }catch(e){
   console.error(e);if(recording){exportStatus('Ошибка обработки видео: '+e.message);stopExport();}
   else textStatus('Не удалось обработать кадр: '+e.message);
  }
 }
 async function handleClipEnd(){
  if(advancingClip||!file)return;advancingClip=true;
  try{
   if(recording&&state.exportScope!=='full'&&globalVideoTime()>=Math.min(30,clipTotalTime())-.05){stopExport();return;}
   if(clipHasNext()){await selectClip(clipIndex+1,true,true);return;}
   if(recording){stopExport();return;}
   if(clips.length>1){await selectClip(0,true);return;}
   source.currentTime=clipBounds().start;resetFrameHistory();await source.play();
  }catch(e){textStatus('Не удалось продолжить монтаж: '+e.message);if(recording)stopExport();}
  finally{advancingClip=false;}
 }
 function updateTime(){
  const b=clipBounds();
  $('timeCurrent').textContent=timeString(clamp(source.currentTime-b.start,0,b.length));
  $('timeTotal').textContent=timeString(b.length);
  $('timelineNow').textContent=timeString(source.currentTime);
  updateKeyframePlayhead();syncFrameTools();
  if(!Number.isFinite(source.duration)||!source.duration)return;
  if(!$('seek').matches(':active'))$('seek').value=Math.round(clamp((source.currentTime-b.start)/Math.max(.001,b.length),0,1)*1000);
 }
 function clipTotalTime(){return clips.reduce((sum,c,i)=>sum+clipBounds(i).length,0);}
 function globalVideoTime(){const b=clipBounds();return clips.slice(0,clipIndex).reduce((sum,c,i)=>sum+clipBounds(i).length,0)+clamp((source.currentTime||0)-b.start,0,b.length);}
 function clipHasNext(){return clipIndex<clips.length-1;}
 function updateClipNav(){
  $('clipLabel').textContent=clips.length>1?(clipIndex+1)+' / '+clips.length+' · '+(file?.name||''):'Один видеоклип';
  $('prevClip').disabled=recording||clipIndex<=0;
  $('nextClip').disabled=recording||!clipHasNext();
  refreshClipTransitions();
 }
 async function waitVideoReady(options={}){
  const timeoutMs=Number(options.timeoutMs)||12000;
  const subject=options.subject||'видео';
  // Safari on iPhone may emit only loadedmetadata for a local blob URL until
  // the user starts playback. Accept valid metadata, unlock Play, and decode
  // the first actual frame when the user presses ▶.
  const ready=()=>source.readyState>=1&&source.videoWidth>0&&source.videoHeight>0;
  if(ready())return{hasFrame:source.readyState>=2};
  return await new Promise((resolve,reject)=>{
   let settled=false;
   const remove=()=>{clearTimeout(timer);
    for(const name of ['loadedmetadata','loadeddata','canplay','error','abort'])
     source.removeEventListener(name,events[name]);
   };
   function done(err){
    if(settled)return;settled=true;remove();
    if(err)reject(err);else resolve({hasFrame:source.readyState>=2});
   }
   const mediaMessage=()=>{
    const code=Number(source.error?.code)||0;
    return code===4?'Safari не поддерживает формат или кодек этого видео.':
     code===3?'Safari не смог декодировать видео (кодек, повреждение или память).':
     code===2?'Не удалось прочитать видео. Проверь файл.':
     'Safari не смог открыть файл видео.';
   };
   const events={
    loadedmetadata:()=>{if(ready())done();},
    loadeddata:()=>{if(ready())done();},
    canplay:()=>{if(ready())done();},
    error:()=>done(Error(mediaMessage())),
    abort:()=>done(Error('Чтение видео было прервано.'))
   };
   for(const [name,callback] of Object.entries(events))source.addEventListener(name,callback);
   const timer=setTimeout(()=>done(Error('Safari не получил данные файла «'+subject+
    '» за '+Math.round(timeoutMs/1000)+
    ' сек. Возможно, ролик из iCloud не был полностью передан или содержит неподдерживаемый кодек.')),timeoutMs);
   if(ready())done();
  });
 }
 function importStatus(message,showHelp=false){
  const node=$('videoImportStatus');
  if(node)node.textContent=message;
  if($('videoImportHelp'))$('videoImportHelp').hidden=!showHelp;
 }
 function resetVideoPickerState(){
  videoPickerPending=false;
 }
 function pickerWithoutFile(){
  resetVideoPickerState();
  importStatus('Safari не передал видео из выбора. Если ты выбирал ролик (а не отменил выбор), попробуй «Через Файлы» ниже.',true);
 }
 async function selectClip(index,autoplay=false,join=false){
  if(index<0||index>=clips.length)return;
  const clip=clips[index];
  const same=clipIndex===index&&source.src===clip.url&&source.readyState>=2;
  if(!same){
   if(join)captureClipTransition(index);else clearClipTransition();
   source.pause();audioEngine.suspendNoise();
   clipIndex=index;file=clip.file;sourceUrl=clip.url;
   source.loop=previewLoop();
   resetFrameHistory();
   source.src=sourceUrl;source.load();
   $('videoName').textContent=file.name;
   $('videoMeta').textContent=(file.size/1048576).toFixed(1)+' МБ';
   updateClipNav();videoUI?.sync();selectedTimelineId='';renderTimeline();
   await waitVideoReady();
   await seekToStart();syncCorrectionUI();
  }
  if(autoplay){
   try{await source.play();$('play').textContent='Ⅱ Пауза';}
   catch(e){textStatus('Не удалось автоматически продолжить следующий клип: '+e.message);if(recording)stopExport();}
  }else renderCurrentFrame();
 }
 async function probeClipDuration(clip){
  return new Promise(resolve=>{
   const video=document.createElement('video');let timer,doneAlready=false;
   function done(value){
    if(doneAlready)return;doneAlready=true;
    clearTimeout(timer);video.removeAttribute('src');video.load();resolve(value);
   }
   video.preload='metadata';video.playsInline=true;
   video.onloadedmetadata=()=>done(Number.isFinite(video.duration)?video.duration:0);
   video.onerror=()=>done(0);
   timer=setTimeout(()=>done(0),6500);
   video.src=clip.url;video.load();
  });
 }
 async function loadVideo(input,origin='gallery'){
  const list=Array.from(input||[]).slice(0,10);
  resetVideoPickerState();
  if(!list.length){pickerWithoutFile();return;}
  if(recording)throw Error('Нельзя сменить ролик во время экспорта.');
  if(videoImportBusy)throw Error('Другое видео ещё подготавливается. Дождись завершения.');
  const first=list[0];
  if(!first||!Number.isFinite(first.size)||first.size===0)
   throw Error('Файл пустой или ещё не загрузился с iCloud. Сохрани его в «Файлы» и повтори выбор.');
  if(list.some(f=>!f||f.size===0))
   throw Error('В подборке есть пустой файл. Попробуй выбрать ролики по одному.');
  if(list.some(f=>f.type&&f.type.startsWith('image/')))
   throw Error('В списке обнаружена фотография, а не видео.');
  if(typeof URL.createObjectURL!=='function')throw Error('Браузер не умеет открывать локальные файлы.');
  const bytes=list.reduce((n,f)=>n+f.size,0);
  const summary=(bytes/1048576).toFixed(1)+' МБ';
  const request=++videoImportSerial;
  const previous={clips,file,clipIndex,sourceUrl,position:Number(source.currentTime)||0,playing:!source.paused};
  const candidate=[];
  try{
   for(const f of list)candidate.push({file:f,url:URL.createObjectURL(f),duration:0});
  }catch(e){
   candidate.forEach(clip=>URL.revokeObjectURL(clip.url));
   throw Error('Не удалось получить доступ к видео из галереи: '+e.message);
  }
  videoImportBusy=true;videoImportCommitted=false;
  importStatus('Файл передан из '+(origin==='files'?'«Файлов»':'галереи')+
   ': '+first.name+' · '+summary+'. Проверяю декодирование первого кадра…',false);
  textStatus('Открываю видео '+first.name+'…');
  try{
   source.pause();audioEngine.suspendNoise();
   source.preload='auto';
   source.src=candidate[0].url;
   source.load();
   const videoReady=await waitVideoReady({timeoutMs:18000,subject:first.name});
   if(request!==videoImportSerial)throw Error('Импорт был прерван новым выбором.');
   // Commit only after real first-frame decode. Keep previous Object URLs
   // until then: a failed Photos import must not destroy the old edit.
   clearClipTransition();clips=candidate;clipIndex=0;file=first;sourceUrl=candidate[0].url;videoImportCommitted=true;
   resetFrameHistory();seedHistory=[];$('undoGlitch').disabled=true;
   state.holdEvents=[];state.timelineEvents=window.VHSVideoSpecialModes.baseEvents(state.timelineEvents);liveActive=null;state.keyframes=[];state.keyframesEnabled=true;
   state.creative.touch.strokes=[];state.creative.touch.manualFaces=[];
   state.creative.speed.points=[];state.creative.live.events=[];
   creativeUI?.resetTracking();
   comparisonHeld=false;
   if(framePngUrl){URL.revokeObjectURL(framePngUrl);framePngUrl='';}
   $('framePngDownload').hidden=true;
   persist();
   source.loop=previewLoop();
   $('videoName').textContent=file.name;
   $('videoMeta').textContent=summary;
   $('empty').hidden=true;
   $('exportResult').hidden=true;
   selectedTimelineId='';$('addTimelineEvent').textContent='＋ Добавить повреждение';
   updateClipNav();videoUI?.sync();renderTimeline();onLoaded(true);
   // Revoke old resources after successful commit; never touch candidate URLs.
   previous.clips.forEach(entry=>URL.revokeObjectURL(entry.url));
   importStatus('Видео принято: '+first.name+' · '+summary+'. '+
    (!videoReady.hasFrame?'Нажми ▶: Safari подготовит первый кадр при воспроизведении.':
    list.length>1?'Проверяю остальные клипы…':'Готово к просмотру.'),false);
   if(list.length>1){
    for(let j=1;j<clips.length;j++){
     clips[j].duration=await probeClipDuration(clips[j]);
     importStatus('Видео загружено. Дополнительных клипов проверено: '+j+' / '+(clips.length-1)+'.',false);
    }
    updateClipNav();
    if(clips.some(clip=>!Number.isFinite(clip.duration)||clip.duration<=0))
     importStatus('Основной клип загружен, но один из остальных имеет неизвестную длительность. Он может быть несовместим с Safari.',true);
   }
  }catch(e){
   candidate.forEach(entry=>{try{URL.revokeObjectURL(entry.url);}catch{}});
   if(previous.sourceUrl){
    // Recover the previously working video. No extra hidden video players.
    clips=previous.clips;file=previous.file;clipIndex=previous.clipIndex;sourceUrl=previous.sourceUrl;
    source.src=previous.sourceUrl;source.preload='metadata';
    source.load();
    const restore=()=>{try{source.currentTime=previous.position;}catch{}};
    if(source.readyState>=1)restore();
    else source.addEventListener('loadedmetadata',restore,{once:true});
   }else{
    clips=[];file=null;sourceUrl='';clipIndex=0;
    source.removeAttribute('src');source.load();
    $('videoName').textContent='Видеофайл не выбран';$('videoMeta').textContent='—';
    $('empty').hidden=false;
    for(const id of ['play','export','seek','regenerate','openViewer'])$(id).disabled=true;
   }
   importStatus('Видео не открылось: '+e.message+' Попробуй выбрать тот же ролик через «Файлы».',true);
   textStatus('Импорт не выполнен. '+e.message);
   updateClipNav();videoUI?.sync();
  }finally{
   source.preload='metadata';
   videoImportBusy=false;videoImportCommitted=false;
  }
 }
 function onLoaded(force=false){
  if(preciseJob)return;
  if((videoImportBusy&&!videoImportCommitted&&force!==true)||!source.videoWidth||!source.videoHeight)return;
  const [w,h]=videoDimensions(PREVIEW_LONG_SIDE);
  source.loop=previewLoop();
  preview.width=w;preview.height=h;
  if(clips[clipIndex])clips[clipIndex].duration=Number.isFinite(source.duration)?source.duration:0;
  $('videoMeta').textContent=source.videoWidth+' × '+source.videoHeight+' · '+timeString(source.duration);
  updateClipNav();
  selectedTimelineId='';$('addTimelineEvent').textContent='＋ Добавить повреждение';renderTimeline();
  const frameReady=source.readyState>=2;
  $('empty').hidden=frameReady;
  if(!frameReady){
   $('empty').querySelector('strong').textContent='ВИДЕО ПОЛУЧЕНО';
   $('empty').querySelector('span').textContent='Нажми ▶ для загрузки первого кадра';
  }
  $('play').disabled=!!recording;$('export').disabled=!!recording||!file;
  $('regenerate').disabled=!!recording;$('seek').disabled=!!recording;
  $('timeTotal').textContent=timeString(clipBounds().length);
  syncCorrectionUI();videoUI?.sync();syncHoldControls();syncFrameTools();syncCompareButtons();renderKeyframes();creativeUI?.refresh();
  textStatus(!frameReady?'Файл распознан. Нажми ▶ для первого кадра (особенность Safari на iPhone).':
   clips.length>1?'Монтаж: '+clips.length+' клипов. VHS + FILM применяются ко всей серии.':'Видео готово. Нажми ▶ или перемести ползунок. Оригинал не изменяется.');
  if(frameReady&&!videoImportBusy&&file)
   importStatus('Видео готово: '+file.name+' · первый кадр доступен. Можно смотреть и обрабатывать.',false);
  renderCurrentFrame();
  if(document.getElementById('panel-film')?.classList.contains('active'))
   filmGallery?.refresh();
 }
 async function togglePlay(){
  if(!file||recording)return;
  try{
   if(creativeUI?.isReverse()){creativeUI.stopReverse();$('play').textContent='▶ Просмотр';return;}
   if(state.creative.speed.enabled&&creativeUI?.speedRate(source.currentTime||0)<0){
    if(source.currentTime<=.03)source.currentTime=Math.max(0,(source.duration||0)-.04);
    if(creativeUI.startReverse()){$('play').textContent='Ⅱ Пауза';return;}
   }
   if(source.paused){
    const b=clipBounds();if(source.currentTime<b.start||source.currentTime>=b.end-.02)source.currentTime=b.start;
    // source.play() must run during the original tap gesture. Awaiting an
    // AudioContext first can prevent video from starting on iPhone Safari.
    const playback=source.play();
    unlockAudio().catch(err=>{textStatus('Звук недоступен: '+err.message);audioErrorShown=true;updateAudioAccess();});
    await playback;
    $('play').textContent='Ⅱ Пауза';
   }else{source.pause();$('play').textContent='▶ Просмотр';}
  }catch(e){textStatus('Не удалось воспроизвести: '+e.message);}
 }
 function redrawAfterSeek(){if(preciseJob)return;updateTime();resetFrameHistory();syncAudio(!source.paused);renderCurrentFrame();}
 function chooseMime(){
  if(typeof MediaRecorder==='undefined')return null;
  const supported=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp8,opus','video/webm'];
  return supported.find(t=>MediaRecorder.isTypeSupported(t))||null;
 }
 async function ensureAudioGraph(){
  await audioEngine.start();syncAudio(true);
  return {stream:{getAudioTracks:()=>audioEngine.getTracks()}};
 }
 function finishExport(chunks,mime,slowFrames=0,preciseInfo=''){
  exportOriginalFile=false;
  const blob=new Blob(chunks,{type:mime});
  if(!blob.size){
   $('export').textContent='↓ 1. СОЗДАТЬ ВИДЕО С ЭФФЕКТАМИ';
   exportStatus('Ошибка: Safari вернул пустой видеофайл. Это сбой кодировщика, а не причина уменьшать качество. Исходное видео сохранено без изменений.');
   return;
  }
  exportBlob=blob;exportMime=mime;
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  downloadUrl=URL.createObjectURL(blob);
  const ext=mime.includes('mp4')?'mp4':'webm';
  const link=$('download');link.href=downloadUrl;
  link.download=(clips[0]?.file?.name||'clip').replace(/\.[^.]+$/,'').slice(0,80)+'_VHS_VIDEO.'+ext;
  readyExportUi();
  exportStatus('Файл создан: '+(blob.size/1048576).toFixed(1)+' МБ · '+ext.toUpperCase()+
   '. Попытка скачивания запущена. Если Safari не открыл загрузку, нажми «Сохранить в Фото / Файлы».'+
   (preciseInfo?' · '+preciseInfo:'')+(slowFrames?' Внимание: при обработке были задержки кадров; плавность результата может отличаться от оригинала.':''));
  // The browser may download directly without requiring a second tap.
  // iPhone Safari may block asynchronous downloads; the visible Share/File
  // controls remain the reliable user-gesture fallback.
  try{$('download').click();}catch(e){console.warn('Auto download unavailable:',e);}
  $('exportResult').scrollIntoView?.({block:'nearest',behavior:'smooth'});
 }
 function stopExport(){
  if(preciseJob){preciseJob.cancelled=true;exportStatus('Останавливаю покадровый экспорт…');return;}
  if(!recording||recording.state==='inactive')return;
  exportStopRequested=true;
  source.pause();
  try{recording.stop();}catch(e){console.error(e);}
 }
 async function seekToStart(){
  const target=clipBounds().start;
  if(Math.abs(source.currentTime-target)<.02)return;
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{cleanup();resolve();},3500);
   function cleanup(){clearTimeout(timer);source.removeEventListener('seeked',done);source.removeEventListener('error',fail);}
   function done(){cleanup();resolve();}
   function fail(){cleanup();reject(Error('Не удалось перейти к началу видео.'));}
   source.addEventListener('seeked',done,{once:true});source.addEventListener('error',fail,{once:true});
   try{source.currentTime=target;}catch(e){cleanup();reject(e);}
  });
 }
 let beatAudioCache={file:null,buffer:null};
 async function getVideoBeatAudio(){
  const selected=file;
  if(!selected)throw Error('Сначала выбери видео.');
  if(beatAudioCache.file===selected&&beatAudioCache.buffer)return beatAudioCache.buffer;
  await audioEngine.start();
  let bytes;
  if(/\.(mp4|mov|m4v)$/i.test(selected.name||'')){
   bytes=await window.VHSVideoAudioExtract.extract(selected);
  }else{
   if(selected.size>100*1024*1024)throw Error('Анализ этого формата ограничен 100 МБ; для больших роликов нужен MP4/MOV с AAC.');
   bytes=await selected.arrayBuffer();
  }
  let buffer;
  try{buffer=await audioEngine.ctx.decodeAudioData(bytes.slice(0));}
  catch(e){throw Error('Не удалось декодировать звук видео. Поддерживается MP4/MOV с AAC; для других кодеков добавь отдельную дорожку.');}
  if(buffer.length*buffer.numberOfChannels*4>250*1024*1024)throw Error('Звуковая дорожка слишком длинная для памяти устройства.');
  if(file!==selected)throw Error('За время анализа видео сменилось — запусти снова.');
  beatAudioCache={file:selected,buffer};return buffer;
 }
 // Seek a paused source to the requested media time. Never advance on a timeout.
 async function seekPrecise(time,check){
  check();
  const target=clamp(time,0,Math.max(0,source.duration-.0001));
  if(!source.seeking&&source.readyState>=2&&Math.abs(source.currentTime-target)<.00015)return;
  await new Promise((resolve,reject)=>{
   let timer,poll,settled=false;
   function done(err){if(settled)return;settled=true;clearTimeout(timer);clearInterval(poll);for(const ev of ['seeked','loadeddata','canplay'])source.removeEventListener(ev,ready);source.removeEventListener('error',fail);err?reject(err):resolve();}
   function fail(){done(Error('Не удалось декодировать исходный кадр.'));}
   function ready(){try{check();if(!source.seeking&&source.readyState>=2&&Math.abs(source.currentTime-target)<.009)done();}catch(e){done(e);}}
   for(const ev of ['seeked','loadeddata','canplay'])source.addEventListener(ev,ready);
   source.addEventListener('error',fail);
   timer=setTimeout(()=>done(Error('Safari не декодировал кадр на '+target.toFixed(3)+' сек. Файл не создан.')),12000);
   poll=setInterval(ready,25);
   try{source.currentTime=target;}catch(e){done(e);}
   ready();
  });
 }
 async function beginPreciseExport(){
  const engine=window.VHSPreciseExport;
  if(!engine){exportStatus('Покадровый модуль не загрузился. Обнови приложение.');return;}
  const speed=state.creative.speed;
  if(speed.enabled&&(speed.reverse||Number(speed.rate)!==1||(speed.curveEnabled&&speed.points?.length))){
   exportStatus('Покадровый режим сейчас поддерживает обычную скорость 1×. Для изменённой скорости доступен отдельный режим совместимости.');return;
  }
  const fps=Number(state.fps)||30,limit=Number(state.size);
  const items=[];let total=0;
  for(let i=0;i<clips.length;i++){const b=clipBounds(i);if(!(b.length>0)){exportStatus('Неизвестна длительность клипа '+(i+1));return;}items.push({index:i,file:clips[i].file,start:b.start,end:b.end,at:total,length:b.length});total+=b.length;}
  const duration=state.exportScope==='full'?total:Math.min(30,total);
  const count=Math.max(1,Math.round(duration*fps));
  if(!Number.isFinite(duration)||duration<=0||duration>300){exportStatus('Покадровый режим пока рассчитан на ролики до 5 минут для защиты памяти iPhone.');return;}
  if(state.keepAudio&&(typeof AudioEncoder!=='function'||typeof AudioData!=='function')){
   exportStatus('Для покадрового MP4 со звуком требуется Safari 26 или новее. Старый экспорт доступен в режиме совместимости.');return;
  }
  const previous={index:clipIndex,time:source.currentTime||0};
  const job={cancelled:false};preciseJob=job;
  recording={state:'recording',stop(){job.cancelled=true;}};
  let savedResult=false,successParts=null;
  const check=()=>{if(job.cancelled)throw Error('Экспорт отменён.');};
  const status=(s,p)=>{exportStatus(s);$('progress').value=p;};
  $('exportResult').hidden=true;$('export').disabled=true;$('cancel').hidden=false;$('progress').hidden=false;$('progress').value=0;
  $('play').disabled=true;$('seek').disabled=true;$('regenerate').disabled=true;$('undoGlitch').disabled=true;
  $('exportMethod').disabled=true;$('outputSize').disabled=true;$('fps').disabled=true;$('exportScope').disabled=true;$('keepAudio').disabled=true;
  updateClipNav();videoUI?.sync();syncHoldControls();syncFrameTools();syncCompareButtons();syncSectionLights();
  try{
   creativeUI?.stopReverse();source.pause();source.loop=false;source.playbackRate=1;
   invalidateWorker();clearClipTransition();
   if(clipIndex!==0)await selectClip(0,false);
   await seekPrecise(items[0].start,check);
   const [width,height]=videoDimensions(limit),bitrate=limit>=1920?14000000:limit>=1280?10000000:limit>=720?8000000:limit>=480?5000000:3000000;
   await engine.chooseVideo(width,height,fps,bitrate);check();
   if(flash.active(state.flash)&&state.flash.shadow){status('Подготовка модели тени…',1);await flashShadow.prepare(msg=>status(msg,1));check();}
   recordCanvas.width=width;recordCanvas.height=height;markExportCanvas(true);resetFrameHistory();
   let index=0;
   function locate(t){let j=0;while(j+1<items.length&&t>=items[j+1].at)j++;return items[j];}
   let sound=null;
   if(state.keepAudio||state.fxMode==='music'||flash.music(state.flash)){
    status('Подготовка звука отдельно от видеокадров…',1);
    const mix=state.masterBypass?{...state.mix,videoEnabled:true,musicEnabled:false,videoVolume:100,musicVolume:0}:state.mix;
    const needsTape=!state.masterBypass&&(state.audio.enabled||state.creative.aging.enabled||state.holdEvents.some(e=>e.blend>0)||['camcorder','walkman','radio','phone','cctv','broken'].includes(state.creative.audioDevice));
    const effectAt=needsTape?t=>{
     const c=locate(t),local=c.start+t-c.at;
     const held=holdStrengthsAt(local,c.index);
     const age=window.VHSVideoCreative.agingAt(state.creative.aging,local,clips[c.index].duration||0);
     return{time:local,settings:{...state.audio,enabled:state.audio.enabled||age>.005,strength:Math.max(Number(state.audio.strength)||0,age*88),hiss:Math.max(Number(state.audio.hiss)||0,age*80),drop:Math.max(Number(state.audio.drop)||0,age*65),device:state.creative.audioDevice,holdGlitch:held.audio,seed:(state.seed^Math.imul(c.index+1,0x6c8e9cf5))>>>0}};
    }:null;
    const options={duration:count/fps,clips:items,mix,main:audioEngine.musicBuffer,extra:state.masterBypass?[]:audioEngine.extraAudio,check,effectAt};
    if(state.fxMode==='music'||flash.music(state.flash)){
     const hasMusic=(audioEngine.musicBuffer&&mix.musicEnabled!==false&&mix.musicVolume>0)||audioEngine.extraAudio.some(t=>t.enabled!==false&&t.volume>0);
     preciseAudio=await engine.mixAudio({...options,mix:hasMusic?{...mix,videoEnabled:false}:mix,effectAt:null});check();
    }
    if(state.keepAudio){
     const buffer=await engine.mixAudio(options);check();
     status('Кодирование оригинального звука, музыки и помех…',2);
     sound=await engine.encodeAudio(buffer,check);check();
     status('Проверка AAC: декодирую готовую звуковую дорожку…',3);
     sound.verified=await engine.verifyAudio(sound,count/fps,check);check();
    }
   }
   status('Покадровый экспорт: 0 / '+count+' · '+width+' × '+height+' · '+fps+' FPS',4);
   const video=await engine.encodeVideo({width,height,fps,bitrate,count,check,
    frame:async i=>{
     const t=Math.min(duration-.0001,i/fps),c=locate(t);
     if(c.index!==index){await selectClip(c.index,false,true);index=c.index;check();}
     await seekPrecise(c.start+t-c.at,check);check();
     drawFrame(recordCanvas,true);
     return recordCanvas;
    },
    progress:(done,all)=>status('Покадровый экспорт: '+done+' / '+all+' · '+Math.floor(done/all*100)+'% · '+fps+' FPS',4+94*done/all)
   });
   check();status('Сборка MP4 · проверено '+video.samples.length+' кадров…',99);
   if(state.keepAudio&&!sound?.verified)throw Error('Не пройдена проверка звука. Файл не сохранён.');
   successParts=engine.muxParts(video,sound);savedResult=true;
  }catch(e){console.error(e);exportStatus((job.cancelled?'Экспорт отменён.':'Покадровый экспорт: '+e.message)+' Исходное видео не изменено.');}
  finally{
   preciseAudio=null;
   try{if(clipIndex!==previous.index)await selectClip(previous.index,false);if(Number.isFinite(previous.time))source.currentTime=clamp(previous.time,0,Math.max(0,source.duration-.001));}catch(e){console.warn('Restore preview:',e);}
   recording=null;preciseJob=null;markExportCanvas(false);source.loop=previewLoop();
   $('cancel').hidden=true;$('progress').hidden=true;$('export').disabled=false;
   for(const id of ['exportMethod','outputSize','fps','exportScope','keepAudio','play','seek','regenerate'])$(id).disabled=false;
   $('undoGlitch').disabled=!seedHistory.length;updateClipNav();videoUI?.sync();syncHoldControls();syncFrameTools();syncCompareButtons();syncSectionLights();resetFrameHistory();renderCurrentFrame();
   if(savedResult&&!job.cancelled)finishExport(successParts,'video/mp4',0,count+' кадров · '+fps+' FPS · покадровый экспорт'+(state.keepAudio?' · AAC: звук декодирован и проверен':' · без звука по настройке'));
  }
 }
 async function beginExport(){
  if(recording){exportStatus('Экспорт уже выполняется.');return;}
  if(!file){exportStatus('Сначала сними или выбери видео.');return;}
  exportStatus('Подготовка экспорта · проверяю видео и кодировщик…');
  if(source.readyState<2){
   exportStatus('Safari ещё подготавливает видео. Нажми ▶ Просмотр, затем повтори сохранение.');
   return;
  }
  if(state.creative.speed.enabled&&state.creative.speed.reverse){
    exportStatus('Реверс пока доступен только в предпросмотре. Для экспорта назад необходим отдельный покадровый кодировщик.');
    return;
  }
  // If a single, entire clip has not been changed, return its real bytes.
  // Canvas/MediaRecorder would otherwise re-encode and reduce quality even
  // though the user explicitly set every video/audio effect to zero.
  const held=holdStrengthsAt(source.currentTime||0,clipIndex);
  if(window.VHSVideoCleanPath.canCopyOriginal(state,{
   clipCount:clips.length,duration:Number(source.duration),trimmed:clips.some((_,i)=>clipIsTrimmed(i)),
   holdVideo:held.video,holdAudio:held.audio,
   extraTracks:audioEngine.extraAudio,musicLoaded:!!audioEngine.musicBuffer
  })){
   if(downloadUrl)URL.revokeObjectURL(downloadUrl);
   exportBlob=file;exportMime=file.type||'application/octet-stream';
   exportOriginalFile=true;
   downloadUrl=URL.createObjectURL(file);
   const link=$('download');link.href=downloadUrl;
   link.download=file.name||'original_video';
   readyExportUi();
   $('cancel').hidden=true;$('progress').hidden=true;
   try{$('download').click();}catch(e){console.warn('Original download unavailable:',e);}
   exportStatus('Оригинал готов к сохранению без повторного сжатия · '+
    (file.size/1048576).toFixed(1)+' МБ. Нажми ещё раз «Сохранить в Фото / Файлы».');
   return;
  }

  if(!Number.isFinite(source.duration)||source.duration<=0){exportStatus('Неизвестная длительность видео.');return;}
  if(state.selectedTrack&&state.mix.musicEnabled!==false&&!musicDuration()){
   exportStatus('Музыка после перезапуска не загружена. Добавь аудиофайл или видео заново в разделе «♫ ТРЕКИ».');return;
  }
  if(clips.length>1&&clips.some(c=>!Number.isFinite(c.duration)||c.duration<=0)){
   exportStatus('Не удалось определить длительность всех клипов. Проверь форматы каждого видео или попробуй по одному.');return;
  }
  if($('exportMethod').value!=='compat'){await beginPreciseExport();return;}
  if(flash.active(state.flash)&&state.flash.shadow){exportStatus('Для тени выбери покадровый MP4: сегментация каждого кадра требует дополнительной обработки.');return;}
  if(!recordCanvas.captureStream){exportStatus('Safari не поддерживает экспорт обработанного видео через Canvas. Исходный файл не затронут.');return;}
  const mime=chooseMime();
  if(!mime){exportStatus('Этот браузер не поддерживает доступный видеокодек.');return;}
  const audioUnlock=(state.keepAudio||state.fxMode==='music'||flash.music(state.flash))?audioEngine.start(true).then(()=>null,err=>err):Promise.resolve(null);
  source.loop=false;
  let playbackUnlock=null;
  if(clipIndex===0&&source.paused){
   try{playbackUnlock=source.play();}
   catch(e){exportStatus('Safari не разрешил запустить исходное видео: '+e.message);return;}
  }
  clearClipTransition();
  let [w,h]=videoDimensions(Number(state.size));
  invalidateWorker();
  recordCanvas.width=w;recordCanvas.height=h;exportProcessor.reset();
  // Safari may suspend capture from a 1x1 offscreen Canvas.
  // The actual capture canvas is made VISIBLE while encoding.
  markExportCanvas(true);
  let exportFailedReason='',exportWatchdog=null;
  try{
   if(playbackUnlock){
    await Promise.race([playbackUnlock,
     new Promise((_,reject)=>setTimeout(()=>reject(Error('Safari не начал воспроизведение за 8 секунд')),8000))
    ]);
   }
   source.pause();
   if(clipIndex!==0)await selectClip(0,false);
   await seekToStart();
   [w,h]=videoDimensions(Number(state.size));recordCanvas.width=w;recordCanvas.height=h;
   source.loop=false; // selectClip/onLoaded may have restored preview looping.
   let stream=recordCanvas.captureStream(Number(state.fps));
   recordStream=stream;
   if(state.keepAudio||state.fxMode==='music'||flash.music(state.flash)){
    try{
     const initialAudioError=await audioUnlock;
     if(initialAudioError&&audioEngine.ctx?.state!=='running')throw initialAudioError;
     const monitor=await ensureAudioGraph();
     // Music-driven glitches need FFT even if the output video is exported mute.
     if(state.keepAudio){
      const tracks=monitor.stream.getAudioTracks().filter(t=>t.readyState==='live');
      if(!tracks.length)throw Error('Не получена звуковая дорожка для сохранения.');
      for(const track of tracks)stream.addTrack(track);
     }
    }catch(e){
     throw Error('Не удалось подготовить звук: '+e.message+' Нажми «Включить звук» в АУДИО → ТРЕКИ и повтори экспорт.');
    }
   }
   // A playable processed frame is present before encoding starts.
   drawFrame(recordCanvas,true);
   const blobs=[];
   const bitrate=Number(state.size)>=1920?14_000_000:Number(state.size)>=1280?10_000_000:Number(state.size)>=720?8_000_000:
    Number(state.size)>=480?5_000_000:3_000_000;
   // isTypeSupported() may return true for a codec string that the installed
   // WebKit build nevertheless rejects when constructing a recorder.
   // Fall back to a plain MP4 MIME, preserving the chosen pixels/bitrate.
   let rec=null,codecError=null;
   for(const candidate of [...new Set([mime,'video/mp4','video/webm'])]){
    if(!MediaRecorder.isTypeSupported?.(candidate))continue;
    try{
     rec=new MediaRecorder(stream,{mimeType:candidate,videoBitsPerSecond:bitrate});
     break;
    }catch(err){codecError=err;}
   }
   if(!rec)throw Error('Кодировщик Safari отклонил MP4/WebM: '+
     (codecError?.message||'отсутствует поддерживаемый формат'));
   recording=rec;exportStopRequested=false;
   lastExportUi=0;lastExportFrameAt=0;exportSlowFrames=0;lastDraw=0;
   $('exportResult').hidden=true;$('export').disabled=true;$('cancel').hidden=false;$('progress').hidden=false;$('progress').value=0;
   $('play').disabled=true;$('seek').disabled=true;$('regenerate').disabled=true;$('undoGlitch').disabled=true;updateClipNav();videoUI?.sync();syncHoldControls();syncFrameTools();syncCompareButtons();syncSectionLights();
   rec.ondataavailable=e=>{if(e.data?.size)blobs.push(e.data)};
   rec.onerror=e=>{
    exportFailedReason='Ошибка видеокодировщика Safari: '+(e.error?.message||'неизвестная ошибка');
    exportStatus(exportFailedReason);
   };
   rec.onstop=()=>{
    if(exportWatchdog!==null){clearInterval(exportWatchdog);exportWatchdog=null;}
    markExportCanvas(false);
    const contentType=rec.mimeType||mime;
    recording=null;
    source.loop=previewLoop();
    for(const tr of recordStream?.getVideoTracks()||[])tr.stop();
    recordStream=null;
    $('cancel').hidden=true;$('progress').hidden=true;$('export').disabled=false;
    $('play').disabled=false;$('seek').disabled=false;$('regenerate').disabled=false;$('undoGlitch').disabled=!seedHistory.length;updateClipNav();videoUI?.sync();syncHoldControls();syncFrameTools();syncCompareButtons();syncSectionLights();
    if(exportFailedReason)exportStatus(exportFailedReason+' · Файл не сохранён.');
    else finishExport(blobs,contentType,exportSlowFrames);
    renderCurrentFrame();
   };
   // Starting MediaRecorder before playback is ready writes the frozen
   // first canvas frame for the entire Safari startup delay. Start only
   // once play() confirms playback, with the current processed frame ready.
   try{
    await Promise.race([source.play(),
     new Promise((_,reject)=>setTimeout(()=>reject(Error('Safari не начал экспортное воспроизведение за 8 секунд')),8000))
    ]);
    if(source.paused||source.ended||source.readyState<2)throw Error('Исходное видео ещё не воспроизводится');
    drawFrame(recordCanvas,true);
    try{rec.start(1000);}
    catch(e){if(rec.state==='inactive')rec.start();else throw e;}
    lastDraw=0;
   }catch(err){
    exportFailedReason='Не удалось синхронно начать экспорт: '+err.message+
     '. Нажми ▶ Просмотр и попробуй ещё раз.';
    throw Error(exportFailedReason);
   }
   exportStatus('Запись началась: '+w+' × '+h+' · '+state.fps+' кадр/с. Не блокируй экран. Сначала создаётся файл, затем сохраняется в «Фото».');
   // Detect media decoders which claim to play but never advance on iOS.
   let lastMediaTime=Number(source.currentTime)||0,lastAdvancedAt=performance.now();
   exportWatchdog=setInterval(()=>{
    if(!recording||recording.state==='inactive')return;
    if((state.keepAudio||state.fxMode==='music'||flash.music(state.flash))&&audioEngine.ctx?.state!=='running'){exportFailedReason='iPhone прервал звук во время экспорта. Файл не сохранён. Повтори после включения звука.';stopExport();return;}
    const t=Number(source.currentTime)||0;
    if(t>lastMediaTime+.04||t<lastMediaTime-.3){
     lastMediaTime=t;lastAdvancedAt=performance.now();
    }else if(performance.now()-lastAdvancedAt>8000){
     exportFailedReason='Safari перестал передавать видеокадры кодировщику. Экспорт не состоялся; исходный ролик не изменён.';
     stopExport();
    }
   },1200);
  }catch(e){
   if(exportWatchdog!==null){clearInterval(exportWatchdog);exportWatchdog=null;}
   exportFailedReason=exportFailedReason||e.message;
   source.pause();
   if(recording?.state==='inactive')recording=null;
   if(!recording)markExportCanvas(false);
   exportStatus('Экспорт не запустился: '+e.message);
   if(recording&&recording.state!=='inactive')try{recording.stop();}catch{}
   if(!recording){
    if(recordStream){for(const tr of recordStream.getVideoTracks())try{tr.stop();}catch{};recordStream=null;}
    source.loop=previewLoop();$('export').disabled=false;$('cancel').hidden=true;$('progress').hidden=true;
    $('play').disabled=false;$('seek').disabled=false;$('regenerate').disabled=false;$('undoGlitch').disabled=!seedHistory.length;updateClipNav();videoUI?.sync();
   }
  }
 }
 async function shareExport(){
  if(!exportBlob)return;
  if(!navigator.share||typeof File==='undefined'){
   $('download').click();
   exportStatus('Открыл загрузку в «Файлы». Если Safari не начал скачивание, нажми «Скачать результат».');
   return;
  }
  const ext=exportMime.includes('mp4')?'mp4':'webm',name=(clips[0]?.file?.name||'video').replace(/\.[^.]+$/,'')+'_VHS_VIDEO.'+ext;
  // The file-sharing API expects a normal MIME type. MediaRecorder may
  // report a codec-qualified type such as video/mp4;codecs=avc1..., which
  // some iPhone share targets reject as an unsupported video file.
  const shareType=ext==='mp4'?'video/mp4':'video/webm';
  const f=exportOriginalFile&&exportBlob instanceof File?exportBlob:
   new File([exportBlob],name,{type:shareType});
  try{
   if(navigator.canShare?.({files:[f]}))await navigator.share({files:[f],title:'VHS Video Lab'});
   else{
    $('download').click();
    exportStatus('Системная отправка недоступна. Попытался скачать файл; при необходимости нажми «Скачать результат».');
   }
  }catch(e){
   if(e.name==='AbortError')exportStatus('Сохранение отменено. Файл готов ниже.');
   else exportStatus('Не удалось открыть сохранение: '+e.message+'. Нажми «Скачать результат».');
  }
 }
 function mountVideoCapture(){
  if(!window.VHSVideoLiveCamera?.mount){
   console.warn('Видеокамера с эффектами не загрузилась.');
   return;
  }
  window.VHSVideoLiveCamera.mount({
   onOpen:()=>{source.pause();audioEngine.stopMusic();audioEngine.suspendNoise();},
   // Capture uses the current selected VHS, GLITCH, FILM, cassette and
   // viewfinder settings, but never mutates saved editor configuration.
   getFilmProfile:()=>{
    const selected=selectedFilm();
    if(!selected)return null;
    if(selected.type==='builtin')return{
     type:'builtin',recipe:builtin[selected.name],name:selected.name
    };
    return selected;
   },
   getSettings:()=>({
    masterBypass:state.masterBypass,
    vhsEnabled:state.vhsEnabled,master:state.master,
    preset:state.preset,tape:state.tape,
    signal:state.signal,signalWidth:state.signalWidth,
    eventDensity:state.eventDensity,speed:state.speed,
    filmEnabled:state.filmEnabled,filmId:state.filmId,
    filmStrength:state.filmStrength,
    glitchEnabled:state.glitchEnabled,glitchStrength:state.glitchStrength,
    glitches:state.glitches,mode:state.mode,modeStrength:state.modeStrength,
    filmDamage:state.filmDamage,camera:state.camera,
    selectedCassetteId:state.selectedCassetteId,
    creative:state.creative
   }),
   onImport:async captured=>{
    await loadVideo([captured],'camera');
    showMainTab('vhs');
   }
  });
 }
 function initEvents(){
  document.querySelectorAll('.tabs button[data-tab]').forEach(button=>button.addEventListener('click',()=>showMainTab(button.dataset.tab)));
  document.querySelectorAll('[data-audio-section]').forEach(button=>button.addEventListener('click',()=>showAudioSection(button.dataset.audioSection)));
  $('allEffectsToggle').onclick=resetAllEffects;
  $('restoreEffects').onclick=restoreLastEffects;
  // Capturing delegates cover controls generated later (camera, imported audio, presets).
  // Defer indicator repaint until the native input/change listeners have saved their state.
  let lightFrame=0;
  const scheduleLights=()=>{
   if(lightFrame)return;
   lightFrame=requestAnimationFrame(()=>{lightFrame=0;syncSectionLights();});
  };
  document.addEventListener('input',e=>{enableAfterResetInput(e.target);scheduleLights();});
  document.addEventListener('change',scheduleLights);
  mountHoldControls();mountFrameTools();mountCompare();
  for(const [id,origin] of [['videoInput','gallery'],['videoFilesInput','files'],['videoClipsInput','clips']]){
   const input=$(id);
   input.addEventListener('click',()=>{
    if(recording||videoImportBusy)return;
    videoPickerPending=true;
    importStatus(origin==='files'?'Ожидаю файл из приложения «Файлы»…':
     'Ожидаю, пока iPhone передаст выбранное видео. Если оно в iCloud, подготовка может занять время…',false);
   });
   input.addEventListener('cancel',pickerWithoutFile);
   input.addEventListener('change',e=>{
    const files=Array.from(e.target.files||[]);
    resetVideoPickerState();
    input.value='';
    if(!files.length){pickerWithoutFile();return;}
    loadVideo(files,origin).catch(err=>{
     importStatus('Не удалось начать импорт: '+err.message,true);
     textStatus('Не удалось выбрать видео: '+err.message);
    });
   });
  }
  window.addEventListener('focus',()=>{
   if(!videoPickerPending)return;
   setTimeout(()=>{
    if(!videoPickerPending||videoImportBusy)return;
    importStatus('Ожидаю передачу видео из галереи. Если окно уже закрылось и файл не появился, попробуй «Через Файлы».',true);
   },2000);
  });
  window.addEventListener('pagehide',releaseOnLeave);
  window.addEventListener('pageshow',e=>{if(e?.persisted)showMusicSelection();});
  $('prevClip').onclick=()=>{if(recording)return;selectClip(clipIndex-1,false).catch(e=>textStatus(e.message));};
  $('nextClip').onclick=()=>{if(recording)return;selectClip(clipIndex+1,false).catch(e=>textStatus(e.message));};
  source.addEventListener('loadedmetadata',onLoaded);source.addEventListener('loadeddata',onLoaded);source.addEventListener('canplay',onLoaded);
  source.addEventListener('seeked',redrawAfterSeek);source.addEventListener('timeupdate',()=>{updateTime();if(!source.paused&&!recording){try{syncAudio(true);}catch(err){console.warn(err);}}});
  source.addEventListener('ended',handleClipEnd);
  source.addEventListener('pause',()=>{$('play').textContent='▶ Просмотр';audioEngine.suspendNoise();audioEngine.stopMusic();});
  source.addEventListener('play',()=>{try{syncAudio(true)}catch(e){textStatus('Музыка: '+e.message);}});
  source.addEventListener('error',()=>{
   if(!videoImportBusy){
    textStatus('Safari не смог декодировать выбранный ролик. Попробуй совместимый MP4 H.264 или другой экспорт видео.');
    importStatus('Ошибка декодирования: '+(file?.name||'видео')+'. Если через «Файлы» тоже не открывается, проблема может быть в кодеке или повреждении файла.',true);
   }
   $('export').disabled=true;
  });
  $('seek').oninput=()=>{if(recording||!source.duration)return;const b=clipBounds();source.currentTime=b.start+Number($('seek').value)/1000*b.length;};
  $('play').onclick=togglePlay;
  $('regenerate').onclick=regenerateSeed;
  $('undoGlitch').onclick=undoSeed;
  $('filmOnlyMode').onclick=()=>{
   if(recording)return;
   state.vhsEnabled=false;
   state.glitchEnabled=false;
   state.fxMode='classic';
   state.mode='vhs';
   state.filmEnabled=true;
   if(state.filmStrength===0)state.filmStrength=85;
   syncCassetteUI();
   renderCassetteShelf();
   persist();resetFrameHistory();renderCurrentFrame();
   filmGallery?.refreshSelection();
   textStatus('Только FILM: VHS и GLITCH отключены. Детализация плёнки сохранена.');
  };
  $('filmSearch').oninput=()=>{
   renderFilmSelect();
   filmGallery?.resetPage();
  };
  $('filmSelect').onchange=()=>selectFilmProfile($('filmSelect').value);
  $('filmImport').onchange=async e=>{
   for(const f of [...(e.target.files||[])])try{await importPresets(f)}catch(err){$('filmImportStatus').textContent='Ошибка: '+err.message;}
   e.target.value='';
  };
  $('export').onclick=()=>{
   if(exportBlob&&!recording){
    exportStatus('Открываю сохранение iPhone…');
    void shareExport();
    return;
   }
   exportStatus('Нажатие принято · создаю видео…');
   beginExport().catch(e=>{
    console.error('Export failed:',e);
    exportStatus('Ошибка экспорта: '+e.message);
   });
  };
  $('cancel').onclick=stopExport;
  $('share').onclick=shareExport;
  $('exportBannerClose').onclick=()=>{$('exportBanner').hidden=true;};
  window.__vhsVideoExportReady=true;
  $('videoForceUpdate').onclick=async()=>{
   const button=$('videoForceUpdate');
   button.disabled=true;button.textContent='Обновляю движок видео…';
   exportStatus('Обновляю файлы приложения, пользовательские настройки не удаляю…');
   try{
    if('caches'in window){
     const names=await caches.keys();
     await Promise.all(names.filter(name=>name.startsWith('vhs-video-lab-')).map(name=>caches.delete(name)));
    }
    if('serviceWorker'in navigator){
     const old=navigator.serviceWorker.controller;
     const changed=new Promise(resolve=>{
      if(!old){resolve();return;}
      let settled=false;
      const done=()=>{if(settled)return;settled=true;
       navigator.serviceWorker.removeEventListener('controllerchange',done);
       resolve();};
      navigator.serviceWorker.addEventListener('controllerchange',done);
      setTimeout(done,3500);
     });
     const reg=await navigator.serviceWorker.getRegistration('./');
     await reg?.update();
     await changed;
    }
   }catch(e){console.warn('Update reload:',e);}
   // A cache-busting navigation must be served by the freshly active worker,
   // not the previous version's cache-first navigation.
   location.replace(location.pathname+'?version=0.9.43&updated='+Date.now());
  };
 }
 async function init(){
  mountControls();mountKeyframes();initEvents();mountVideoCapture();mountCorrection();mountFlash();
  if(transitions){transitions.options($('clipTransitionType'));$('clipTransitionApply').onclick=()=>{if(recording)return;const t=transitions.spec($('clipTransitionType').value,$('clipTransitionSeconds').value);clips.forEach(clip=>clip.transition={...t});if(t.type!=='none'){state.exportScope='full';$('exportScope').value='full';}refreshClipTransitions();persist();renderCurrentFrame();};}
  if(window.VHSPhotoVideo)window.VHSPhotoVideo.mount({
   canOpen:()=>!recording&&!videoImportBusy,
   onOpen:()=>{source.pause();audioEngine.suspendNoise();},
   onImport:async (generated,options)=>{
    await loadVideo([generated],'photos');
    if(file!==generated)throw Error('Созданное видео не удалось открыть в редакторе.');
    state.size=String(options.limit);state.fps=options.fps;state.exportScope='full';
    $('outputSize').value=state.size;$('fps').value=String(state.fps);$('exportScope').value='full';
    persist();renderCurrentFrame();
    importStatus('Видео из фотографий готово. Добавь эффекты и сохрани весь ролик в разделе ЭКСПОРТ.',false);
    $('videoStage').scrollIntoView?.({block:'start'});
   }
  });
  else $('photoVideoOpen').disabled=true;
  const mixSnapshots=(a,b,v)=>{
   if(typeof a==='number'&&typeof b==='number')return a+(b-a)*v;
   if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
    const result={...a};
    for(const key of Object.keys(b))if(key in a)result[key]=mixSnapshots(a[key],b[key],v);
    return result;
   }
   return v<.5?a:b;
  };
  creativeUI=window.VHSVideoCreativeUI.create({
   state,source,preview,
   hasVideo:()=>!!file&&source.readyState>=2,
   isRecording:()=>!!recording,
   getClip:()=>clipIndex,
   getAudioBuffer:()=>audioEngine.musicBuffer,
   getOriginalAudioBuffer:()=>getVideoBeatAudio(),
   getCassettes:()=>[...builtInCassettes(),...state.cassettes],
   callbacks:{
    save:()=>persist(),
    render:()=>{renderCurrentFrame();syncAudio(!source.paused);},
    audio:()=>syncAudio(!source.paused),
    speed:()=>{creativeUI?.updateSpeed();syncAudio(!source.paused);renderCurrentFrame();},
   },
   onBeat:events=>{
    if(recording)return;
    const manual=state.timelineEvents.filter(e=>!(String(e.id).startsWith('auto-')&&e.clip===clipIndex));
    state.timelineEvents=[...manual,...events].slice(0,120);
    state.fxMode='timeline';syncModeUI();persist();renderTimeline();resetFrameHistory();renderCurrentFrame();
   },
   onLiveStart:ev=>{
    if(recording)return;liveActive=ev;
    syncSectionLights();renderCurrentFrame();
   },
   onLive:ev=>{
    if(recording)return;liveActive=null;
    const event=window.VHSVideoSpecialModes.cleanEvent(ev);
    if(event){
     // Never evict manually configured events when the live layer is full.
     if(state.timelineEvents.length<150)state.timelineEvents=[...state.timelineEvents,event];
     else {const first=state.timelineEvents.findIndex(window.VHSVideoSpecialModes.isLive);if(first>=0){state.timelineEvents=state.timelineEvents.filter((_,i)=>i!==first).concat(event);}else{textStatus('Лимит событий: удали одно событие в СЦЕНАХ.');}}
    }
    persist();renderTimeline();renderCurrentFrame();
   },
   onMorph:(a,b,v)=>{
    if(recording)return;
    const snap={};
    for(const key of CASSETTE_FIELDS)if(Object.prototype.hasOwnProperty.call(a,key)&&Object.prototype.hasOwnProperty.call(b,key))
     snap[key]=mixSnapshots(a[key],b[key],v);
    applyCassetteSnapshot(snap,null);
    renderCassetteShelf();
   }
  });
  creativeUI.mount();
  if(!window.VHSVideoPlayerUI)throw Error('Модуль просмотра не загружен. Обнови страницу с интернетом.');
  videoUI=window.VHSVideoPlayerUI.create({
   source,preview,
   getState:()=>({file,recording,hasUndo:seedHistory.length>0,hasPrevious:clipIndex>0,hasNext:clipHasNext()}),
   onPlay:()=>togglePlay(),onReroll:()=>regenerateSeed(),onUndo:()=>undoSeed(),
   onPrev:()=>selectClip(clipIndex-1,false).catch(e=>textStatus(e.message)),
   onNext:()=>selectClip(clipIndex+1,false).catch(e=>textStatus(e.message)),
   getBounds:()=>clipBounds(),onSeek:time=>{source.currentTime=time;updateTime();}
  });
  if(!window.VideoFilmCore||!window.VHSPhotoEngine||!window.VHSVideoGlitchFX||!window.VHSVideoTapeAudio||!window.VHSVideoAudioExtract||!window.VHSVideoFilmDamage||!window.VHSVideoAudioStudio||!window.VHSVideoSpecialModes||!window.VHSVideoEffectsReset||!window.VHSVideoCleanPath||!window.VHSVideoCameraOSD||!window.VHSVideoKeyframes||!window.VHSVideoHelpContent||!window.VHSVideoHelpIllustrations||!window.VHSVideoHelpUI||!window.VHSVideoCreative||!window.VHSVideoCreativeUI)throw Error('Не загрузились эффекты. Обнови страницу с интернетом.');
  window.VHSVideoHelpUI.mount();
  try{builtin=await (await fetch('../looks.json')).json();}catch{throw Error('Не удалось загрузить 23 встроенных плёнки.');}
  importedDB=await openVideoDB();
  const [savedXMP,fromPhoto]=await Promise.all([readAll(importedDB,'xmp'),readSharedPhotoProfiles(),loadBundledXMP()]);
  importedXMP=savedXMP.slice(0,FILM_LIMIT);
  sharedXMP=fromPhoto.slice(0,FILM_LIMIT);
  try{
   const prev=JSON.parse(localStorage.getItem('vhs.mobile.settings')||'null');
   const fromPhoto=Array.isArray(prev?.favoriteFilms)?prev.favoriteFilms:[];
   const local=JSON.parse(localStorage.getItem('vhs.video.filmFavorites')||'[]');
   favoriteIds=[...new Set([...fromPhoto,...(Array.isArray(local)?local:[])])];
  }catch{}
  rebuildFilmList();mountFilmGallery();renderCassetteShelf();
  $('filmImportStatus').textContent=bundledXMP.length?
   '451 XMP-плёнка уже встроена · 13 категорий · доступно без ZIP и офлайн. Личные пресеты тоже можно импортировать.':
   'Встроенная библиотека временно не загрузилась. Подключись к интернету и обнови приложение.';
  loopId=requestAnimationFrame(tick);
  syncSectionLights();syncHoldControls();
  if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(console.warn);
 }
 init().catch(e=>{textStatus('Ошибка запуска: '+e.message);console.error(e);});
})();