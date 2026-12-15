const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let zRenderReady=false,zEditor=false;
let mode='m',items=[],index=-1,source=null,working=false,batchResults=[],cam=null,mLoading=null,catalog=[],stream=null,streamVideo=null,cameraSerial=0,facing='environment',zCamera=false,mDeveloping=false,mReady=false,focusTimer=0;
function status(s){$('status').textContent=s;$('editStatus').textContent=s}function ms(s){$('mstatus').textContent=s;$('mCameraNotice').textContent=s}
function lockZ(on){working=on;for(const id of ['file','zopen','prev','next','qselect','zsave','zbatch'])$(id).disabled=on;queueUI()}
function queueUI(){let n=items.length,photo=mode==='z'&&!zCamera&&(!!source||(working&&n>0)),editing=photo&&zEditor;document.body.classList.toggle('zphoto',photo);document.body.classList.toggle('zediting',editing);$('topNav').hidden=editing;$('zback').hidden=!editing;$('editStatus').hidden=!editing;$('zresume').hidden=!photo||editing;$('queue').hidden=mode!=='z'||zCamera||n<2;$('zbatch').hidden=mode!=='z'||zCamera||n<2;$('zsave').disabled=working||!source||!zRenderReady;$('zbatch').disabled=working||n<2;$('prev').disabled=working||index<=0;$('next').disabled=working||index>=n-1;$('qselect').disabled=working;$('zbatch').textContent=batchResults.length?'Сохранить все':'Обработать все';markThumbs()}
let zthumbURLs=[];
function fillQueue(){zthumbURLs.forEach(URL.revokeObjectURL);zthumbURLs=[];let q=$('qselect');q.replaceChildren(...items.map((f,i)=>new Option((i+1)+' / '+items.length+' · '+f.name,String(i))));q.value=String(index);$('zthumbs').replaceChildren(...items.map((f,i)=>{let b=document.createElement('button'),im=new Image(),label=document.createElement('span');let u=URL.createObjectURL(f);zthumbURLs.push(u);im.src=u;im.loading='lazy';label.textContent=String(i+1);b.setAttribute('aria-label','Фото '+(i+1));b.setAttribute('aria-current',String(i===index));b.onclick=()=>selectItem(i);b.append(im,label);return b}));queueUI()}
function markThumbs(){[...$('zthumbs').children].forEach((b,i)=>{b.setAttribute('aria-current',String(i===index));b.disabled=working})}
window.prosZThumb=function(c){if(mode!=='z'||index<0||!source)return;let b=$('zthumbs').children[index];if(!b)return;let t=document.createElement('canvas'),s=Math.min(1,180/Math.max(c.width,c.height));t.width=Math.max(1,Math.round(c.width*s));t.height=Math.max(1,Math.round(c.height*s));t.getContext('2d').drawImage(c,0,0,t.width,t.height);b.querySelector('img').src=t.toDataURL('image/jpeg',.78)};
window.prosZFilmCanChange=()=>!working;window.prosZFilmChanged=()=>{if(batchResults.length&&!working)clearBatch()};
window.prosZStatus=function(t,bad){if(mode==='z'&&bad&&source){zRenderReady=false;status('ZRNO: '+t);queueUI()}};
window.prosZRenderNotice=function(v){if(!source)return;zRenderReady=v.state==='ready';status((index+1)+' / '+items.length+' · '+source.width+' × '+source.height+(v.state==='processing'?' · обработка…':v.state==='failed'?' · '+v.error:''));queueUI()};
function ensureZ(){const z=$('zrno');if(!z.getAttribute('src')){z.src=z.dataset.src;z.hidden=false;}}
async function zBridge(){ensureZ();let deadline=Date.now()+35000;while(! $('zrno').contentWindow?.prosLoad){if(Date.now()>deadline)throw Error('ZRNO не запустился');await sleep(100)}return $('zrno').contentWindow}
async function decode(f){let u=URL.createObjectURL(f);const im=new Image();try{im.src=u;await im.decode();const w=im.naturalWidth,h=im.naturalHeight;if(!w||!h)throw Error('Пустое изображение');const ceiling=Math.min(3744/w,4096/h,Math.sqrt(10000000/(w*h))),floor=Math.max(640/w,480/h);if(floor>ceiling)throw Error('Слишком вытянутый кадр для оригинальных эффектов Zrno');const scale=Math.min(ceiling,Math.max(1,floor));let c=document.createElement('canvas');c.width=Math.max(640,Math.floor(w*scale/4)*4);c.height=Math.max(480,Math.floor(h*scale/2)*2);c.getContext('2d',{alpha:false}).drawImage(im,0,0,c.width,c.height);return c}finally{URL.revokeObjectURL(u)}}
async function loadItem(i){if(i<0||i>=items.length)throw Error('Нет фото');index=i;markThumbs();$('qselect').value=String(i);zRenderReady=false;if(source){source.width=1;source.height=1}source=null;$('original').hidden=true;status('Читаю '+(i+1)+' / '+items.length+'…');let c=await decode(items[i]);source=c;queueUI();$('original').src=c.toDataURL('image/jpeg',.9);$('original').hidden=false;status((i+1)+' / '+items.length+' · '+c.width+' × '+c.height+' · обработка…');let w=await zBridge();await w.prosLoad(c);zRenderReady=true;status((i+1)+' / '+items.length+' · '+c.width+' × '+c.height)}
async function selectItem(i){if(working)return;zEditor=true;lockZ(true);try{await loadItem(i)}catch(e){source=null;zEditor=false;status('Ошибка фото: '+e.message)}finally{lockZ(false)}}
function clearBatch(){batchResults=[];$('batchFiles').replaceChildren();$('batchFiles').hidden=true;$('batchStatus').textContent='';queueUI()}
async function importFiles(files){if(working||mode!=='z')return;let arr=Array.from(files).slice(0,50);if(!arr.length)return;clearBatch();items=arr;index=0;fillQueue();if(files.length>50)$('batchStatus').textContent='Выбраны первые 50 фотографий';await selectItem(0)}
$('file').onchange=e=>{let files=Array.from(e.target.files||[]);e.target.value='';importFiles(files)};
$('prev').onclick=()=>selectItem(index-1);$('next').onclick=()=>selectItem(index+1);$('qselect').onchange=e=>selectItem(+e.target.value);
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function shareOrDownload(file){try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}}catch(e){if(e.name==='AbortError')return}download(file,file.name)}
async function getZJpeg(){let w=await zBridge();let b=await new Promise((ok,no)=>{try{w.prosSave(b=>b?ok(b):no(Error('JPEG не создан')))}catch(e){no(e)}});let name=(items[index]?.name||'photo').replace(/\.[^.]+$/,'');return new File([b],name+'-ZRNO.jpg',{type:'image/jpeg'})}
$('zsave').onclick=async()=>{if(working||!source||!zRenderReady)return;lockZ(true);try{status('Сохранение фотографии…');await shareOrDownload(await getZJpeg());status('Фотография готова')}catch(e){status(e.message)}finally{lockZ(false)}};
function showBatch(){let root=$('batchFiles');root.replaceChildren(...batchResults.map(f=>{let b=document.createElement('button');b.textContent='Сохранить '+f.name;b.onclick=()=>shareOrDownload(f);return b}));root.hidden=mode!=='z';$('batchStatus').textContent='Готово '+batchResults.length+' из '+items.length+'. Можно сохранить все или по одному.';queueUI()}
async function processBatch(){if(working||items.length<2)return;if(batchResults.length){try{if(navigator.canShare?.({files:batchResults})){await navigator.share({files:batchResults});return}}catch(e){if(e.name==='AbortError')return}showBatch();return}let old=index;lockZ(true);let output=[],failed=0;try{for(let i=0;i<items.length;i++){try{$('batchStatus').textContent='Обработка '+(i+1)+' / '+items.length;await loadItem(i);output.push(await getZJpeg())}catch(e){failed++}}batchResults=output;if(old>=0&&old!==index)await loadItem(old);showBatch();if(failed)$('batchStatus').textContent+=' Ошибок: '+failed}catch(e){$('batchStatus').textContent=e.message}finally{lockZ(false)}}
$('zbatch').onclick=processBatch;
$('zrno').addEventListener('load',()=>{if(!$('zrno').getAttribute('src'))return;$('zboot').hidden=true;try{let d=$('zrno').contentDocument;d.addEventListener('input',()=>{if(!working&&batchResults.length)clearBatch()},true);d.addEventListener('click',e=>{if(!working&&batchResults.length&&e.target.closest('aside button'))clearBatch()},true)}catch(e){}});
const cameraZoom={mvideo:1,zvideo:1};
function setCameraZoom(id,value){
 let z=Math.min(5,Math.max(1,Math.round(Number(value)*10)/10||1));cameraZoom[id]=z;let v=$(id),prefix=id==='mvideo'?'m':'z';
 v.style.transform='scale('+z+')';$(prefix+'zoomRange').value=String(z);$(prefix+'zoomValue').textContent=z.toFixed(1).replace(/\.0$/,'')+'×';
 for(let b of $(prefix+'zoomPresets').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.zoom===z));
}
function zoomCrop(sw,sh,r,z){let w=Math.min(sw,sh*r),h=w/r;w/=z;h/=z;return {x:(sw-w)/2,y:(sh-h)/2,w,h}}
function bindZoom(id,area){
 const p=id==='mvideo'?'m':'z',range=$(p+'zoomRange'),presets=$(p+'zoomPresets');
 range.oninput=()=>setCameraZoom(id,range.value);presets.onclick=e=>{let b=e.target.closest('[data-zoom]');if(b)setCameraZoom(id,+b.dataset.zoom)};
 let pinch=null;
 function distance(e){let a=e.touches[0],b=e.touches[1];return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
 area.addEventListener('touchstart',e=>{if(e.touches.length===2){pinch={start:Math.max(1,distance(e)),zoom:cameraZoom[id]};e.preventDefault()}},{passive:false});
 area.addEventListener('touchmove',e=>{if(pinch&&e.touches.length===2){e.preventDefault();setCameraZoom(id,pinch.zoom*distance(e)/pinch.start)}},{passive:false});
 for(let event of ['touchend','touchcancel'])area.addEventListener(event,()=>{pinch=null});
 setCameraZoom(id,1);
}
bindZoom('mvideo',$('framebox'));bindZoom('zvideo',$('zvideo').parentElement);
function stopCamera(){cameraSerial++;if(stream)stream.getTracks().forEach(t=>t.stop());if(streamVideo)streamVideo.srcObject=null;stream=null;streamVideo=null}
async function startCamera(video,report){stopCamera();let serial=cameraSerial;try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Камера доступна только в Safari по HTTPS');report('Открываю камеру…');let s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:video.id==='mvideo'?4032:1920},height:{ideal:video.id==='mvideo'?3024:1440}},audio:false});if(serial!==cameraSerial){s.getTracks().forEach(t=>t.stop());return false}stream=s;streamVideo=video;video.srcObject=s;await video.play();if(!video.videoWidth)await new Promise((ok,no)=>{let t=setTimeout(()=>no(Error('Нет изображения с камеры')),10000);video.addEventListener('loadedmetadata',()=>{clearTimeout(t);ok()},{once:true})});if(serial!==cameraSerial)return false;report('Камера готова');return true}catch(e){if(serial===cameraSerial){stopCamera();report('Камера: '+(e.name==='NotAllowedError'?'разреши доступ в Safari':e.message))}return false}}
function zCamUI(on){zCamera=on;$('zcam').hidden=!on;$('zpanel').hidden=on;$('zsave').hidden=on;queueUI()}
async function openZCamera(){if(working||mode!=='z')return;zCamUI(true);$('zshoot').disabled=true;let ok=await startCamera($('zvideo'),status);if(mode==='z'&&zCamera){$('zshoot').disabled=!ok;if(ok){let v=$('zvideo');v.style.objectFit='contain';v.style.transform='scale('+cameraZoom.zvideo+')'}}}
$('zopen').onclick=openZCamera;$('zclose').onclick=()=>{stopCamera();zCamUI(false);status(source?'Фото загружено':'Выбери фото или открой камеру')};
$('zflip').onclick=()=>{setCameraZoom('zvideo',1);facing=facing==='environment'?'user':'environment';openZCamera()};
$('zshoot').onclick=async()=>{let v=$('zvideo');if(!stream||!v.videoWidth||!zCamera)return;let c=document.createElement('canvas'),crop=zoomCrop(v.videoWidth,v.videoHeight,v.videoWidth/v.videoHeight,cameraZoom.zvideo);c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,crop.x,crop.y,crop.w,crop.h,0,0,c.width,c.height);let b=await new Promise(r=>c.toBlob(r,'image/jpeg',.96));c.width=c.height=1;if(!b)return;stopCamera();zCamUI(false);await importFiles([new File([b],'IMG_'+Date.now()+'.jpg',{type:'image/jpeg'})])};
const groupRU={'Colour negative':'Цветная негативная','Slide and cross-processed':'Слайды и кросс-процесс','Black and white':'Чёрно-белая','Cinema':'Киноплёнка'};
const descRU={"portra400":"Мягкие тёплые тона кожи и деликатные света","ektar100":"Насыщенный цвет, сверхмелкое зерно","gold200":"Тёплый золотистый свет","superia400":"Зелёные тени, повседневные кадры","portra160":"Мелкое зерно, естественные тона кожи","portra800":"Портреты при слабом свете, тёплое зерно","portra160nc":"Естественный цвет, мягкий контраст","portra160vc":"Яркий цвет для портретов","portra400nc":"Нейтральная кожа, спокойный цвет","portra400vc":"Более яркие цвета, естественная кожа","portra400uc":"Очень насыщенные повседневные цвета","elite200":"Яркие любительские цвета","elite400":"Повседневный цвет, повышенная чувствительность","pro160c":"Чёткие прохладные цвета","pro400h":"Воздушная пастель, дополнительный цветовой слой","pro800z":"Ночные портреты, мягкая палитра","reala100":"Естественные цвета, мелкое зерно","superia100":"Чистый дневной цвет","superia200":"Зелёные оттенки Fuji","superia800":"Съёмка в помещении, цвета Fuji","superia1600":"Ночные кадры, выраженное зерно","xtra800":"Универсальная высокая чувствительность, холодные тени","vista200":"Тёплые красные, отпускные цвета","ultra100":"Насыщенные цвета Agfa","redscale100":"Съёмка через подложку: красно-оранжевые тона","velvia50":"Яркая слайдовая плёнка, высокий контраст","velvia100":"Насыщенные цвета, мягче Velvia 50","provia100f":"Нейтральный слайд, сбалансированный цвет","provia400f":"Высокочувствительный слайд, чистые цвета","provia400x":"Высокочувствительный слайд, более мелкое зерно","astia100f":"Мягкая слайдовая плёнка для кожи","sensia100":"Яркая любительская слайдовая плёнка","kodachrome25":"Легендарное мелкое зерно, глубокий красный","kodachrome64":"Журнальные цвета 1970-х","kodachrome200":"Более чувствительный Kodachrome, тёплое зерно","e100gx":"Тёплый мягкий Ektachrome","e100vs":"Очень насыщенный Ektachrome","elitechrome200":"Повседневный слайд Kodak","elitechrome400":"Высокочувствительный слайд Kodak, заметное зерно","extracolor100":"Особенно насыщенный слайд Kodak","precisa100":"Прохладный чёткий слайд Agfa","elite100xpro":"Слайд в C-41: резкий контраст","superia200xpro":"Кросс-процесс, жёлтые света","xproslide200":"Синие и жёлтые оттенки кросс-процесса","hp5":"Классическая ч/б плёнка с широкой широтой","trix400":"Контрастная зернистая уличная классика","tmax100":"Сверхмелкое зерно, плавные тона","tmax400":"Резкая современная ч/б плёнка","tmax3200":"Для форсированной проявки, зернистые ночи","bw400cn":"Хромогенная ч/б плёнка, мягкое зерно","hie":"Имитация ИК, светлые листья","delta100":"Мелкозернистая резкая ч/б плёнка","delta400":"Мягкое зерно при ISO 400","delta3200":"Для съёмки в темноте","fp4":"Классическая ч/б плёнка средней чувствительности","panf50":"Низкая чувствительность, сверхмелкое зерно","hps800":"Высокочувствительная классика Ilford","xp2":"Ч/б C-41, мягкие тона","acros100":"Мелкое зерно, глубокий чёрный","neopan1600":"Высокочувствительная контрастная ч/б плёнка","apx25":"Очень мелкое зерно Agfa","apx100":"Классическая ч/б Agfa","retro80s":"Расширенная чувствительность к красному, тёмное небо","retro100":"Мягкие ч/б полутона","ortho25":"Ортохроматическая: красный становится тёмным","ir400":"Имитация ИК, яркие листья","cinestill800t":"Киноплёнка под лампы, синие ночные тона","cinestill400t":"Собственный кинообраз M-Film, холодные тени"};
let mScreen='setup',mGroups=[],mGroup=0,filmPos=0,format='4:3',portrait=true,frameFormats=new Map(),pendingCapture=null,rollName='',developExpected=0,previewURLs=[];
function shelfName(x){return groupRU[x]||x}
function selectedFilm(){const value=$('film').value;return value===''?undefined:catalog.find(f=>f.id===+value)}

const fxDefaults={motion:true,sound:true,profile:'canon',volume:65,lab:true};
let fxPrefs={...fxDefaults},fxAudio=null,fxGain=null,fxBuffers=new Map(),fxLastTick=0,fxShelfKey='',fxShelfIndex=-1,fxLabURL=null,fxLabLast=0,fxFeedbackTimer=0;
try{let stored=JSON.parse(localStorage.getItem('prosrochka-atmosphere')||'{}');for(let k of ['motion','sound','lab'])if(typeof stored[k]==='boolean')fxPrefs[k]=stored[k];if(['leica','zenit','canon','nikon','contax','polaroid','silent'].includes(stored.profile))fxPrefs.profile=stored.profile;if(Number.isFinite(stored.volume))fxPrefs.volume=Math.max(0,Math.min(100,stored.volume))}catch(e){}
const soundModels={leica:{pulses:[[0,.55,1450,.012],[.035,.25,2100,.009]],motor:0},zenit:{pulses:[[0,.92,420,.036],[.022,.70,950,.022],[.075,.65,650,.025]],motor:0},canon:{pulses:[[0,.75,780,.022],[.014,.40,2300,.012],[.061,.6,950,.024]],motor:0},nikon:{pulses:[[0,.83,610,.026],[.042,.58,1250,.018],[.09,.34,1600,.014]],motor:.12},contax:{pulses:[[0,.44,2200,.013],[.026,.22,2850,.011]],motor:.20},polaroid:{pulses:[[0,.62,480,.026],[.055,.33,1080,.018]],motor:.33}};
function makeMechanicalSound(ctx,type,profile){
 const rate=22050,len=Math.ceil(rate*(type==='shutter'?.48:type==='rewind'?.42:type==='load'?.25:type==='lab'?.26:.10)),buf=ctx.createBuffer(1,len,rate),out=buf.getChannelData(0);
 let seed=90317;const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/2147483648-1};
 function pulse(at,amp,freq,decay){let begin=Math.round(at*rate);for(let i=begin;i<len;i++){let x=(i-begin)/rate;if(x>decay*7)break;let envelope=Math.min(1,x*2500)*Math.exp(-x/decay);out[i]+=amp*envelope*(.47*noise()+.37*Math.sin(2*Math.PI*freq*x)+.16*Math.sin(2*Math.PI*freq*2.19*x))}}
 function motor(at,duration,amp,freq){for(let i=Math.round(at*rate);i<Math.min(len,Math.round((at+duration)*rate));i++){let x=i/rate-at,e=Math.min(1,x/.012,(duration-x)/.035);out[i]+=amp*e*(.5*Math.sin(2*Math.PI*(freq*x+36*x*x))+.18*Math.sin(2*Math.PI*freq*2.07*x)+.32*noise())}}
 if(type==='shutter'){let model=soundModels[profile]||soundModels.canon;for(let q of model.pulses)pulse(...q);if(model.motor)motor(.095,model.motor,.17,profile==='polaroid'?164:315);else{pulse(.105,.18,1550,.009);pulse(.15,.16,1920,.008)}}
 else if(type==='tick')pulse(0,.29,2300,.008);
 else if(type==='load'){pulse(0,.35,450,.024);pulse(.075,.52,850,.019);pulse(.13,.25,2050,.012)}
 else if(type==='rewind'){pulse(0,.32,930,.018);motor(.045,.31,.15,218);pulse(.36,.35,1400,.016)}
 else if(type==='lab'){pulse(.015,.08,170,.045);motor(.055,.13,.055,90)}
 for(let i=0;i<len;i++)out[i]=Math.max(-.95,Math.min(.95,out[i]*.78));
 return buf;
}
function prepareFX(){
 if(!fxPrefs.sound||fxPrefs.profile==='silent'||!fxPrefs.volume)return;
 try{if(!fxAudio){let AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;fxAudio=new AC();fxGain=fxAudio.createGain();fxGain.connect(fxAudio.destination);fxGain.gain.value=fxPrefs.volume/100*.65}
 if(fxAudio.state==='suspended')fxAudio.resume().catch(()=>{});
 if(!fxBuffers.size){for(let key of Object.keys(soundModels))fxBuffers.set('shutter:'+key,makeMechanicalSound(fxAudio,'shutter',key));for(let key of ['tick','load','rewind','lab'])fxBuffers.set(key,makeMechanicalSound(fxAudio,key,'canon'))}
 }catch(e){/* audio is optional; never block camera */}
}
function playFX(type){
 if(!fxPrefs.sound||fxPrefs.profile==='silent'||!fxPrefs.volume||!fxAudio||fxAudio.state!=='running')return false;
 if(type==='tick'){let now=performance.now();if(now-fxLastTick<55)return false;fxLastTick=now}
 try{let b=fxBuffers.get(type==='shutter'?'shutter:'+fxPrefs.profile:type);if(!b)return false;let s=fxAudio.createBufferSource();s.buffer=b;s.connect(fxGain);s.start();s.onended=()=>s.disconnect();document.body.dataset.lastMechanicalSound=type;return true}catch(e){return false}
}
function motionOn(){return fxPrefs.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches}
function saveFX(){fxPrefs={motion:$('fxMotion').checked,sound:$('fxSound').checked,profile:$('fxProfile').value,volume:+$('fxVolume').value,lab:$('fxLab').checked};$('fxVolText').textContent=fxPrefs.volume+'%';if(fxGain)fxGain.gain.value=fxPrefs.volume/100*.65;try{localStorage.setItem('prosrochka-atmosphere',JSON.stringify(fxPrefs))}catch(e){}}
function bindFX(){for(let [id,k] of [['fxMotion','motion'],['fxSound','sound'],['fxLab','lab']]){$(id).checked=fxPrefs[k];$(id).onchange=()=>{saveFX();prepareFX()}}$('fxProfile').value=fxPrefs.profile;$('fxProfile').onchange=()=>{saveFX();prepareFX()};$('fxVolume').value=String(fxPrefs.volume);$('fxVolText').textContent=fxPrefs.volume+'%';$('fxVolume').oninput=saveFX;$('fxListen').onclick=()=>{prepareFX();if(fxAudio&&fxPrefs.sound&&fxPrefs.profile!=='silent'&&fxPrefs.volume)fxAudio.resume().then(()=>playFX('shutter')).catch(()=>{})};document.addEventListener('pointerdown',e=>{if(e.target.closest('#shoot'))return;if(mode==='m'||e.target.closest('#m'))prepareFX()},{passive:true})}
function shotFeedback(){playFX('shutter');if(!motionOn())return;try{const flash=$('captureFlash'),wind=$('windStrip');clearTimeout(fxFeedbackTimer);flash.hidden=wind.hidden=true;void flash.offsetWidth;flash.hidden=wind.hidden=false;fxFeedbackTimer=setTimeout(()=>{flash.hidden=wind.hidden=true},260);let count=$('rollPreviewCount');count.animate([{transform:'translateY(5px)',opacity:.5},{transform:'translateY(0)',opacity:1}],{duration:150,easing:'ease-out'})}catch(e){}}
function shelfFeedback(f,pos){let changed=fxShelfKey&&fxShelfKey!==f.key,dir=pos>=fxShelfIndex?1:-1;fxShelfKey=f.key;fxShelfIndex=pos;if(!changed)return;playFX('tick');if(motionOn()){try{let c=$('cans');c.getAnimations().forEach(a=>a.cancel());c.animate([{transform:'translateX('+(dir*20)+'px) scale(.96) rotate('+(dir*1.6)+'deg)',opacity:.75},{transform:'translateX(0) scale(1) rotate(0)',opacity:1}],{duration:170,easing:'cubic-bezier(.15,.75,.2,1)'})}catch(e){}}}
function clearLab(){if(fxLabURL){URL.revokeObjectURL(fxLabURL);fxLabURL=null}$('labPrint').hidden=true;$('labPrint').removeAttribute('src');let c=$('labPreview'),g=c.getContext('2d');g.fillStyle='#be9c84';g.fillRect(0,0,c.width,c.height);$('labFill').style.width='0%'}
function beginLab(position,total){$('darkLab').hidden=!fxPrefs.lab;clearLab();$('labPhase').textContent='Подготовка негатива';$('labFrame').textContent='КАДР '+position+' / '+total;fxLabLast=0}
function updateLab(progress,preview=null){if(!fxPrefs.lab)return;let now=performance.now();if(progress<1000&&now-fxLabLast<110)return;fxLabLast=now;$('labFill').style.width=Math.min(100,progress/10)+'%';$('labPhase').textContent=progress<100?'Чтение негатива':progress<600?'Проявление':progress<900?'Печать и зерно':progress<1000?'Фиксация':'Кадр готов';try{if(preview){let v=new Uint8Array(preview),c=$('labPreview'),g=c.getContext('2d'),im=g.createImageData(160,106);for(let i=0;i<v.length;i++){let k=i*4;im.data[k]=v[i];im.data[k+1]=v[i];im.data[k+2]=v[i];im.data[k+3]=255}g.putImageData(im,0,0)}}catch(e){}}
function labPrint(blob){if(!fxPrefs.lab)return;if(fxLabURL)URL.revokeObjectURL(fxLabURL);fxLabURL=URL.createObjectURL(blob);$('labPrint').src=fxLabURL;$('labPrint').hidden=false;$('labFill').style.width='100%';$('labPhase').textContent='Кадр готов';playFX('lab')}
bindFX();

