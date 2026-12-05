/* Local fixed-timestamp H.264/AAC MP4 export. No network and no wall-clock video capture. */
(function(root){
'use strict';
const U=(...v)=>Uint8Array.from(v), z=n=>new Uint8Array(n), str=s=>U(...Array.from(s,c=>c.charCodeAt(0)));
const u16=n=>U(n>>>8,n), u32=n=>U(n>>>24,n>>>16,n>>>8,n);
const cat=(...parts)=>{let n=0;for(const p of parts)n+=p.length;const o=z(n);let at=0;for(const p of parts){o.set(p,at);at+=p.length;}return o;};
const box=(type,...p)=>{const a=cat(...p);return cat(u32(a.length+8),str(type),a);};
const full=(type,flags,...p)=>box(type,u32(flags),...p);
const matrix=cat(u32(65536),z(12),u32(65536),z(12),u32(0x40000000));
const lang=u16(0x55c4), movieScale=90000;
const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));
function desc(tag,...p){const b=cat(...p);let v=b.length,a=[v&127];while((v>>>=7)>0)a.unshift((v&127)|128);return cat(U(tag,...a),b);}
function videoEntry(t){
 return box('avc1',z(6),u16(1),z(16),u16(t.width),u16(t.height),u32(0x480000),u32(0x480000),z(4),u16(1),z(32),u16(24),u16(65535),box('avcC',t.config));
}
function audioEntry(t){
 const es=desc(3,u16(2),U(0),desc(4,U(0x40,0x15),z(3),u32(192000),u32(192000),desc(5,t.config)),desc(6,U(2)));
 return box('mp4a',z(6),u16(1),z(8),u16(2),u16(16),z(4),u32(t.scale*65536),full('esds',0,es));
}
function timing(samples){
 const runs=[];for(const s of samples){const last=runs[runs.length-1];if(last&&last[1]===s.duration)last[0]++;else runs.push([1,s.duration]);}
 return full('stts',0,u32(runs.length),...runs.map(x=>cat(u32(x[0]),u32(x[1]))));
}
// Match timestamps to their unique submitted frame, allowing WebKit time rounding.
// Keep encoder callback order (decode order); never sort compressed H.264 frames.
function normalizeFrames(samples,count,fps){
 const tolerance=Math.min(5000,Math.floor(1e6/fps/4)),seen=new Uint8Array(count);
 let duplicates=0,invalid=0,maxDelta=0,reordered=0;
 for(let i=0;i<samples.length;i++){
  const s=samples[i],index=Math.round(s.timestamp*fps/1e6),expected=Math.round(index*1e6/fps);
  const delta=Math.abs(s.timestamp-expected);maxDelta=Math.max(maxDelta,delta||0);
  if(!Number.isFinite(s.timestamp)||index<0||index>=count||delta>tolerance){invalid++;continue;}
  if(seen[index]){duplicates++;continue;}seen[index]=1;
  s.presentation=index;s.timestamp=expected;
  if(index!==i)reordered++;
 }
 const missing=count-seen.reduce((a,b)=>a+b,0);
 if(missing||duplicates||invalid||samples.length!==count)throw Error('H.264: получено '+samples.length+' из '+count+'; пропущено '+missing+', повторов '+duplicates+', неверных меток '+invalid+'. Файл не создан.');
 return {maxDelta,reordered};
}
function composition(samples){
 if(!samples.some((s,i)=>s.presentation!==undefined&&s.presentation!==i))return z(0);
 const runs=[];
 for(let i=0;i<samples.length;i++){
  const delta=((samples[i].presentation??i)-i)*1000,last=runs[runs.length-1];
  if(last&&last[1]===delta)last[0]++;else runs.push([1,delta]);
 }
 // Version 1 allows signed composition offsets. Decode order is unchanged.
 return full('ctts',0x01000000,u32(runs.length),...runs.map(r=>cat(u32(r[0]),u32(r[1]))));
}
function track(t,id,offset,movieDuration){
 const video=t.kind==='video',samples=t.samples,n=samples.length,mediaDuration=samples.reduce((a,s)=>a+s.duration,0);
 const tkhd=full('tkhd',7,z(8),u32(id),z(4),u32(movieDuration),z(8),u16(0),u16(0),u16(video?0:256),z(2),matrix,u32(video?t.width*65536:0),u32(video?t.height*65536:0));
 const mdhd=full('mdhd',0,z(8),u32(t.scale),u32(mediaDuration),lang,z(2));
 const hdlr=full('hdlr',0,z(4),str(video?'vide':'soun'),z(12),str(video?'VideoHandler\0':'SoundHandler\0'));
 const mediaHeader=video?full('vmhd',1,z(8)):full('smhd',0,z(4));
 const dinf=box('dinf',full('dref',0,u32(1),full('url ',1)));
 const stsd=full('stsd',0,u32(1),video?videoEntry(t):audioEntry(t));
 const stsc=full('stsc',0,u32(1),u32(1),u32(n),u32(1));
 const sizes=z(4*n),view=new DataView(sizes.buffer);samples.forEach((s,i)=>view.setUint32(4*i,s.data.length));
 const stsz=full('stsz',0,u32(0),u32(n),sizes);
 const stco=full('stco',0,u32(1),u32(offset));
 const keys=video?samples.map((s,i)=>s.key?i+1:0).filter(Boolean):[];
 const sync=video?full('stss',0,u32(keys.length),...keys.map(u32)):z(0);
 const stbl=box('stbl',stsd,timing(samples),video?composition(samples):z(0),stsc,stsz,stco,sync);
 const mdia=box('mdia',mdhd,hdlr,box('minf',mediaHeader,dinf,stbl));
 // AAC may have a final padded packet. Restrict its presentation to video duration.
 const edit=video?z(0):box('edts',full('elst',0,u32(1),u32(movieDuration),u32(0),u16(1),u16(0)));
 return box('trak',tkhd,edit,mdia);
}
function muxParts(video,audio){
 if(!video.config?.length||!video.samples.length||!video.samples[0].key)throw Error('Кодировщик не вернул полноценную дорожку H.264.');
 if(audio&&(!audio.config?.length||!audio.samples.length))throw Error('AAC: отсутствует полноценная звуковая дорожка.');
 const tracks=[video,...(audio?[audio]:[])];
 const movieDuration=Math.round(video.samples.reduce((a,s)=>a+s.duration,0)*movieScale/video.scale);
 return packTracks(tracks,movieDuration);
}
function packTracks(tracks,movieDuration){
 const mvhd=full('mvhd',0,z(8),u32(movieScale),u32(movieDuration),u32(65536),u16(256),z(10),matrix,z(24),u32(tracks.length+1));
 const bytes=t=>t.samples.reduce((n,s)=>n+s.data.length,0);
 const payload=tracks.reduce((n,t)=>n+bytes(t),0);
 if(payload+8>=0xffffffff)throw Error('Видео превышает 4 ГБ.');
 // Compute moov twice to place it before mdat (fast start).
 const make=offset=>{let at=offset;return box('moov',mvhd,...tracks.map((t,i)=>{const b=track(t,i+1,at,movieDuration);at+=bytes(t);return b;}));};
 const moov=make(ftyp.length+make(0).length+8);
 return [ftyp,moov,cat(u32(payload+8),str('mdat')),...tracks.flatMap(t=>t.samples.map(s=>s.data))];
}
const copy=b=>b instanceof ArrayBuffer?new Uint8Array(b.slice(0)):new Uint8Array(b.buffer,b.byteOffset,b.byteLength).slice();
function getChunk(c){const data=z(c.byteLength);c.copyTo(data);return data;}
async function timeout(p,ms,label){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms);})]);}finally{clearTimeout(timer);}}
async function chooseVideo(width,height,fps,bitrate){
 if(typeof root.VideoEncoder!=='function'||typeof root.VideoFrame!=='function')throw Error('Покадровый H.264 не поддерживается этим браузером.');
 for(const codec of ['avc1.42002a','avc1.420034','avc1.42E01F']){
  const cfg={codec,width,height,framerate:fps,bitrate,avc:{format:'avc'},latencyMode:'quality'};
  try{const r=await root.VideoEncoder.isConfigSupported(cfg);if(r.supported)return cfg;}catch{}
 }
 throw Error('Устройство не поддерживает H.264 с выбранным разрешением.');
}
async function encodeVideo(opts){
 const {width,height,fps,bitrate,count,frame,check,progress}=opts;
 const cfg=await chooseVideo(width,height,fps,bitrate);
 const track={kind:'video',width,height,scale:fps*1000,samples:[],config:null};
 let failed=null;
 const enc=new root.VideoEncoder({output(c,meta){
  if(meta?.decoderConfig?.description)track.config=copy(meta.decoderConfig.description);
  track.samples.push({data:getChunk(c),timestamp:c.timestamp,duration:1000,key:c.type==='key'});
 },error(e){failed=e;}});
 try{
  enc.configure(cfg);
  for(let i=0;i<count;i++){
   check();if(failed)throw failed;
   const canvas=await frame(i);
   check();
   const timestamp=Math.round(i*1e6/fps),duration=Math.round((i+1)*1e6/fps)-timestamp;
   const f=new root.VideoFrame(canvas,{timestamp,duration});
   try{enc.encode(f,{keyFrame:i%Math.max(1,Math.round(fps*2))===0});}finally{f.close();}
   // Backpressure without repeatedly flushing the GOP. Some WebKit builds
   // lose buffered frames during small flushes. Drain once at end of input.
   if(Number(enc.encodeQueueSize)>8){
    const until=Date.now()+20000;
    while(Number(enc.encodeQueueSize)>4){check();if(failed)throw failed;if(Date.now()>until)throw Error('H.264: очередь кодировщика не освобождается.');await new Promise(r=>setTimeout(r,10));}
   }
   if(failed)throw failed;
   if(i%4===0||i===count-1)progress(i+1,count);
  }
  await timeout(enc.flush(),30000,'H.264: кодировщик не завершил обработку.');
  if(failed)throw failed;
  track.diagnostics=normalizeFrames(track.samples,count,fps);
  return track;
 }finally{if(enc.state!=='closed')enc.close();}
}
// Safari 26/27 sometimes returns an ES descriptor (magic cookie), not an
// AudioSpecificConfig. Putting the whole descriptor inside esds creates a
// formally present but undecodable audio track (WebKit bug 302253).
function aacConfig(description){
 const expected=U(0x11,0x90); // AAC-LC, frequency index 3 (48 kHz), stereo
 if(!description)return expected;
 const b=copy(description);
 function valid(x){return x.length>=2&&(x[0]>>3)===2&&(((x[0]&7)<<1)|(x[1]>>7))===3&&((x[1]>>3)&15)===2&&(x[1]&7)===0;}
 if(valid(b))return b.slice(0,2);
 // Find the DecoderSpecificInfo descriptor inside the legacy ES descriptor.
 // Accept both short lengths and the four-byte expandable length WebKit emits.
 for(let i=0;i<b.length-2;i++){
  if(b[i]!==5)continue;
  let p=i+1,n=0,ended=false;
  for(let k=0;k<4&&p<b.length;k++){const v=b[p++];n=n*128+(v&127);if(!(v&128)){ended=true;break;}}
  if(ended&&n>=2&&n<=16&&p+n<=b.length&&valid(b.subarray(p,p+n)))return b.slice(p,p+2);
 }
 throw Error('AAC: Safari вернул неподходящую конфигурацию звука ('+Array.from(b.slice(0,12)).join(',')+').');
}
function audioLevel(buffer,start=0,end=buffer.duration){
 let peak=0,sum=0,n=0;
 for(let c=0;c<buffer.numberOfChannels;c++){
  const data=buffer.getChannelData(c),lo=Math.max(0,Math.floor(start*buffer.sampleRate)),hi=Math.min(data.length,Math.ceil(end*buffer.sampleRate));
  for(let i=lo;i<hi;i++){const v=Math.abs(data[i]);if(!Number.isFinite(v))throw Error('Звук содержит некорректные отсчёты.');peak=Math.max(peak,v);sum+=v*v;n++;}
 }
 return {peak,rms:Math.sqrt(sum/Math.max(1,n))};
}
function rawAAC(chunk){
 const data=getChunk(chunk);
 // Normally raw AAC is returned. Some implementations may supply ADTS;
 // strip a valid single-frame header, never strip arbitrary AAC bytes.
 if(data.length>=7&&data[0]===255&&(data[1]&0xf6)===0xf0){
  const n=((data[3]&3)<<11)|(data[4]<<3)|(data[5]>>5),header=(data[1]&1)?7:9;
  if(n===data.length&&((data[2]>>2)&15)===3&&(((data[2]&1)<<2)|(data[3]>>6))===2&&(data[6]&3)===0&&n>header)return data.slice(header);
 }
 return data;
}
async function encodeAudio(buffer,check){
 if(!buffer)return null;
 if(typeof root.AudioEncoder!=='function'||typeof root.AudioData!=='function')throw Error('Для MP4 со звуком требуется Safari 26 или новее.');
 const cfg={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:192000,aac:{format:'aac'}};
 const support=await root.AudioEncoder.isConfigSupported(cfg);
 if(!support.supported)throw Error('Кодировщик AAC недоступен.');
 const track={kind:'audio',scale:48000,samples:[],config:aacConfig(null)};let failed=null;
 const enc=new root.AudioEncoder({output(c,meta){
  try{
   const desc=meta?.decoderConfig;
   if(desc?.sampleRate&&desc.sampleRate!==48000)throw Error('AAC: частота кодировщика не 48 кГц.');
   if(desc?.numberOfChannels&&desc.numberOfChannels!==2)throw Error('AAC: кодировщик не вернул стерео.');
   if(desc?.description)track.config=aacConfig(desc.description);
   const data=rawAAC(c);if(!data.length)throw Error('AAC: пустой аудиокадр.');
   track.samples.push({data,duration:1024,timestamp:c.timestamp});
  }catch(e){failed=e;}
 },error(e){failed=e;}});
 try{
  enc.configure(cfg);
  for(let at=0;at<buffer.length;at+=1024){
   check();if(failed)throw failed;
   const pcm=new Float32Array(2048),n=Math.min(1024,buffer.length-at);
   for(let ch=0;ch<2;ch++)pcm.set(buffer.getChannelData(ch).subarray(at,at+n),1024*ch);
   const a=new root.AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:1024,numberOfChannels:2,timestamp:Math.round(at*1e6/48000),data:pcm});
   try{enc.encode(a);}finally{a.close();}
   // Never reset the AAC encoder in the middle of continuous audio.
   if(Number(enc.encodeQueueSize)>48){
    const until=Date.now()+20000;
    while(Number(enc.encodeQueueSize)>24){check();if(failed)throw failed;if(Date.now()>until)throw Error('AAC: очередь кодировщика не освобождается.');await new Promise(r=>setTimeout(r,10));}
   }
  }
  await timeout(enc.flush(),20000,'AAC: кодировщик перестал отвечать.');
  if(failed)throw failed;
  if(track.samples.length<Math.ceil(buffer.length/1024))throw Error('AAC: получено '+track.samples.length+' аудиокадров, требуется минимум '+Math.ceil(buffer.length/1024)+'.');
  track.inputLevel=audioLevel(buffer);
  return track;
 }finally{if(enc.state!=='closed')enc.close();}
}
// Decode the same AAC sample table and description that will be written into
// the final MP4. This catches a silent track even if AudioEncoder reports success.
async function verifyAudio(track,duration,check){
 if(!track?.samples?.length)throw Error('Звуковая дорожка не создана.');
 const Context=root.OfflineAudioContext||root.webkitOfflineAudioContext;
 const ctx=new Context(2,1,48000);
 const bytes=await new Blob(packTracks([track],Math.round(duration*movieScale)),{type:'audio/mp4'}).arrayBuffer();
 check();
 let decoded;
 try{decoded=await timeout(ctx.decodeAudioData(bytes),30000,'AAC: проверка звука не завершилась.');}
 catch(e){throw Error('AAC: созданная звуковая дорожка не декодируется ('+e.message+').');}
 check();
 const level=audioLevel(decoded);
 if(decoded.duration<duration-.12)throw Error('AAC: декодированная звуковая дорожка короче видео.');
 if(track.inputLevel?.peak>.002&&(level.peak<.0002||level.rms<track.inputLevel.rms*.01))throw Error('AAC: кодировщик вернул тишину вместо исходного звука.');
 return {seconds:decoded.duration,...level};
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
async function mixAudio(opts){
 const {duration,clips,mix,main,extra,check,effectAt}=opts;
 const Context=root.OfflineAudioContext||root.webkitOfflineAudioContext;
 if(!Context)throw Error('Офлайн обработка звука недоступна.');
 const frames=Math.ceil(duration*48000);
 if(frames>48000*300)throw Error('Покадровый звук ограничен 5 минутами для защиты памяти iPhone.');
 const ctx=new Context(2,Math.max(1,frames),48000),bus=ctx.createGain();
 if(effectAt){
  // Reuse the same TapeAudio parameter automation as playback on an offline graph.
  const tape=root.VHSVideoTapeAudio.create(null);let clock=0,maxCurve=null,maxDrive=0;
  Object.assign(tape,{connected:true,ctx:{get currentTime(){return clock;}},filter:ctx.createBiquadFilter(),delay:ctx.createDelay(.25),saturator:ctx.createWaveShaper(),gain:ctx.createGain(),dry:ctx.createGain(),wet:ctx.createGain(),noiseGain:ctx.createGain()});
  bus.connect(tape.dry);tape.dry.connect(ctx.destination);
  bus.connect(tape.filter);tape.filter.connect(tape.saturator);tape.saturator.connect(tape.delay);tape.delay.connect(tape.gain);tape.gain.connect(tape.wet);tape.wet.connect(ctx.destination);
  tape.dry.gain.value=1;tape.wet.gain.value=0;tape.noiseGain.gain.value=0;
  const noise=ctx.createBuffer(1,96000,48000),data=noise.getChannelData(0);let seed=73811;
  for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}
  const ns=ctx.createBufferSource(),hp=ctx.createBiquadFilter();ns.buffer=noise;ns.loop=true;hp.type='highpass';hp.frequency.value=670;ns.connect(hp);hp.connect(tape.noiseGain);tape.noiseGain.connect(ctx.destination);ns.start();
  for(let t=0;t<duration;t+=.04){clock=t;const cfg=effectAt(t);tape.update(cfg.settings,cfg.time,true);const curve=tape.saturator.curve;if(curve&&Math.abs(curve[192])>maxDrive){maxDrive=Math.abs(curve[192]);maxCurve=curve;}}
  tape.saturator.curve=maxCurve;
 }else bus.connect(ctx.destination);
 let expectedSignal=false;
 function schedule(buffer,at,start,end,loop,volume,fadeIn=0,fadeOut=0){
  if(!buffer||volume<=0||at>=duration)return;
  start=clamp(start||0,0,Math.max(0,buffer.duration-.001));end=end>0?clamp(end,start+.001,buffer.duration):buffer.duration;
  const span=end-start;if(span<=0)return;
  at=Math.max(0,at||0);const length=Math.min(duration-at,loop?duration-at:span);if(length<=0)return;
  if(volume>0&&audioLevel(buffer,start,Math.min(end,start+length)).peak*volume>.002)expectedSignal=true;
  const n=ctx.createBufferSource(),g=ctx.createGain();n.buffer=buffer;n.loop=!!loop;
  if(loop){n.loopStart=start;n.loopEnd=end;}
  n.connect(g);g.connect(bus);g.gain.value=volume;
  if(fadeIn>0||fadeOut>0){
   const env=p=>volume*clamp(Math.min(1,fadeIn>0?p/fadeIn:1,fadeOut>0?(span-p)/fadeOut:1),0,1);
   for(let t=0;t<length;t+=.025)g.gain.setValueAtTime(env(loop?t%span:t),at+t);
  }
  n.start(at,start);n.stop(at+length);
 }
 if(mix.videoEnabled!==false&&mix.videoVolume>0){
  for(const clip of clips){
   check();if(clip.at>=duration)break;
   let buffer=null;
   try{
    const bytes=await root.VHSVideoAudioExtract.extract(clip.file);
    buffer=await ctx.decodeAudioData(bytes);
   }catch(e){
    if(!String(e.message).includes('отсутствует поддерживаемая звуковая дорожка AAC')){
     throw Error('Не удалось подготовить оригинальный звук: '+e.message);
    }
   }
   schedule(buffer,clip.at,clip.start,clip.end,false,mix.videoVolume/100);
  }
 }
 if(main&&mix.musicEnabled!==false)schedule(main,mix.musicStart,mix.musicOffset,mix.musicTrimEnd,mix.musicLoop,mix.musicVolume/100,mix.fadeIn,mix.fadeOut);
 for(const t of extra||[])if(t.enabled!==false)schedule(t.buffer,t.at,t.trimStart,t.trimEnd,t.loop,t.volume/100,t.fadeIn,t.fadeOut);
 check();
 const rendered=await ctx.startRendering();check();
 if(expectedSignal&&audioLevel(rendered).peak<.0002)throw Error('При сведении дорожек потерян исходный звук. Файл не создан.');
 return rendered;
}
function levels(buffer,time){
 if(!buffer)return{bass:0,mid:0,high:0,rms:0,available:false};
 const n=1024,real=new Float64Array(n),imag=new Float64Array(n),a=buffer.getChannelData(0),start=Math.max(0,Math.round(time*buffer.sampleRate)-n/2);
 for(let i=0;i<n;i++)real[i]=(a[start+i]||0)*(.42-.5*Math.cos(2*Math.PI*i/n)+.08*Math.cos(4*Math.PI*i/n));
 for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){const v=real[i];real[i]=real[j];real[j]=v;}}
 for(let size=2;size<=n;size*=2){const h=size/2;for(let j=0;j<h;j++){const c=Math.cos(-2*Math.PI*j/size),s=Math.sin(-2*Math.PI*j/size);for(let i=j;i<n;i+=size){const k=i+h,x=real[k]*c-imag[k]*s,y=real[k]*s+imag[k]*c;real[k]=real[i]-x;imag[k]=imag[i]-y;real[i]+=x;imag[i]+=y;}}}
 function band(lo,hi){const from=Math.ceil(lo*n/buffer.sampleRate),to=Math.max(from+1,Math.ceil(hi*n/buffer.sampleRate));let sum=0;for(let i=from;i<to;i++){const db=20*Math.log10(Math.hypot(real[i],imag[i])/n+1e-12);sum+=clamp((db+100)/70,0,1);}return sum/(to-from);}
 const bass=band(45,200),mid=band(200,2200),high=band(2200,9000);return{bass,mid,high,rms:(bass+mid+high)/3,available:true};
}
root.VHSPreciseExport=Object.freeze({encodeVideo,encodeAudio,mixAudio,levels,muxParts,chooseVideo,timeout,normalizeFrames,aacConfig,verifyAudio,audioLevel,packTracks});
})(globalThis);
