/* Experimental cast silhouette on an assumed flat background. No depth inference. */
(function(root){
'use strict';
const url='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const C=(v,a,b)=>Math.max(a,Math.min(b,v));
let engine=null,pending=null,input=null,layer=null;
async function prepare(report=()=>{}){
 if(engine)return;if(pending)return pending;
 pending=(async()=>{
  report('Загрузка модели силуэта (~250 КБ) и локального модуля…');
  const base=new URL('../assets/face/',document.baseURI).href;
  let cache,response;try{cache=await caches.open('vhs-video-shadow-model-v1');response=await cache.match(url);}catch{}
  if(!response){const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),20000);try{response=await fetch(url,{credentials:'omit',signal:ctrl.signal});if(!response.ok)throw Error('Модель: HTTP '+response.status);try{await cache?.put(url,response.clone());}catch{}}finally{clearTimeout(timer);}}
  const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length!==249537)throw Error('Неверный размер модели.');
  const {ImageSegmenter,FilesetResolver}=await import(base+'vision_bundle.mjs');
  if(!ImageSegmenter||!FilesetResolver)throw Error('Локальный MediaPipe не содержит ImageSegmenter.');
  const files=await FilesetResolver.forVisionTasks(base+'wasm');
  engine=await ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'IMAGE',outputConfidenceMasks:true,outputCategoryMask:false});
  report('Модель готова. Тень рассчитывается на устройстве.');
 })();try{await pending;}catch(e){pending=null;throw e;}
}
function mask(canvas){
 if(!engine)return null;
 input||=(document.createElement('canvas'));
 const w=canvas.width,h=canvas.height,scale=Math.min(1,512/Math.max(w,h));
 input.width=Math.max(1,Math.round(w*scale));input.height=Math.max(1,Math.round(h*scale));
 input.getContext('2d').drawImage(canvas,0,0,input.width,input.height);
 let result;try{
  result=engine.segment(input);
  const masks=result?.confidenceMasks||[],src=masks[masks.length===2?1:0];if(!src)throw Error('Модель не вернула маску.');
  const raw=src.getAsFloat32Array(),gw=src.width,gh=src.height;
  if(raw.length!==gw*gh)throw Error('Неверный размер маски.');
  const m=new Float32Array(raw.length);let positive=0;
  for(let i=0;i<raw.length;i++){const v=C(raw[i],0,1),t=C((v-.25)/.55,0,1);m[i]=t*t*(3-2*t);if(v>.65)positive++;}
  if(positive<raw.length*.008||positive>raw.length*.97)return null;
  return {m,gw,gh};
 }finally{for(const x of result?.confidenceMasks||[])try{x.close()}catch{}}
}
function sample(m,w,h,x,y){
 if(x<0||y<0||x>w-1||y>h-1)return 0;
 const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),fx=x-x0,fy=y-y0;
 return (m[y0*w+x0]*(1-fx)+m[y0*w+x1]*fx)*(1-fy)+(m[y1*w+x0]*(1-fx)+m[y1*w+x1]*fx)*fy;
}
function shadowAlpha(obj,w,h,s,amount){
 const {m,gw,gh}=obj,min=Math.min(w,h),angle=s.shadowAngle*Math.PI/180;
 const dx=Math.cos(angle)*min*s.shadowOffset/100*.18*gw/w,dy=Math.sin(angle)*min*s.shadowOffset/100*.18*gh/h;
 const radius=Math.max(0,Math.round(Math.min(gw,gh)*s.shadowSoftness/100*.045));
 const shifted=new Float32Array(m.length),tmp=new Float32Array(m.length);
 for(let y=0;y<gh;y++)for(let x=0;x<gw;x++)shifted[y*gw+x]=sample(m,gw,gh,x-dx,y-dy);
 if(radius){
  const n=2*radius+1;
  for(let pass=0;pass<2;pass++){
   for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){let sum=0;for(let k=-radius;k<=radius;k++)sum+=shifted[y*gw+C(x+k,0,gw-1)];tmp[y*gw+x]=sum/n;}
   for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){let sum=0;for(let k=-radius;k<=radius;k++)sum+=tmp[C(y+k,0,gh-1)*gw+x];shifted[y*gw+x]=sum/n;}
  }
 }
 const alpha=new Uint8ClampedArray(m.length);
 for(let i=0;i<m.length;i++)alpha[i]=255*shifted[i]*(1-m[i])*s.shadowOpacity/100*amount;
 return alpha;
}
function paint(canvas,obj,s,amount){
 if(!obj||amount<=0||s.shadowOpacity<=0)return;
 const {gw,gh}=obj;layer||=document.createElement('canvas');if(layer.width!==gw)layer.width=gw;if(layer.height!==gh)layer.height=gh;
 const ctx=layer.getContext('2d'),im=ctx.createImageData(gw,gh),alpha=shadowAlpha(obj,canvas.width,canvas.height,s,amount);
 for(let i=0;i<alpha.length;i++)im.data[i*4+3]=alpha[i];
 ctx.putImageData(im,0,0);const out=canvas.getContext('2d');out.save();out.globalCompositeOperation='source-over';out.imageSmoothingEnabled=true;out.drawImage(layer,0,0,canvas.width,canvas.height);out.restore();
}
root.VHSVideoFlashShadow=Object.freeze({prepare,ready:()=>!!engine,mask,paint,shadowAlpha});
})(globalThis);