// Stable film keys, not numeric positions: favorites survive catalog updates.
const favoriteStorage='prosrochka-mfilm-favorites-v1';
let favoriteKeys=new Set(),favoritesOnly=false,lastAllFilm=null;
try{const saved=JSON.parse(localStorage.getItem(favoriteStorage)||'[]');if(Array.isArray(saved))favoriteKeys=new Set(saved.filter(k=>typeof k==='string'))}catch(e){}
function favoriteFilms(){return catalog.filter(f=>favoriteKeys.has(f.key))}
function visibleFilms(){return favoritesOnly?favoriteFilms():catalog}
function filmLocked(){return !!(mDeveloping||rollSwitching||cam?.firing||activeDraft&&(activeDraft.frames.length||shotQueue.length))}
function updateFavoriteButtons(f){
 const count=favoriteFilms().length,on=!!f&&favoriteKeys.has(f.key),locked=filmLocked();
 $('favoriteFilter').setAttribute('aria-pressed',String(favoritesOnly));
 $('favoriteFilter').textContent='★ Избранное ('+count+')';
 $('favoriteFilter').title=favoritesOnly?'Показать все плёнки':'Показать только избранные плёнки';
 $('favoriteFilter').disabled=!mReady||locked;
 $('favoriteStar').textContent=on?'★':'☆';$('favoriteStar').setAttribute('aria-pressed',String(on));
 $('favoriteStar').setAttribute('aria-label',on?'Удалить плёнку из избранного':'Добавить плёнку в избранное');
 $('favoriteStar').title=on?'Удалить из избранного':'Добавить в избранное';
 $('favoriteStar').disabled=!mReady||!f;
 $('mgroup').disabled=locked||favoritesOnly;
}
function rebuildFilmOptions(){
 const sel=$('film');sel.replaceChildren();
 if(favoritesOnly){
  const list=favoriteFilms();if(!list.length)sel.append(new Option('Нет избранных плёнок',''));
  else for(const f of list)sel.append(new Option(f.name,String(f.id)));
  $('mgroup').replaceChildren(new Option('Избранные плёнки','favorites'))
 }else{
  for(const g of mGroups){const opt=document.createElement('optgroup');opt.label=g.name;for(const f of g.films)opt.append(new Option(f.name,String(f.id)));sel.append(opt)}
  $('mgroup').replaceChildren(...mGroups.map((g,i)=>new Option(g.name,String(i))))
 }
}
function renderEmptyFavorites(){
 $('film').value='';$('canstage').classList.add('favoritesEmpty');$('favoritesEmpty').hidden=false;
 $('shelfPosition').textContent='0 / 0';$('shelfHint').textContent='Нет избранных плёнок';
 $('filmname').textContent='Нет избранных плёнок';$('filmdesc').textContent='Нажми «Избранное» ещё раз и отметь нужные плёнки звёздочкой.';
 $('filmiso').textContent='—';$('filmprocess').textContent='—';
 updateFavoriteButtons(null);syncM()
}
function renderShelf(){
 if(!cam||!mGroups.length)return;
 const list=visibleFilms();
 if(!list.length){renderEmptyFavorites();return}
 let g=mGroups[mGroup];filmPos=Math.max(0,Math.min(filmPos,g.films.length-1));let f=g.films[filmPos];
 if(!list.includes(f)){f=list[0];for(let i=0;i<mGroups.length;i++){const n=mGroups[i].films.indexOf(f);if(n>=0){mGroup=i;filmPos=n;break}}}
 const pos=list.indexOf(f);
 $('canstage').classList.remove('favoritesEmpty');$('favoritesEmpty').hidden=true;
 $('shelfPosition').textContent=(pos+1)+' / '+list.length;$('shelfHint').textContent=favoritesOnly?'Листай избранные плёнки':'Листай все плёнки';
 $('film').value=String(f.id);$('mgroup').value=favoritesOnly?'favorites':String(mGroup);
 $('filmname').textContent=f.name;$('filmdesc').textContent=(descRU[f.key]||f.desc||'')+(f.extra?' · Художественная эмуляция':'');$('filmiso').textContent=f.iso;$('filmprocess').textContent=f.process;
 updateFavoriteButtons(f);updateShelfSample(f);
 const ptr=cam.ex.pros_can_pixels(list[pos-1]?.id??-1,f.id,list[pos+1]?.id??-1,+$('exposures').value),pp=cam.ex.pros_can_palette();
 let px=new Uint8Array(cam.memory.buffer,ptr,720*480),pal=new Uint32Array(cam.memory.buffer,pp,256),ctx=$('cans').getContext('2d'),im=ctx.createImageData(720,480);
 for(let i=0;i<px.length;i++){let c=pal[px[i]],j=i*4;im.data[j]=(c>>16)&255;im.data[j+1]=(c>>8)&255;im.data[j+2]=c&255;im.data[j+3]=px[i]===0?0:255}
 ctx.putImageData(im,0,0);shelfFeedback(f,catalog.indexOf(f))
}
function selectFilm(id){
 const f=catalog.find(x=>x.id===id);if(!f)return;
 // Restoring a saved roll must never substitute another film, even in favorites mode.
 if(favoritesOnly&&!favoriteKeys.has(f.key)){favoritesOnly=false;rebuildFilmOptions()}
 for(let i=0;i<mGroups.length;i++){let n=mGroups[i].films.indexOf(f);if(n>=0){mGroup=i;filmPos=n;renderShelf();return}}
}
$('favoriteFilter').onclick=()=>{
 if(!mReady||filmLocked())return;
 const previous=selectedFilm();
 if(!favoritesOnly)lastAllFilm=previous?.id??lastAllFilm;
 favoritesOnly=!favoritesOnly;rebuildFilmOptions();
 const list=visibleFilms(),next=list.includes(previous)?previous:(!favoritesOnly?list.find(f=>f.id===lastAllFilm)||list[0]:list[0]);
 if(next)selectFilm(next.id);else renderEmptyFavorites();syncM()
};
$('favoriteStar').onclick=()=>{
 const f=selectedFilm();if(!f)return;
 const old=favoriteFilms(),index=old.indexOf(f);
 if(favoriteKeys.has(f.key))favoriteKeys.delete(f.key);else favoriteKeys.add(f.key);
 try{localStorage.setItem(favoriteStorage,JSON.stringify([...favoriteKeys]))}catch(e){ms('Не удалось сохранить избранное: '+e.message)}
 if(favoritesOnly){
  // A loaded roll stays tied to its original film even when the star is removed.
  if(filmLocked()&&!favoriteKeys.has(f.key))favoritesOnly=false;
  rebuildFilmOptions();const list=visibleFilms(),next=list.includes(f)?f:list[Math.max(0,Math.min(index,list.length-1))];
  if(next)selectFilm(next.id);else renderEmptyFavorites()
 }else updateFavoriteButtons(f);
 syncM()
};
$('mgroup').onchange=()=>{if(favoritesOnly||filmLocked())return;mGroup=+$('mgroup').value;filmPos=0;renderShelf()};
$('film').onchange=()=>{if($('film').value!=='')selectFilm(+$('film').value)};$('exposures').onchange=renderShelf;
function moveFilm(delta){if(filmLocked())return;const list=visibleFilms(),i=list.indexOf(selectedFilm());if(!list.length||i<0)return;const next=Math.max(0,Math.min(list.length-1,i+delta));if(next!==i)selectFilm(list[next].id)}
let touch=null;$('canstage').addEventListener('pointerdown',e=>{if(e.target.closest('#sampleTools')){touch=null;return}touch={x:e.clientX,y:e.clientY};$('canstage').setPointerCapture(e.pointerId)});
$('canstage').addEventListener('pointerup',e=>{if(!touch)return;let dx=e.clientX-touch.x,dy=e.clientY-touch.y,r=$('canstage').getBoundingClientRect();touch=null;if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>30)return;if(Math.abs(dx)>25){moveFilm(dx<0?1:-1)}else{let x=(e.clientX-r.left)/r.width;if(x<.32)moveFilm(-1);else if(x>.68)moveFilm(1)}});

