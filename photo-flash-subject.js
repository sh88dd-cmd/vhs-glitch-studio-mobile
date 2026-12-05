/* Optional real person/background segmentation, using the existing local MediaPipe runtime.
 * The only external request is a public model download; photos are never transmitted.
 */
(function(root){
'use strict';
const url='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const base=()=>new URL('./assets/face/',document.baseURI).href;
let pending=null,engine=null;
async function load(report){
 if(engine)return engine;if(pending)return pending;
 pending=(async()=>{
  report('Загрузка модели отделения человека от фона…');
  let response,cache;
  try{cache=await caches.open('vhs-photo-flash-model-v1');response=await cache.match(url);}catch{}
  if(!response){response=await fetch(url,{mode:'cors',credentials:'omit',signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Модель: HTTP '+response.status);try{await cache?.put(url,response.clone());}catch{}}
  const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length<10000||bytes.length>1000000)throw Error('Неверный размер модели.');
  const {ImageSegmenter,FilesetResolver}=await import(base()+'vision_bundle.mjs');
  if(!ImageSegmenter||!FilesetResolver)throw Error('Локальная библиотека не поддерживает сегментацию.');
  const files=await FilesetResolver.forVisionTasks(base()+'wasm');
  engine=await ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'IMAGE',outputConfidenceMasks:true,outputCategoryMask:false});
  return engine;
 })();try{return await pending;}catch(e){pending=null;throw e;}
}
async function segment(source,report=()=>{}){
 const model=await load(report);report('Отделяю человека от фона на устройстве…');
 const w=source.naturalWidth||source.videoWidth||source.width,h=source.naturalHeight||source.videoHeight||source.height;
 if(!w||!h)throw Error('Нет изображения.');
 const scale=Math.min(1,768/Math.max(w,h)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
 let result;
 try{
  result=model.segment(canvas);
  const masks=result?.confidenceMasks||[],labels=model.getLabels?.()||[];
  let idx=labels.findIndex(l=>/^(person|selfie|foreground|human)$/i.test(l));
  if(idx<0)idx=masks.length===2?1:masks.length===1?0:-1;
  const src=masks[idx];if(!src)throw Error('Модель не вернула маску человека.');
  const raw=src.getAsFloat32Array(),gw=src.width,gh=src.height;
  if(!gw||!gh||raw.length!==gw*gh)throw Error('Некорректная маска.');
  const mask=new Float32Array(raw.length);let positive=0;
  for(let i=0;i<raw.length;i++){const v=Math.max(0,Math.min(1,raw[i]));const t=Math.max(0,Math.min(1,(v-.18)/.64));mask[i]=t*t*(3-2*t);if(v>.65)positive++;}
  if(positive<raw.length*.012)throw Error('Человек не обнаружен; использую общую коррекцию.');
  return{mask,gw,gh};
 }finally{for(const mask of result?.confidenceMasks||[])try{mask.close();}catch{}try{result?.categoryMask?.close();}catch{}}
}
root.VHSPhotoFlashSubject=Object.freeze({segment});
})(globalThis);