let sampleSource=null,sampleSerial=0,sampleWorker=null,sampleReady=false,samplePending=null,sampleInFlight=null,sampleTimer=0,sampleRequest=0,sampleDB=null,sampleURL=null,sampleCache=new Map(),sampleLoaded=false;
function openSampleDB(){if(!sampleDB)sampleDB=new Promise((ok,no)=>{let r=indexedDB.open('prosrochka-preview-photo',1);r.onupgradeneeded=()=>r.result.createObjectStore('photo');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});return sampleDB}
async function sampleOp(mode,fn){let db=await openSampleDB();return new Promise((ok,no)=>{let tx=db.transaction('photo',mode),q=fn(tx.objectStore('photo'));tx.oncomplete=()=>ok(q.result);tx.onerror=()=>no(tx.error||q.error);tx.onabort=()=>no(tx.error||Error('Не удалось сохранить пример'))})}
function sampleStatus(s){$('sampleProgress').hidden=!s;$('sampleProgress').textContent=s||''}
function releaseSampleURL(){if(sampleURL)URL.revokeObjectURL(sampleURL);sampleURL=null}
function stopSampleWorker(){clearTimeout(sampleTimer);sampleWorker?.terminate();sampleWorker=null;sampleReady=false;samplePending=null;sampleInFlight=null;sampleCache.clear();releaseSampleURL()}
function showCustomSample(blob,f){const im=$('shelfSample');releaseSampleURL();sampleURL=URL.createObjectURL(blob);im.dataset.film=f.key;im.dataset.source='custom';im.onload=()=>{if(im.dataset.source==='custom'&&im.dataset.film===f.key){im.style.visibility='visible';sampleStatus('Своё фото');$('shelfSampleError').hidden=true}};im.onerror=()=>{sampleStatus('Не удалось открыть пример')};im.src=sampleURL}
function scheduleCustom(f){if(!sampleSource)return;let im=$('shelfSample');$('sampleReset').hidden=false;let hit=sampleCache.get(f.id);if(hit){sampleCache.delete(f.id);sampleCache.set(f.id,hit);showCustomSample(hit,f);samplePending=null;return}im.dataset.film=f.key;im.dataset.source='custom-pending';sampleStatus('Проявка примера…');samplePending={kind:'render',id:++sampleRequest,film:f.id,serial:sampleSerial};clearTimeout(sampleTimer);sampleTimer=setTimeout(sendSample,90)}
function sendSample(){if(mode!=='m'||!sampleWorker||!sampleReady||sampleInFlight||!samplePending)return;let d=samplePending;samplePending=null;sampleInFlight=d;sampleWorker.postMessage(d)}
function bootSample(source){stopSampleWorker();sampleSource=source;const serial=++sampleSerial;sampleStatus('Подготовка своего фото…');$('sampleReset').hidden=false;
 try{let w=new Worker('./preview-worker.js?v=021',{type:'module'});sampleWorker=w;w.onerror=e=>{if(w!==sampleWorker)return;sampleInFlight=null;sampleReady=false;sampleStatus('Ошибка предпросмотра. Выбери фото повторно.')};w.onmessage=e=>{if(w!==sampleWorker||e.data.serial!==sampleSerial)return;let d=e.data;if(d.kind==='ready'){sampleReady=true;sendSample()}else if(d.kind==='image'){sampleInFlight=null;let blob=new Blob([d.bytes],{type:'image/jpeg'});sampleCache.set(d.film,blob);while(sampleCache.size>16)sampleCache.delete(sampleCache.keys().next().value);let f=selectedFilm();if(f?.id===d.film)showCustomSample(blob,f);sendSample()}else if(d.kind==='error'){sampleInFlight=null;sampleStatus('Ошибка: '+d.error);console.error('Preview worker:',d.error);sendSample()}};let copy=source.ppm.slice(0);w.postMessage({kind:'source',serial,ppm:copy,w:source.w,h:source.h},[copy]);let f=selectedFilm();if(f)scheduleCustom(f)}catch(e){sampleStatus('Не удалось открыть обработчик примера')}
}
async function sampleFromFile(file){let url=URL.createObjectURL(file);try{let im=new Image();im.src=url;await im.decode();let [w,h]=fitSize(im.naturalWidth,im.naturalHeight,im.naturalWidth/im.naturalHeight,800,640000);if(w<32||h<32)throw Error('Фото слишком узкое');let c=document.createElement('canvas');c.width=w;c.height=h;let g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(im,0,0,w,h);let px=g.getImageData(0,0,w,h).data,head=new TextEncoder().encode('P6\n'+w+' '+h+'\n255\n'),out=new Uint8Array(head.length+w*h*3);out.set(head);for(let i=0,k=head.length;i<px.length;i+=4){out[k++]=px[i];out[k++]=px[i+1];out[k++]=px[i+2]}c.width=c.height=1;return {ppm:out.buffer,w,h}}finally{URL.revokeObjectURL(url)}}
$('sampleChoose').onclick=()=>$('sampleFile').click();
$('sampleFile').onchange=async()=>{let file=$('sampleFile').files?.[0];$('sampleFile').value='';if(!file)return;$('sampleChoose').disabled=true;sampleStatus('Загрузка фото…');try{let source=await sampleFromFile(file);await sampleOp('readwrite',s=>s.put(source,'source'));bootSample(source)}catch(e){sampleStatus('Не удалось загрузить фото: '+e.message)}finally{$('sampleChoose').disabled=false}};
$('sampleReset').onclick=async()=>{try{await sampleOp('readwrite',s=>s.delete('source'));sampleSource=null;sampleSerial++;stopSampleWorker();$('sampleReset').hidden=true;sampleStatus('');let f=selectedFilm();if(f){$('shelfSample').dataset.film='';updateShelfSample(f)}}catch(e){sampleStatus(e.message)}};
async function restoreSample(){if(sampleLoaded)return;sampleLoaded=true;try{let s=await sampleOp('readonly',x=>x.get('source'));if(s?.ppm)bootSample(s)}catch(e){sampleStatus('Своё фото недоступно')}}

function updateShelfSample(f){
 if(sampleSource){scheduleCustom(f);return}
 $('shelfSample').dataset.source='original';
 const im=$('shelfSample'),error=$('shelfSampleError'),path='./engines/mfilm/fos/films/'+encodeURIComponent(f.key)+'.jpg';
 if(im.dataset.film===f.key&&im.getAttribute('src')===path)return;
 im.dataset.film=f.key;error.hidden=true;
 im.onerror=()=>{if(im.dataset.film===f.key){im.style.visibility='hidden';error.hidden=false}};
 im.onload=()=>{if(im.dataset.film===f.key){im.style.visibility='visible';error.hidden=true;if(motionOn()){try{im.getAnimations().forEach(a=>a.cancel());im.animate([{opacity:.55},{opacity:1}],{duration:160,easing:'ease-out'})}catch(e){}}}};
 im.style.visibility='hidden';im.src=path;let list=visibleFilms(),pos=list.indexOf(f);for(let n of [list[pos-1],list[pos+1]])if(n){let pre=new Image();pre.src='./engines/mfilm/fos/films/'+encodeURIComponent(n.key)+'.jpg'}
}
$('canstage').addEventListener('pointercancel',()=>{touch=null});
function closeSettings(){$('settingsSheet').hidden=true}
$('settingsClose').onclick=closeSettings;$('settingsDone').onclick=closeSettings;
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('photoSheet').hidden)closePhoto();else{closeSettings()}}});
function ratio(){let a=format.split(':').map(Number);return portrait?a[1]/a[0]:a[0]/a[1]}
function frameLayout(){let p=$('mview'),b=$('framebox'),r=ratio(),w=Math.min(p.clientWidth,Math.max(1,p.clientHeight)*r);if(w>0){b.style.width=w+'px';b.style.height=(w/r)+'px'}}
new ResizeObserver(frameLayout).observe($('mview'));
function cover(ctx,v,x,y,w,h){const q=zoomCrop(v.videoWidth,v.videoHeight,w/h,cameraZoom[v.id]||1);ctx.drawImage(v,q.x,q.y,q.w,q.h,x,y,w,h)}
function paintM(ctx,w,h){ctx.fillStyle='#111';ctx.fillRect(0,0,w,h);let v=$('mvideo');if(streamVideo!==v||!v.videoWidth)return;let target=ratio(),base=w/h,ww=w,hh=h;if(target>base)hh=w/target;else ww=h*target;cover(ctx,v,(w-ww)/2,(h-hh)/2,ww,hh)}
function screenM(s){mScreen=s;document.body.classList.toggle('mshoot',s==='camera'&&mode==='m');$('mpanel').scrollTop=0;$('msetup').hidden=s!=='setup';$('mcamera').hidden=s!=='camera';$('mdevelopview').hidden=s!=='develop';if(s!=='camera')stopCamera();if(s==='camera'){toggleCameraControls(false);$('mdials').hidden=true;$('output').hidden=true;requestAnimationFrame(frameLayout)}else $('output').hidden=false;syncM()}
async function initM(){if(cam)return cam;if(mLoading)return mLoading;ms('Загрузка M-FILM…');mLoading=(async()=>{try{let [mods,groups]=await Promise.all([Promise.all([import('./engines/mfilm/js/camera.js'),import('./engines/mfilm/js/liveview.js')]),fetch('./engines/mfilm/fos/films.json').then(r=>r.json())]);let [{Camera},{LiveView}]=mods,lv=new LiveView($('lv'));lv.paint=paintM;let c=new Camera($('fos'),lv);c.prosPaused=mode!=='m';c.addEventListener('crash',e=>{if(isolatedDevelop)return;mDeveloping=false;$('busyfilm').hidden=true;screenM('setup');ms('Ошибка M-Film: '+(e.detail?.message||e.detail));syncM()});c.addEventListener('loaded',()=>{ms('Катушка заряжена');syncM()});c.addEventListener('shot',()=>syncM());c.addEventListener('finished',()=>{ms('Катушка отснята');syncM()});c.addEventListener('developing',e=>{if(isolatedDevelop)return;if(e.detail.a){mDeveloping=true;$('busyfilm').hidden=false;ms('Проявка…')}else{mDeveloping=false;$('busyfilm').hidden=true;ms('Проявка завершена');setTimeout(async()=>{if(c.ui){c.half(true);setTimeout(()=>c.half(false),100)}screenM('setup');await archiveDeveloped();syncM()},300)}syncM()});await c.start({name:'iPhone',dslr:false});if(!c.ex.pros_can_pixels||!c.ex.pros_frame_start||!c.ex.pros_restore_roll||!c.ex.pros_frame_iso||!c.ex.pros_frame_preview)throw Error('Не установлена версия с проявкой высокого разрешения');let keys=new Map();for(let i=0;i<c.ex.pros_film_count();i++)keys.set(c.cstr(c.ex.pros_film_key(i)),i);let sel=$('film');sel.replaceChildren();let seen=new Set();for(let group of groups){let list=[],g=document.createElement('optgroup');g.label=shelfName(group.shelf);for(let f of group.films){if(seen.has(f.key)||!keys.has(f.key))continue;seen.add(f.key);let item={...f,id:keys.get(f.key)};catalog.push(item);list.push(item);g.append(new Option(f.name,String(item.id)))}if(list.length){sel.append(g);mGroups.push({name:g.label,films:list})}}$('mgroup').replaceChildren(...mGroups.map((g,i)=>new Option(g.name,String(i))));if(!catalog.length)throw Error('Каталог пуст');cam=c;cam.prosPaused=mode!=='m';window.prosCamera=c;mReady=true;renderShelf();restoreSample();refreshDraftCount();ms('Выбери плёнку и настройки');syncM();return c}catch(e){ms('M-Film: '+e.message);return null}finally{mLoading=null}})();return mLoading}
function syncM(){let r=cam?.roll,active=!!r,hasShots=!!r?.shot||!!activeDraft?.frames?.length;let ready=mReady&&!mDeveloping&&!rollSwitching&&!cam?.busy&&!cam?.ui&&!cam?.firing;let selected=catalog.find(f=>f.key===r?.film);$('mfilmHud').textContent=selected?.name||'Плёнка не заряжена';$('mcount').textContent=(r?.shot||0)+' / '+(r?.exposures||0);$('rollPreviewCount').textContent=(r?.shot||0)+'/'+(r?.exposures||0);$('mend').title='Завершить катушку · '+$('mcount').textContent;$('film').disabled=mDeveloping||hasShots||(favoritesOnly&&!favoriteFilms().length);$('exposures').disabled=mDeveloping||hasShots;$('mgroup').disabled=mDeveloping||hasShots||favoritesOnly;$('mstart').disabled=!ready||(!hasShots&&!selectedFilm())||!!(r&&r.shot>=r.exposures);updateFavoriteButtons(selectedFilm());$('mstart').textContent=hasShots?'Продолжить съёмку':'Начать съёмку';$('meterStatus').textContent=r&&r.shot>=r.exposures?'КОНЕЦ':cam?.firing?'КАДР':'ГОТОВ';$('shoot').disabled=!ready||!active||r.shot>=r.exposures||!stream||streamVideo!==$('mvideo')||!$('mvideo').videoWidth||shotQueue.length>=3||!!shotError;$('develop').disabled=!ready||!hasShots;$('mend').disabled=!ready||!hasShots;$('rollPreview').disabled=!ready||!hasShots;$('mback').disabled=!ready;$('draftsOpen').disabled=mDeveloping||rollSwitching;$('mflip').disabled=!ready;$('mCameraSettings').disabled=!ready;$('msettings').disabled=mDeveloping;$('z').disabled=false}
async function loadRoll(){try{navigator.storage?.persist?.().catch(()=>{})}catch(e){}if(!cam||mDeveloping||rollSwitching)return false;let f=selectedFilm();if(!f)return false;rollSwitching=true;syncM();try{let draft={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),key:f.key,name:f.name,date:Date.now(),exposures:+$('exposures').value,frames:[],photos:[],quality:+$('msize').value,stamp:$('mstamp').checked};await draftOp('readwrite',s=>s.put(draft));let ok=cam.ex.pros_load(f.id,draft.exposures);if(!ok){await draftOp('readwrite',s=>s.delete(draft.id));throw Error('Не удалось зарядить катушку')}activeDraft=draft;playFX('load');setISO(stockISO());activeDraft.iso=virtualISO;pendingFrames=draft.frames;developRecord=null;rollName=f.name;ms('Катушка заряжена · '+f.name);return true}catch(e){ms('Катушка: '+e.message);return false}finally{rollSwitching=false;syncM();refreshDraftCount()}}

function capabilities(){let t=stream?.getVideoTracks()[0],caps=t?.getCapabilities?.()||{},settings=t?.getSettings?.()||{};for(let [id,key,out] of [['shDial','exposureTime','shValue']]){let el=$(id),r=caps[key],v=settings[key];let enabled=!!(r&&typeof r.min==='number'&&r.max>r.min);el.disabled=!enabled;if(enabled){el.min=r.min;el.max=r.max;el.step=r.step||((r.max-r.min)/100);el.value=Number.isFinite(v)?v:r.min}$(out).textContent=enabled?String(+el.value):'Авто';$(key==='iso'?'isoRead':'shRead').textContent=enabled?String(+el.value):key==='iso'?'ISO '+(selectedFilm()?.iso||'АВТО'):'АВТО'}$('torch').hidden=!caps.torch;$('torch').setAttribute('aria-pressed','false');$('nativeNote').textContent=$('shDial').disabled?'Выдержка автоматическая. ISO, диафрагма и EV — параметры виртуальной камеры.':'Выдержка управляет камерой; ISO, диафрагма и EV — параметры виртуальной камеры.';updateIsoRead()}
async function setNative(key,el,out){let t=stream?.getVideoTracks()[0];if(!t||el.disabled)return;try{let v=+el.value;await t.applyConstraints({advanced:[{[key]:v}]});let actual=t.getSettings?.()[key];$(out).textContent=Number.isFinite(actual)?String(Math.round(actual*1000)/1000):'Авто';$(key==='iso'?'isoRead':'shRead').textContent=$(out).textContent}catch(e){$(out).textContent='Авто'}}
const isoValues=[8,10,12,13,16,20,25,32,40,50,64,80,100,125,160,200,250,320,400,500,640,800,1000,1250,1600,2000,2500,3200,4000,5000,6400,8000,10000,12800];
let virtualISO=200;
function stockISO(){let f=catalog.find(x=>x.key===cam?.roll?.film)||selectedFilm();let v=String(f?.iso||'200');if(/100[–-]400/.test(v))return 200;return Math.max(8,Number.parseInt(v)||200)}
function isoIndex(v){let best=0;for(let i=1;i<isoValues.length;i++)if(Math.abs(Math.log2(isoValues[i]/v))<Math.abs(Math.log2(isoValues[best]/v)))best=i;return best}
function updateIsoRead(){$('isoDial').max=String(isoValues.length-1);$('isoDial').disabled=false;$('isoDial').value=String(isoIndex(virtualISO));$('isoValue').textContent=String(virtualISO);$('isoRead').textContent='ISO '+virtualISO}
function setISO(v){let next=isoValues[isoIndex(v)];if(next!==virtualISO)playFX('tick');virtualISO=next;updateIsoRead();adjustMeter()}
function isoStops(){return Math.max(-3,Math.min(3,Math.log2(virtualISO/stockISO())))}
function isoGrain(){return Math.pow(2,Math.max(-2,Math.min(3,Math.log2(virtualISO/stockISO())))*.28)}
$('isoDial').oninput=()=>setISO(isoValues[+$('isoDial').value]);$('isoDown').onclick=()=>setISO(isoValues[Math.max(0,isoIndex(virtualISO)-1)]);$('isoUp').onclick=()=>setISO(isoValues[Math.min(isoValues.length-1,isoIndex(virtualISO)+1)]);$('isoBoxSpeed').onclick=()=>setISO(stockISO());$('shDial').onchange=()=>setNative('exposureTime',$('shDial'),'shValue');
const fstops=[.95,1,1.1,1.2,1.4,1.6,1.8,2,2.2,2.5,2.8,3.2,3.5,4,4.5,5,5.6,6.3,7.1,8,9,10,11,13,14,16,18,20,22];
function effectiveEV(){return Math.max(-4,Math.min(4,+$('evDial').value+2*Math.log2(4.5/fstops[+$('fDial').value])))}
function adjustMeter(){updateIsoRead();let i=+$('fDial').value,n=+$('evDial').value,f=fstops[i];$('fRead').textContent='f'+f;$('fValue').textContent=String(f);$('fmarker').style.top=(5+(28-i)/22*90)+'%';$('fscale').setAttribute('aria-valuenow',String(f));$('evValue').textContent=(n>0?'+':'')+(Math.round(n*10)/10)+' EV';$('evRead').textContent=$('evValue').textContent;$('mvideo').style.filter='brightness('+Math.pow(2,Math.max(-4,Math.min(4,effectiveEV()+isoStops())))+')'}
$('fscale').querySelector('.scaleMarks').replaceChildren(...[22,16,11,8,5.6,4,2.8,2,1.8].map(v=>{let e=document.createElement('span');e.textContent=v;return e}));
function scalePointer(e){let r=$('fscale').getBoundingClientRect(),p=Math.min(1,Math.max(0,(e.clientY-r.top-5)/(r.height-10)));$('fDial').value=String(Math.round(28-p*22));adjustMeter();playFX('tick')}
$('fscale').onpointerdown=e=>{$('fscale').setPointerCapture(e.pointerId);scalePointer(e)};$('fscale').onpointermove=e=>{if($('fscale').hasPointerCapture(e.pointerId))scalePointer(e)};
$('fscale').onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();$('fDial').value=String(Math.max(6,Math.min(28,+$('fDial').value+(e.key==='ArrowUp'?1:-1))));adjustMeter()}};
$('fDial').oninput=()=>{adjustMeter();playFX('tick')};$('evDial').oninput=()=>{adjustMeter();playFX('tick')};adjustMeter();
function dialPanel(id){let visible=!$(id).hidden&&!$('mdials').hidden;for(let x of ['isoBox','shBox','fBox','evBox'])$(x).hidden=x!==id||visible;$('mdials').hidden=visible}
for(let [read,box] of [['shRead','shBox'],['fRead','fBox'],['isoRead','isoBox'],['evRead','evBox']])$(read).onclick=()=>dialPanel(box);
async function openMCamera(){if(mode!=='m')return;screenM('camera');$('mretry').hidden=true;let ok=await startCamera($('mvideo'),ms);if(mode==='m'&&mScreen==='camera'){$('mretry').hidden=ok;if(ok){capabilities();frameLayout()}syncM()}}
$('mstart').onclick=async()=>{prepareFX();if(activeDraft?.photos?.length){askDevelop();return}if(!activeDraft&&!await loadRoll())return;openMCamera()};$('mback').onclick=()=>{if(cam?.firing||rollSwitching)return;if(activeDraft&&(activeDraft.frames.length||shotQueue.length)){askDevelop();return}leaveEmptyRoll()};
$('mretry').onclick=openMCamera;$('mflip').onclick=()=>{setCameraZoom('mvideo',1);facing=facing==='environment'?'user':'environment';openMCamera()};
$('formats').onclick=e=>{let b=e.target.closest('button[data-format]');if(!b)return;format=b.dataset.format;for(let x of $('formats').children)x.classList.toggle('active',x===b);frameLayout()};
$('morientation').onclick=()=>{portrait=!portrait;$('morientation').textContent=portrait?'▯':'▭';frameLayout()};
let pendingFrames=[],developRecord=null,activeRawWorker=null,activeDraft=null,rollSwitching=false,stopDevelop=false,isolatedDevelop=false;
function fitSize(w,h,r,maxEdge,maxPixels){let cw=w,ch=h;if(w/h>r)cw=h*r;else ch=w/r;let s=Math.min(1,maxEdge/Math.max(cw,ch),Math.sqrt(maxPixels/(cw*ch)));return [Math.max(2,Math.floor(cw*s/2)*2),Math.max(2,Math.floor(ch*s/2)*2)]}
function paintPhoto(c,src,sw,sh){let w=c.width,h=c.height,k=Math.max(w/sw,h/sh),dw=sw*k,dh=sh*k;c.getContext('2d',{alpha:false}).drawImage(src,(w-dw)/2,(h-dh)/2,dw,dh)}
// Capture the current video frame synchronously; encode and persist separately.
let shotQueue=[],shotDrain=null,shotError='',flashTimer=0;
function captureM(){const v=$('mvideo'),sw=v.videoWidth,sh=v.videoHeight;if(!sw||!sh)throw Error('Камера ещё не готова');let dims=fitSize(sw,sh,ratio(),4032,12192768),c=document.createElement('canvas');c.width=dims[0];c.height=dims[1];let q=zoomCrop(sw,sh,c.width/c.height,cameraZoom.mvideo);c.getContext('2d',{alpha:false}).drawImage(v,q.x,q.y,q.w,q.h,0,0,c.width,c.height);return {canvas:c,w:dims[0],h:dims[1],zoom:cameraZoom.mvideo,method:'моментальный кадр видеопотока'}}
function localWhen(t){let d=new Date(t),pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())}
function encodeShot(c){return new Promise((ok,no)=>{try{c.toBlob(b=>b?ok(b):no(Error('Не удалось закодировать кадр')),'image/jpeg',.98)}catch(e){no(e)}})}
function drainShots(){if(shotDrain)return shotDrain;shotError='';shotDrain=(async()=>{try{while(shotQueue.length){let q=shotQueue[0];if(!activeDraft||activeDraft.id!==q.id)throw Error('Катушка изменилась');if(!q.frame.blob){q.frame.blob=await encodeShot(q.canvas);q.canvas.width=q.canvas.height=1;q.canvas=null}let next={...activeDraft,frames:[...activeDraft.frames,q.frame],iso:q.frame.iso,quality:q.quality,stamp:q.stamp};await draftOp('readwrite',s=>s.put(next));activeDraft=next;pendingFrames=next.frames;shotQueue.shift();ms(shotQueue.length?'Запись · '+shotQueue.length+' кадр(ов)':'Кадр сохранён · '+q.frame.w+' × '+q.frame.h);syncM()}}catch(e){shotError=e.message;ms('Запись остановлена: '+shotError+' · нажми счётчик для повтора')}finally{shotDrain=null;syncM()}})();return shotDrain}
async function flushShots(){if(shotQueue.length){await drainShots();if(shotQueue.length)throw Error(shotError||'Кадры ещё записываются')}}
$('shoot').onclick=()=>{if(!cam||!activeDraft||!stream||streamVideo!==$('mvideo')||!$('mvideo').videoWidth||mDeveloping||rollSwitching||cam.firing||shotQueue.length>=3||shotError)return;let n=cam.ex.web_shot_begin();if(!n)return;cam.firing=true;try{let start=performance.now(),f=captureM(),aperture=+$('fDial').value;cam.ex.pros_option(3,aperture);let frame={w:f.w,h:f.h,method:f.method,zoom:f.zoom,n,frame:cam.roll.shot+1,ev:effectiveEV(),iso:virtualISO,isoEV:isoStops(),isoGrain:isoGrain(),aperture,when:localWhen(Date.now())};shotQueue.push({id:activeDraft.id,frame,canvas:f.canvas,quality:+$('msize').value,stamp:$('mstamp').checked});cam.ex.web_shot_end();shotFeedback();ms('Снято · '+cam.roll.shot+' / '+cam.roll.exposures);window.prosCaptureMs=performance.now()-start;setTimeout(drainShots,0);if(cam.roll.shot>=cam.roll.exposures)askDevelop(true)}catch(e){ms('Ошибка съёмки: '+e.message)}finally{cam.firing=false;syncM()}};
window.addEventListener('beforeunload',e=>{if(shotQueue.length||mDeveloping){e.preventDefault();e.returnValue=''}});
async function ppmFor(f,quality,edgeLimit=0){let limit=edgeLimit||(quality===2?4032:quality===1?2592:1280);let u=URL.createObjectURL(await mediaBlob(f));try{let im=new Image();im.src=u;await im.decode();let [w,h]=fitSize(im.naturalWidth,im.naturalHeight,f.w/f.h,limit,12192768),c=document.createElement('canvas');c.width=w;c.height=h;paintPhoto(c,im,im.naturalWidth,im.naturalHeight);let p=c.getContext('2d').getImageData(0,0,w,h).data,head=new TextEncoder().encode('P6\n'+w+' '+h+'\n255\n'),out=new Uint8Array(head.length+w*h*3);out.set(head);for(let i=0,j=head.length;i<p.length;i+=4){out[j++]=p[i];out[j++]=p[i+1];out[j++]=p[i+2]}c.width=c.height=1;return {bytes:out,w,h}}finally{URL.revokeObjectURL(u)}}
async function rawFor(f,quality,edgeLimit=0){let p=await ppmFor(f,quality,edgeLimit);let w=p.w,h=p.h;let raw=await new Promise((ok,no)=>{const worker=new Worker('./raw-worker.js?v=030',{type:'module'});activeRawWorker=worker;let timer=setTimeout(()=>done(Error('Не удалось создать негатив')),180000);function done(error,bytes){clearTimeout(timer);worker.terminate();activeRawWorker=null;error?no(error):ok(bytes)}worker.onerror=e=>done(Error(e.message||'Ошибка виртуального негатива'));worker.onmessage=e=>e.data.error?done(Error(e.data.error)):done(null,new Uint8Array(e.data.bytes));worker.postMessage({bytes:p.bytes.buffer,w,h,ev:f.ev,n:f.n},[p.bytes.buffer])});return {raw,w,h}}
// Read JPEG dimensions without decoding a full-size bitmap in the main page.
function jpegSize(bytes){let a=new Uint8Array(bytes);for(let i=2;i+8<a.length;){if(a[i++]!==255)break;while(a[i]===255)i++;let m=a[i++];if(m===0xd9||m===0xda)break;if(m===1||(m>=0xd0&&m<=0xd7))continue;let len=(a[i]<<8)|a[i+1];if(len<2||i+len>a.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m))return {h:(a[i+3]<<8)|a[i+4],w:(a[i+5]<<8)|a[i+6]};i+=len}return {}}
async function developOne(f,film,quality,stamp,position,total,edgeLimit){
 beginLab(position,total);let {raw,w,h}=await rawFor(f,quality,edgeLimit);
 const bytes=await new Promise((ok,no)=>{
  let worker,settled=false,timer;function done(error,value){if(settled)return;settled=true;clearTimeout(timer);worker?.terminate();error?no(error):ok(value)}
  try{worker=new Worker('./develop-worker.js?v=030',{type:'module'});timer=setTimeout(()=>done(Error('Проявка кадра не завершилась')),120000);
   worker.onerror=e=>done(Error(e.message||'Процесс проявки остановился'));
   worker.onmessage=e=>{let d=e.data;if(d.kind==='progress'){clearTimeout(timer);timer=setTimeout(()=>done(Error('Проявка кадра остановилась')),90000);$('devProgress').textContent=position+' / '+total+' · '+Math.floor(d.progress/10)+'% · '+w+' × '+h;updateLab(d.progress,d.preview)}else if(d.kind==='error')done(Error(d.error));else if(d.kind==='done')done(null,d.bytes)};
   const buffer=raw.buffer;worker.postMessage({raw:buffer,film,n:f.n,frame:f.frame,when:f.when,aperture:f.aperture,isoEV:f.isoEV,isoGrain:f.isoGrain,stamp,preview:fxPrefs.lab},[buffer]);raw=null
  }catch(e){done(e)}
 });
 let blob=new Blob([bytes],{type:'image/jpeg'});return {name:'IMG_'+String(f.n).padStart(4,'0')+'.jpg',blob,sourceW:w,sourceH:h,iso:f.iso??null,...jpegSize(bytes)}
}
function canvasBlob(c,type='image/jpeg',quality=.96){return new Promise((ok,no)=>{try{c.toBlob(b=>b?.size?ok(b):no(Error('Не удалось создать отпечаток')),type,quality)}catch(e){no(e)}})}
async function whitePrint(p,filmName){
 const blob=await mediaBlob(p),url=URL.createObjectURL(blob),c=document.createElement('canvas');
 try{
  let im=new Image();im.src=url;await im.decode();
  const w=im.naturalWidth,h=im.naturalHeight,mx=Math.round(w*.30),my=Math.round(h*.30);
  c.width=w+2*mx;c.height=h+2*my;
  const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
  // Hairline black perimeter outside the image: no crop, no alteration of its pixels.
  const line=Math.max(2,Math.round(Math.min(w,h)*.0025));
  ctx.fillStyle='#000';ctx.fillRect(mx-line,my-line,w+2*line,h+2*line);
  ctx.drawImage(im,mx,my,w,h);
  ctx.fillStyle='#111';ctx.textAlign='center';ctx.textBaseline='middle';
  let size=Math.max(10,Math.round(Math.min(w*.045,my*.24)));ctx.font='500 '+size+'px system-ui, sans-serif';
  while(ctx.measureText(filmName).width>w&&size>8){size--;ctx.font='500 '+size+'px system-ui, sans-serif'}
  ctx.fillText(filmName,c.width/2,my+h+my/2,w);
  return {name:p.name.replace(/\.jpe?g$/i,'')+'_white.jpg',blob:await canvasBlob(c),w:c.width,h:c.height,marginX:mx,marginY:my,outlinePx:line,iso:p.iso??null}
 }finally{URL.revokeObjectURL(url);c.width=c.height=1}
}
async function canisterPNG(film,exposures,name){
 const ptr=cam.ex.pros_can_pixels(-1,film,-1,exposures),pp=cam.ex.pros_can_palette(),px=new Uint8Array(cam.memory.buffer,ptr,720*480),pal=new Uint32Array(cam.memory.buffer,pp,256);
 let x0=720,y0=480,x1=-1,y1=-1;
 for(let y=0;y<480;y++)for(let x=0;x<720;x++)if(px[y*720+x]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 if(x1<x0||y1<y0)throw Error('Не удалось создать изображение катушки');
 const c=document.createElement('canvas');c.width=x1-x0+3;c.height=y1-y0+3;const g=c.getContext('2d'),im=g.createImageData(c.width,c.height);
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let v=px[y*720+x];if(!v)continue;let k=((y-y0+1)*c.width+x-x0+1)*4,p=pal[v];im.data[k]=(p>>>16)&255;im.data[k+1]=(p>>>8)&255;im.data[k+2]=p&255;im.data[k+3]=255}
 g.putImageData(im,0,0);try{return {name:name.replace(/[^\p{L}\p{N} _-]/gu,'').trim()+'_canister.png',mime:'image/png',blob:await canvasBlob(c,'image/png'),w:c.width,h:c.height}}finally{c.width=c.height=1}
}
async function ensurePrintVariants(draft,film){
 for(let i=0;i<draft.photos.length;i++){
  if(hasMedia(draft.photos[i].framed))continue;
  $('devProgress').textContent='Белая рамка · '+(i+1)+' / '+draft.frames.length;
  const p=draft.photos[i],framed=await whitePrint(p,draft.name),photos=draft.photos.slice();
  photos[i]={...p,framed};const next={...draft,photos};await draftOp('readwrite',s=>s.put(next));activeDraft=draft=next;
 }
 if(!hasMedia(draft.canister)){
  const next={...draft,canister:await canisterPNG(film.id,draft.exposures,draft.name)};await draftOp('readwrite',s=>s.put(next));activeDraft=draft=next
 }
 return draft
}
async function developRoll(){
 if(!cam||!activeDraft||(!activeDraft.frames.length&&!shotQueue.length)||mDeveloping||rollSwitching||cam.firing)return false;
 rollSwitching=true;syncM();
 try{await flushShots()}catch(e){ms('Не удалось записать кадры: '+e.message);$('rollActionsInfo').textContent=e.message;rollSwitching=false;syncM();return false}
 let draft=activeDraft,f=catalog.find(x=>x.key===draft.key);if(!f){rollSwitching=false;syncM();ms('Не найдена плёнка');return false}
 const quality=draft.photos.length?draft.quality:+$('msize').value,stamp=draft.photos.length?draft.stamp:$('mstamp').checked;
 let success=false,paused=false,failure='',reduced=0;
 try{
  // Do not enter the lab until all source frames are committed to IndexedDB.
  draft={...draft,quality,stamp,developing:true,updated:Date.now()};
  await draftOp('readwrite',s=>s.put(draft));
  let saved=await draftOp('readonly',s=>s.get(draft.id));
  if(!saved||saved.frames.length!==draft.frames.length||saved.frames.some(x=>!hasMedia(x)))throw Error('Не удалось проверить сохранённые исходники');
  activeDraft=draft=saved;stopDevelop=false;isolatedDevelop=true;mDeveloping=true;rollSwitching=false;stopSampleWorker();
  prepareFX();playFX('rewind');hideRollActions();screenM('develop');$('busyfilm').hidden=false;$('devPause').disabled=false;$('devPause').textContent='Остановить после кадра';syncM();
  for(let i=draft.photos.length;i<draft.frames.length;i++){
   if(stopDevelop){paused=true;break}
   $('devProgress').textContent=(i+1)+' / '+draft.frames.length+' · создание негатива';
   const frame=draft.frames[i],requested=[1280,2592,4032][quality]||4032;
   const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
   const initial=Math.min(requested,ios?2048:4032,Math.max(frame.w||4032,frame.h||4032));
   let first=initial;
   if(draft.attempt?.index===i&&draft.attempt.edge>0)first=Math.min(first,draft.attempt.edge>1280?1280:Math.min(draft.attempt.edge,960));
   const limits=[...new Set([first,Math.min(first,1280),Math.min(first,960),Math.min(first,640)])];if(limits.length===1)limits.push(first);
   let p=null,lastError='';
   for(const edge of limits){
    let attempt={...draft,attempt:{index:i,edge},updated:Date.now()};
    await draftOp('readwrite',s=>s.put(attempt));activeDraft=draft=attempt;
    $('devProgress').textContent=(i+1)+' / '+draft.frames.length+' · проявка до '+edge+' px';
    try{p=await developOne(frame,f.id,quality,stamp,i+1,draft.frames.length,edge);break}
    catch(e){lastError=e.message||String(e);console.warn('Native film attempt',edge,lastError);$('devProgress').textContent='Повтор проявки · '+lastError;await sleep(150)}
   }
   if(!p)throw Error('Кадр '+(i+1)+': '+lastError+'. Исходник сохранён.');
   if(Math.max(p.sourceW,p.sourceH)<Math.min(requested,Math.max(frame.w,frame.h))-2)reduced++;
   let next={...draft,attempt:null,lastError:null,photos:[...draft.photos,p],updated:Date.now()};
   // Commit first, only then show the frame or advance to the next one.
   await draftOp('readwrite',s=>s.put(next));activeDraft=draft=next;
   if(Math.max(p.sourceW,p.sourceH)<=1280)labPrint(p.blob);else{$('labPhase').textContent='Кадр сохранён';$('labFill').style.width='100%'}$('devProgress').textContent='Сохранено '+draft.photos.length+' / '+draft.frames.length+' кадров';
   if(stopDevelop&&draft.photos.length<draft.frames.length){paused=true;break}
   await sleep(30);
  }
  if(paused){draft={...draft,developing:false};await draftOp('readwrite',s=>s.put(draft));activeDraft=draft;return false}
  if(draft.photos.length!==draft.frames.length||draft.photos.some(p=>!hasMedia(p)))throw Error('Не все кадры готовы');
  draft=await ensurePrintVariants(draft,f);
  const record={id:draft.id,key:draft.key,name:draft.name,date:draft.date,photos:draft.photos,canister:draft.canister};
  await finalizeDraft(record);
  // Native UI cleanup must never convert a successful durable archive into a failed roll.
  success=true;activeDraft=null;pendingFrames=[];developRecord=null;
  try{cam.ex.pros_finish_roll()}catch(e){console.warn('Native roll cleanup',e)}
  return true
 }catch(e){paused=true;failure=e.message||String(e);ms('Проявка остановлена: '+failure);$('devProgress').textContent=failure;return false}
 finally{
  mDeveloping=false;isolatedDevelop=false;rollSwitching=false;$('busyfilm').hidden=true;clearLab();
  if(!success&&activeDraft){try{let d={...activeDraft,developing:false,lastError:failure||null,updated:Date.now()};await draftOp('readwrite',s=>s.put(d));activeDraft=d}catch(e){console.warn('Checkpoint remains in storage',e)}}
  screenM('setup');syncM();await refreshDraftCount();
  if(sampleSource)bootSample(sampleSource);
  if(success){ms('Проявлено '+draft.photos.length+' кадр(ов)'+(reduced?' · '+reduced+' в безопасном разрешении':''));await showArchive(draft.id)}
  else{ms(failure?'Проявка: '+failure:'Проявка приостановлена. Можно продолжить.');await showDrafts()}
 }
}
$('devPause').onclick=()=>{stopDevelop=true;$('devPause').disabled=true;$('devPause').textContent='Сохраняю текущий кадр…'};
function hideRollActions(){$('rollActions').hidden=true}
function askDevelop(force=false){if(!activeDraft||(!activeDraft.frames.length&&!shotQueue.length)||mDeveloping||rollSwitching||(!force&&cam?.firing))return;$('rollActionsInfo').textContent=activeDraft.name+' · '+(activeDraft.frames.length+shotQueue.length)+' / '+activeDraft.exposures+' кадров'+(shotQueue.length?' · ещё записываются '+shotQueue.length:'');$('rollActions').hidden=false}
$('develop').onclick=()=>askDevelop();$('mend').onclick=()=>askDevelop();$('rollPreview').onclick=()=>{if(shotError)drainShots();else askDevelop()};$('rollCancel').onclick=hideRollActions;$('rollDevelopNow').onclick=()=>developRoll();$('rollPause').onclick=()=>pauseActive();window.prosDevelop=developRoll;
function toggleCameraControls(on=!$('cameraControls').hidden?false:true){$('cameraControls').hidden=!on;$('mCameraSettings').setAttribute('aria-expanded',String(on));if(!on)$('mdials').hidden=true}
$('mCameraSettings').onclick=()=>toggleCameraControls();$('mCameraDone').onclick=()=>toggleCameraControls(false);
$('gridToggle').onclick=()=>{let on=$('cameraGrid').hidden;$('cameraGrid').hidden=!on;$('gridToggle').setAttribute('aria-pressed',String(on))};
$('torch').onclick=async()=>{let track=stream?.getVideoTracks()[0];if(!track?.getCapabilities?.().torch)return;let on=$('torch').getAttribute('aria-pressed')!=='true';try{await track.applyConstraints({advanced:[{torch:on}]});$('torch').setAttribute('aria-pressed',String(!!track.getSettings?.().torch))}catch(e){ms('Фонарик недоступен')}};
$('msettings').onclick=()=>{prepareFX();$('settingsSheet').hidden=false};$('mhud').onchange=()=>{$('cameraHud').dataset.style=$('mhud').value;cam?.ex.pros_option(2,+$('mhud').value)};
$('framebox').addEventListener('pointerup',e=>{if(!stream||mDeveloping)return;let r=$('framebox').getBoundingClientRect(),f=$('focus');f.style.left=(e.clientX-r.left)+'px';f.style.top=(e.clientY-r.top)+'px';f.hidden=false;clearTimeout(focusTimer);focusTimer=setTimeout(()=>f.hidden=true,800);let t=stream.getVideoTracks()[0],caps=t?.getCapabilities?.();if(caps?.focusMode?.includes('continuous'))t.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{})});
async function cropPrint(f,info){if(!info)return f;let u=URL.createObjectURL(f);try{let im=new Image();im.src=u;await im.decode();let w=im.naturalWidth,h=im.naturalHeight,actual=w/h,r=info.ratio;if(Math.abs(actual-r)<.015)return f;let cw=w,ch=h;if(r>actual)ch=Math.round(w/r);else cw=Math.round(h*r);let c=document.createElement('canvas');c.width=cw;c.height=ch;c.getContext('2d').drawImage(im,Math.round((w-cw)/2),Math.round((h-ch)/2),cw,ch,0,0,cw,ch);let b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.98));return b?new File([b],f.name,{type:'image/jpeg'}):f}finally{URL.revokeObjectURL(u)}}
let archiveStart=null,archiveDB=null,archiveURLs=[],archiveCurrent=null,archiveMemory=new Map();
// v3: JPEG/PNG bytes are stored independently, never nested Blob/File objects.
// Old v2 records are read unchanged; their readable media are copied before the
// metadata transaction commits. No clearing, deleting or destructive migration.
function openArchiveDB(){
 if(archiveDB)return archiveDB;
 archiveDB=new Promise((ok,no)=>{
  const r=indexedDB.open('prosrochka-film-archive',3);
  r.onupgradeneeded=()=>{for(const k of ['rolls','drafts','media'])if(!r.result.objectStoreNames.contains(k))r.result.createObjectStore(k,{keyPath:'id'})};
  r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();archiveDB=null};db.onclose=()=>{archiveDB=null};ok(db)};
  r.onerror=()=>{archiveDB=null;no(r.error)};
  r.onblocked=()=>{ms('Закрой другие открытые окна ПРОСРОЧКИ для обновления хранилища')};
 });return archiveDB
}
function durableTx(db,stores,mode){if(mode==='readwrite'){try{return db.transaction(stores,mode,{durability:'strict'})}catch(e){}}return db.transaction(stores,mode)}
async function dbOp(store,mode,action){
 const db=await openArchiveDB();
 return new Promise((ok,no)=>{
  const tx=durableTx(db,store,mode);let req,result;
  tx.oncomplete=()=>ok(result);tx.onerror=()=>no(tx.error||req?.error||Error('Ошибка хранилища'));tx.onabort=()=>no(tx.error||req?.error||Error('Запись отменена'));
  try{req=action(tx.objectStore(store));req.onsuccess=()=>result=req.result}catch(e){try{tx.abort()}catch(_){}no(e)}
 })
}
function hasMedia(p){return !!(p?.mediaRef||p?.blob?.size)}
async function mediaBlob(p){
 if(p?.blob?.size)return p.blob;
 if(!p?.mediaRef)throw Error('Нет сохранённого кадра');
 const data=await dbOp('media','readonly',s=>s.get(p.mediaRef));
 if(!data?.bytes?.byteLength)throw Error('Отсутствуют данные '+p.mediaRef);
 return new Blob([data.bytes],{type:data.type||p.mime||'image/jpeg'})
}
async function blobBytes(blob){
 try{const b=await blob.arrayBuffer();if(b.byteLength!==blob.size)throw Error('Неполный файл');return b}
 catch(e){return new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>r.result?.byteLength===blob.size?ok(r.result):no(Error('Неполный файл'));r.onerror=()=>no(r.error||e);r.readAsArrayBuffer(blob)})}
}
async function packMedia(p,id){
 if(!p)return p;
 const {blob,...out}=p;
 if(!out.mediaRef){
  if(!blob?.size)throw Error('Файл кадра недоступен: '+id);
  let bytes;try{bytes=await blobBytes(blob)}catch(e){throw Error('Не удалось прочитать исходный кадр '+id.split('/').pop()+': '+e.message)}
  await dbOp('media','readwrite',s=>s.put({id,type:blob.type||p.mime||'image/jpeg',bytes}));
  out.mediaRef=id;out.mime=blob.type||p.mime||'image/jpeg';out.byteLength=bytes.byteLength;
 }
 return out
}
async function packRecord(d){
 const out={...d};
 if(d.frames){out.frames=[];for(let i=0;i<d.frames.length;i++)out.frames.push(await packMedia(d.frames[i],d.id+'/source/'+i))}
 if(d.photos){out.photos=[];for(let i=0;i<d.photos.length;i++){
  const p=d.photos[i],{framed,...plain}=p,packed=await packMedia(plain,d.id+'/print/'+i);
  if(framed)packed.framed=await packMedia(framed,d.id+'/border/'+i);
  out.photos.push(packed)
 }}
 if(d.canister)out.canister=await packMedia(d.canister,d.id+'/canister');
 return out
}
function collectMedia(d){return new Set([...(d.frames||[]).map(p=>p.mediaRef),...(d.photos||[]).flatMap(p=>[p.mediaRef,p.framed?.mediaRef]),d.canister?.mediaRef].filter(Boolean))}
async function deleteMedia(id,keep=new Set()){
 const db=await openArchiveDB();await new Promise((ok,no)=>{
  const tx=durableTx(db,'media','readwrite'),s=tx.objectStore('media'),q=s.openKeyCursor(IDBKeyRange.bound(id+'/',id+'/\uffff'));
  q.onsuccess=()=>{let c=q.result;if(c){if(!keep.has(c.key))s.delete(c.key);c.continue()}};
  tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)
 })
}
async function recordOp(store,mode,action){
 if(mode==='readonly')return dbOp(store,mode,action);
 // Capture the single operation first; all asynchronous byte conversion happens
 // OUTSIDE an IndexedDB transaction, so Safari cannot auto-close it.
 const cmd=action({put:value=>({kind:'put',value}),delete:id=>({kind:'delete',id})});
 if(cmd.kind==='put'){
  const packed=await packRecord(cmd.value);
  const key=await dbOp(store,'readwrite',s=>s.put(packed));
  Object.assign(cmd.value,packed);return key
 }
 if(cmd.kind==='delete'){await dbOp(store,'readwrite',s=>s.delete(cmd.id));try{await deleteMedia(cmd.id)}catch(e){console.warn('Media cleanup',e)};return}
 throw Error('Неизвестная операция хранилища')
}
async function archiveOp(mode,action){return recordOp('rolls',mode,action)}
async function draftOp(mode,action){return recordOp('drafts',mode,action)}
async function finalizeDraft(record){
 const packed=await packRecord(record),db=await openArchiveDB();
 await new Promise((ok,no)=>{const tx=durableTx(db,['rolls','drafts'],'readwrite');tx.objectStore('rolls').put(packed);tx.objectStore('drafts').delete(record.id);tx.oncomplete=ok;tx.onerror=()=>no(tx.error||Error('Не удалось сохранить архив'));tx.onabort=()=>no(tx.error||Error('Не удалось сохранить архив'))});
 Object.assign(record,packed);
 // Source bytes are removed only AFTER archive commit. The developed variants remain.
 try{await deleteMedia(record.id,collectMedia(packed))}catch(e){console.warn('Source cleanup',e)}
}
async function refreshDraftCount(){try{let all=await draftOp('readonly',s=>s.getAll());$('draftCount').textContent='('+all.filter(d=>d.frames?.length||d.photos?.length).length+')'}catch(e){$('draftCount').textContent='(!)'}}
async function pauseActive(){if(!activeDraft||mDeveloping||rollSwitching||cam?.firing)return false;rollSwitching=true;syncM();try{await flushShots();let d={...activeDraft,iso:virtualISO,quality:activeDraft.photos.length?activeDraft.quality:+$('msize').value,stamp:activeDraft.photos.length?activeDraft.stamp:$('mstamp').checked};if(d.frames.length)await draftOp('readwrite',s=>s.put(d));else await draftOp('readwrite',s=>s.delete(d.id));cam.ex.pros_finish_roll();playFX('rewind');activeDraft=null;pendingFrames=[];developRecord=null;hideRollActions();screenM('setup');ms(d.frames.length?'Катушка отложена · '+d.frames.length+' / '+d.exposures:'Выбери плёнку');return true}catch(e){ms('Не удалось отложить катушку: '+e.message);$('rollActionsInfo').textContent='Ошибка сохранения. Катушка остаётся в камере.';return false}finally{rollSwitching=false;syncM();refreshDraftCount()}}
function leaveEmptyRoll(){if(activeDraft)pauseActive();else screenM('setup')}
async function restoreDraft(d,develop=false){if(rollSwitching||mDeveloping||cam?.firing)return;if(activeDraft&&activeDraft.id!==d.id){if(!await pauseActive())return}rollSwitching=true;syncM();let ok=false;try{let stock=catalog.find(f=>f.key===d.key);if(!stock){stock=selectedFilm();if(!stock||!confirm('Плёнка «'+d.name+'» удалена из каталога. Сохранённые кадры не удалены. Использовать текущую плёнку «'+(stock?.name||'')+'» для оставшихся кадров?'))throw Error('Выбери другую плёнку на полке или оставь катушку в архиве отложенных');d={...d,key:stock.key,name:stock.name};await draftOp('readwrite',s=>s.put(d))}let last=d.frames.reduce((m,f)=>Math.max(m,f.n),0);if((activeDraft?.id!==d.id||!cam.roll||cam.roll.shot!==d.frames.length)&&!cam.ex.pros_restore_roll(stock.id,d.exposures,d.frames.length,last))throw Error('Не удалось зарядить катушку');activeDraft=d;playFX('load');pendingFrames=d.frames;rollName=d.name;developRecord=null;selectFilm(stock.id);setISO(d.iso||stockISO());$('exposures').value=String(d.exposures);$('msize').value=String(d.quality??2);$('mstamp').checked=!!d.stamp;renderShelf();$('draftSheet').hidden=true;ms('Катушка заряжена · '+d.frames.length+' / '+d.exposures);ok=true}catch(e){$('draftBody').textContent='Ошибка: '+e.message}finally{rollSwitching=false;syncM();refreshDraftCount()}if(ok){if(develop)await developRoll();else await openMCamera()}}
let draftURLs=[];
function clearDraftURLs(){draftURLs.forEach(URL.revokeObjectURL);draftURLs=[]}
async function showDrafts(){if(mDeveloping||rollSwitching)return;clearDraftURLs();$('draftSheet').hidden=false;let root=$('draftBody');root.textContent='Загрузка…';try{let stored=await draftOp('readonly',s=>s.getAll()),all=[...new Map([...stored,...(activeDraft?.frames?.length?[activeDraft]:[])].map(d=>[d.id,d])).values()].filter(d=>d.frames?.length||d.photos?.length).sort((a,b)=>b.date-a.date);root.replaceChildren();if(!all.length){root.textContent='Нет отложенных катушек';return}for(let d of all){let row=document.createElement('div'),im=new Image(),info=document.createElement('div'),strong=document.createElement('strong'),sub=document.createElement('small'),del=document.createElement('button'),actions=document.createElement('div'),resume=document.createElement('button'),dev=document.createElement('button');row.className='draftRoll';im.src='./engines/mfilm/fos/films/'+encodeURIComponent(d.key)+'.jpg';strong.textContent=d.name;sub.textContent=d.frames.length+' / '+d.exposures+' кадров · '+new Date(d.date).toLocaleDateString('ru-RU')+(d.photos.length?' · проявлено '+d.photos.length:'')+(d.id===activeDraft?.id?' · в камере':'')+(d.developing?' · проявка прервана':'')+(d.lastError?' · '+d.lastError:'');info.append(strong,sub);del.textContent='×';del.setAttribute('aria-label','Удалить отложенную катушку');del.disabled=d.id===activeDraft?.id;del.onclick=async()=>{if(d.id===activeDraft?.id||!confirm('Удалить непроявленную катушку и её кадры?'))return;try{await draftOp('readwrite',s=>s.delete(d.id));showDrafts();refreshDraftCount()}catch(e){root.textContent=e.message}};actions.className='draftButtons';resume.className='draftResume yellow';resume.textContent='Продолжить съёмку';resume.disabled=d.frames.length>=d.exposures||d.photos.length>0;resume.onclick=()=>restoreDraft(d);dev.className='draftDevelop';dev.textContent=d.photos.length?'Продолжить проявку':'Проявить катушку';dev.classList.add('yellow');dev.disabled=!mReady||!d.frames.length;dev.onclick=()=>restoreDraft(d,true);resume.disabled=resume.disabled||!mReady||!!d.developing;const recover=document.createElement('button');recover.textContent='Резервные исходники';recover.className='draftRecover';recover.onclick=()=>showRecovery(d);actions.append(resume,dev,recover);row.append(im,info,del,actions);root.append(row)}}catch(e){root.textContent='Хранилище: '+e.message}}
async function showRecovery(d){clearDraftURLs();let root=$('draftBody');root.replaceChildren();let back=document.createElement('button');back.textContent='‹ К катушкам';back.onclick=showDrafts;root.append(back);let note=document.createElement('p');note.textContent='Исходные снимки: '+d.frames.length+' · Проявленные: '+d.photos.length+'. Сохраняй любой кадр в Фото или Файлы.';root.append(note);for(let i=0;i<d.frames.length;i++){let frame=d.frames[i],p=d.photos[i],row=document.createElement('div');row.className='draftRoll';let im=new Image();im.loading='lazy';try{im.src=URL.createObjectURL(await mediaBlob(hasMedia(p)?p:frame));draftURLs.push(im.src)}catch(e){im.alt='Кадр недоступен'}let info=document.createElement('div');info.textContent='Кадр '+(i+1)+(p?' · проявлен':' · исходник');let actions=document.createElement('div');actions.className='draftButtons';for(let [label,item] of [['Исходник',frame],['JPEG',p],['Рамка',p?.framed]]){if(!hasMedia(item))continue;let b=document.createElement('button');b.textContent='Сохранить '+label;b.onclick=()=>saveMedia(item,d.id+'-'+(i+1)+'-'+label+'.jpg');actions.append(b)}row.append(im,info,actions);root.append(row)}}
$('draftsOpen').onclick=()=>{try{navigator.storage?.persist?.().catch(()=>{})}catch(e){}showDrafts()};$('draftClose').onclick=()=>{$('draftSheet').hidden=true;clearDraftURLs()};
function clearArchiveURLs(){albumEpoch++;albumObserver?.disconnect();albumObserver=null;archiveURLs.forEach(URL.revokeObjectURL);archiveURLs=[]}
function archiveURL(blob){let u=URL.createObjectURL(blob);archiveURLs.push(u);return u}
async function saveMedia(p,name=p?.name){
 try{const b=await mediaBlob(p);await shareOrDownload(new File([b],name||'photo.jpg',{type:b.type||p.mime||'image/jpeg'}))}catch(e){ms('Не удалось сохранить: '+e.message);alert('Не удалось сохранить: '+e.message)}
}
let albumObserver=null,albumEpoch=0;
function loadAlbumImage(im,p){
 im.loading='lazy';im.decoding='async';const epoch=albumEpoch;
 async function load(){try{const blob=await mediaBlob(p);if(epoch!==albumEpoch||!im.isConnected)return;im.src=archiveURL(blob)}catch(e){im.alt='Не удалось прочитать кадр';im.title=e.message}}
 if('IntersectionObserver' in window){
  if(!albumObserver)albumObserver=new IntersectionObserver(entries=>{for(const en of entries)if(en.isIntersecting){albumObserver.unobserve(en.target);en.target._loadMedia?.()}},{root:$('archiveBody'),rootMargin:'160px'});
  im._loadMedia=load;albumObserver.observe(im)
 }else requestAnimationFrame(load)
}
async function archiveDeveloped(){if(!cam||!archiveStart)return;let meta=archiveStart,photos=[],paths=[];for(let k of cam.card.nodes.keys()){if(!/\.jpe?g$/i.test(k)||meta.keys.has(k))continue;let bytes=cam.card.read(k);if(!bytes?.length)continue;let f=new File([bytes],k.split('/').pop(),{type:'image/jpeg'}),key=k.match(/(\d{4})\.jpe?g$/i)?.[1];f=await cropPrint(f,frameFormats.get(key));photos.push({name:f.name,blob:f});paths.push(k)}if(!photos.length){ms('Проявка не создала JPEG');return}let record={id:meta.id,name:meta.name,date:meta.date,photos};archiveMemory.set(record.id,record);try{await archiveOp('readwrite',s=>s.put(record));archiveMemory.delete(record.id);for(let p of paths){let key=p.match(/(\d{4})\.jpe?g$/i)?.[1];cam.card.nodes.delete(p);if(key){for(let q of [...cam.card.nodes.keys()])if(new RegExp('IMG_'+key+'\\.CR2$','i').test(q))cam.card.nodes.delete(q);frameFormats.delete(key)}}ms('Катушка сохранена · '+photos.length+' фото')}catch(e){ms('Катушка доступна до закрытия приложения: нет места или доступа к хранилищу. Сохрани JPEG вручную.')}archiveStart=null;await showArchive(record.id)}
async function records(){let saved=await archiveOp('readonly',s=>s.getAll());return [...new Map([...saved,...archiveMemory.values()].map(x=>[x.id,x])).values()].sort((a,b)=>b.date-a.date)}
async function showArchive(id=null){clearArchiveURLs();archiveCurrent=id;$('archiveSheet').hidden=false;$('archiveBack').hidden=!id;let root=$('archiveBody');root.replaceChildren();let all;try{all=await records()}catch(e){root.textContent='Не удалось прочитать архив: '+e.message+'. Данные не удалены приложением.';return}if(id){let r=all.find(x=>x.id===id);if(!r){return showArchive()}$('archiveTitle').textContent=r.name;let info=document.createElement('div');info.className='archiveInfo';info.textContent=new Date(r.date).toLocaleString('ru-RU')+' · '+r.photos.length+' кадр(ов)';root.append(info);let actions=document.createElement('div');actions.className='archiveRollActions';let allBtn=document.createElement('button');allBtn.className='yellow';allBtn.textContent='Вся катушка → ZRNO';allBtn.onclick=()=>sendToZ(r.photos);actions.append(allBtn);root.append(actions);let grid=document.createElement('div');grid.className='archiveGrid';root.append(grid);
 for(let i=0;i<r.photos.length;i++){
  const p=r.photos[i],variants=[[p,'Полный кадр',false],...(hasMedia(p.framed)?[[p.framed,'Белая рамка',true]]:[])];
  for(const [item,label,framed] of variants){
   let d=document.createElement('div'),im=new Image(),b=document.createElement('button'),caption=document.createElement('div');d.className='out';d.dataset.variant=framed?'white':'full';caption.className='printCaption';caption.textContent=(i+1)+' · '+label;im.alt=label;im.onclick=()=>showPhoto(r,i,framed);b.textContent='Сохранить JPEG';b.onclick=()=>saveMedia(item);d.append(caption,im,b);grid.append(d);loadAlbumImage(im,item)
  }
 }
 if(hasMedia(r.canister)){
  const d=document.createElement('div'),im=new Image(),b=document.createElement('button'),cap=document.createElement('div');d.className='out canisterOut';d.dataset.variant='canister';im.alt='Катушка '+r.name;cap.className='printCaption';cap.textContent='Катушка · PNG без фона';b.textContent='Сохранить PNG';b.onclick=()=>saveMedia(r.canister);d.append(cap,im,b);grid.append(d);loadAlbumImage(im,r.canister)
 }
 return}
$('archiveTitle').textContent='Архив катушек';if(!all.length){root.textContent='Пока нет проявленных катушек';return}for(let r of all){let row=document.createElement('div'),im=new Image(),open=document.createElement('button'),del=document.createElement('button'),small=document.createElement('small');row.className='archiveRoll';im.alt=r.name;open.className='rollOpen';open.textContent=r.name;small.textContent=r.photos.length+' кадр(ов) · '+new Date(r.date).toLocaleDateString('ru-RU');open.append(small);open.onclick=()=>showArchive(r.id);im.onclick=open.onclick;del.className='rollDelete';del.textContent='×';del.setAttribute('aria-label','Удалить катушку '+r.name);del.onclick=async()=>{if(!confirm('Удалить катушку «'+r.name+'» и все её кадры из приложения?'))return;try{await archiveOp('readwrite',s=>s.delete(r.id));archiveMemory.delete(r.id);showArchive()}catch(e){if(archiveMemory.has(r.id)){archiveMemory.delete(r.id);showArchive()}else ms('Не удалось удалить катушку')}};row.append(im,open,del);root.append(row);if(r.photos.length)loadAlbumImage(im,r.photos[0])}}
let photoRecord=null,photoIndex=0,photoURL=null,photoSerial=0,photoTouch=null,photoFramed=false;
function closePhoto(){$('photoSheet').hidden=true;photoSerial++;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;$('photoFull').removeAttribute('src');photoRecord=null}
function showPhoto(r,i,framed=false){photoFramed=framed;photoRecord=r;photoIndex=Math.max(0,Math.min(i,r.photos.length-1));$('photoSheet').hidden=false;renderPhoto()}
async function renderPhoto(){
 if(!photoRecord)return;let p=photoRecord.photos[photoIndex],seq=++photoSerial,im=$('photoFull');
 if(photoFramed&&!hasMedia(p.framed))photoFramed=false;
 const item=photoFramed?p.framed:p;
 $('photoFullView').setAttribute('aria-pressed',String(!photoFramed));$('photoWhiteView').setAttribute('aria-pressed',String(photoFramed));$('photoWhiteView').disabled=!hasMedia(p.framed);
 $('photoTitle').textContent=photoRecord.name+' · '+(photoIndex+1)+'/'+photoRecord.photos.length;
 $('photoInfo').textContent='Загрузка кадра…';$('photoStage').classList.remove('enlarged');$('photoZoom').textContent='1×';
 if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;im.removeAttribute('src');
 try{
  let blob=await mediaBlob(item);if(seq!==photoSerial)return;photoURL=URL.createObjectURL(blob);
  im.onload=()=>{if(seq!==photoSerial)return;$('photoInfo').textContent=im.naturalWidth+' × '+im.naturalHeight+' · '+(im.naturalWidth*im.naturalHeight/1e6).toFixed(1)+' Мп'+(p.iso?' · ISO '+p.iso:'')};im.src=photoURL
 }catch(e){if(seq===photoSerial)$('photoInfo').textContent='Не удалось открыть: '+e.message}
 $('photoPrev').disabled=photoIndex===0;$('photoNext').disabled=photoIndex>=photoRecord.photos.length-1
}
$('photoFullView').onclick=()=>{photoFramed=false;renderPhoto()};$('photoWhiteView').onclick=()=>{photoFramed=true;renderPhoto()};
$('photoClose').onclick=closePhoto;$('photoPrev').onclick=()=>{if(photoIndex>0){photoIndex--;renderPhoto()}};$('photoNext').onclick=()=>{if(photoRecord&&photoIndex<photoRecord.photos.length-1){photoIndex++;renderPhoto()}};
$('photoZoom').onclick=()=>{let on=$('photoStage').classList.toggle('enlarged');$('photoZoom').textContent=on?'2×':'1×';if(on)requestAnimationFrame(()=>{$('photoStage').scrollLeft=$('photoStage').scrollWidth/4})};
$('photoStage').onpointerdown=e=>{if(!$('photoStage').classList.contains('enlarged'))photoTouch={x:e.clientX,y:e.clientY}};
$('photoStage').onpointerup=e=>{if(!photoTouch)return;let dx=e.clientX-photoTouch.x,dy=e.clientY-photoTouch.y;photoTouch=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))$(dx<0?'photoNext':'photoPrev').click()};
$('photoSave').onclick=()=>{let p=photoRecord?.photos[photoIndex];if(p)saveMedia(photoFramed?p.framed:p)};
$('photoZR').onclick=()=>{let p=photoRecord?.photos[photoIndex];if(p)sendToZ([photoFramed?p.framed:p])};
async function sendToZ(photos){if(working||mDeveloping||!photos?.length)return;if(items.length&&!confirm('Заменить текущие фотографии ZRNO кадрами этой катушки?'))return;let files=[];try{for(const p of photos){let blob=await mediaBlob(p);files.push(new File([blob],p.name,{type:blob.type||'image/jpeg'}))}}catch(e){ms('Не удалось открыть кадры: '+e.message);return}closePhoto();$('archiveSheet').hidden=true;clearArchiveURLs();await tab('z');await importFiles(files)}
$('prints').onclick=()=>showArchive();$('archiveBack').onclick=()=>showArchive();$('archiveClose').onclick=()=>{closePhoto();$('archiveSheet').hidden=true;clearArchiveURLs()};
// The tabs are UI navigation, not a render lock. Only an active roll operation needs protection.
function showTab(m){mode=m;if(m==='z')zEditor=!!source||(working&&items.length>0);document.body.classList.remove('pros-full','mshoot');$('z').classList.toggle('active',m==='z');$('m').classList.toggle('active',m==='m');$('ztop').hidden=m!=='z';$('status').hidden=m!=='z';$('zpanel').hidden=m!=='z';$('zcam').hidden=true;$('zsave').hidden=m!=='z';$('mpanel').hidden=m!=='m';$('batchStatus').hidden=m!=='z';$('batchFiles').hidden=m!=='z'||!batchResults.length;queueUI()}
let mStartTimer=null;
function startMDeferred(){if(cam){cam.prosPaused=false;syncM();sendSample();return}if(mLoading||mStartTimer!==null)return;mStartTimer=setTimeout(()=>{mStartTimer=null;if(mode==='m')initM().then(()=>{if(mode==='m'){syncM();sendSample()}})},80)}
async function tab(m){if(m===mode){if(m==='m')startMDeferred();return}if(mDeveloping||rollSwitching||cam?.firing){ms('Заверши текущую операцию с катушкой.');return}if(shotQueue.length&&mode==='m'){ms('Кадры записываются в архив.');drainShots().then(()=>{if(!shotQueue.length&&mode==='m')tab(m)});return}stopCamera();zCamera=false;if(cam)cam.prosPaused=m!=='m';showTab(m);if(m==='m'){screenM('setup');startMDeferred()}else{ensureZ();if(!working)status(source?'Фото загружено':'Выбери фото или открой камеру')}}
$('zback').onclick=()=>{zEditor=false;queueUI()};$('zresume').onclick=()=>{zEditor=true;queueUI()};
$('z').onclick=()=>{if(mode==='z'&&source){zEditor=true;queueUI()}else tab('z')};$('m').onclick=()=>tab('m');
document.addEventListener('dblclick',e=>e.preventDefault(),{passive:false});document.addEventListener('visibilitychange',()=>{if(document.hidden&&!mDeveloping)stopCamera();else if(!document.hidden){if(mode==='m'&&mScreen==='camera'&&!stream&&!mDeveloping)openMCamera();else if(mode==='z'&&zCamera&&!stream)openZCamera()}});
showTab('m');screenM('setup');startMDeferred();
let reg=null,requested=false;if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js?release=034',{updateViaCache:'none'}).then(r=>reg=r).catch(e=>$('updateStatus').textContent=e.message);navigator.serviceWorker.addEventListener('controllerchange',()=>{if(requested)location.reload()})}
$('update').addEventListener('click',async e=>{if(mDeveloping||rollSwitching||cam?.firing){e.preventDefault();ms('Обновление после завершения операции с катушкой.');return}if(shotQueue.length){e.preventDefault();try{await flushShots();location.href=$('update').href}catch(err){ms('Сначала сохрани кадры: '+err.message)}}});
