// Per-frame isolated native developer. Its linear WASM heap is reclaimed on worker termination.
import {Card,Wasi} from './engines/mfilm/js/wasi.js';
const BASE=new URL('./engines/mfilm/fos/',import.meta.url);
async function bytes(name){const r=await fetch(new URL(name,BASE));if(!r.ok)throw Error(name+': '+r.status);return new Uint8Array(await r.arrayBuffer())}
self.onmessage=async({data:d})=>{
 let stage='загрузка движка';try{
 const key='LOOK'+String(d.film).padStart(2,'0')+'.LUT';
 const [module,font,films,lut]=await Promise.all([bytes('mfilm.wasm').then(x=>WebAssembly.compile(x)),bytes('FOSFONT.BIN'),bytes('FOSFILMS.BIN'),bytes('tables/'+key)]);
 stage='подготовка негатива';const card=new Card();card.write('out/FOSFONT.BIN',font);card.write('out/FOSFILMS.BIN',films);card.mkdirs('card/DCIM/100CANON');card.mkdirs('card/ML/DARKROOM');
 card.write('card/ML/DARKROOM/'+key,lut);const path='card/DCIM/100CANON/IMG_'+String(d.n).padStart(4,'0')+'.CR2';card.write(path,new Uint8Array(d.raw));d.raw=null;
 const wasi=new Wasi(card,{env:{FOS_CARD:'/card/'},onOut:()=>{}});let ex;
 const web={sleep(){throw Error('Unexpected UI sleep')},now:()=>Math.floor(performance.now()),present(){},palette(){},mode(){},log(){},event(){},clock(ptr,n,date){let a=new Uint8Array(ex.memory.buffer,ptr,n);a.fill(0);a.set(new TextEncoder().encode(date?d.when:d.when.slice(-5)).subarray(0,n-1))}};
 stage='запуск проявочного движка';ex=(await WebAssembly.instantiate(module,{wasi_snapshot_preview1:wasi.imports(),web})).exports;wasi.bind(ex.memory);ex._initialize();ex.web_init();if(ex.pros_preview_init()!==148)throw Error('Каталог плёнок недоступен');
 const when=new Uint8Array(ex.memory.buffer,ex.pros_when_ptr(),20);when.fill(0);when.set(new TextEncoder().encode(d.when).slice(0,19));
 stage='проявка негатива';if(!ex.pros_frame_start(d.film,d.frame,d.n,d.stamp?1:0,d.aperture))throw Error('Не удалось начать проявку');
 try{
  ex.pros_frame_iso(d.isoEV||0,d.isoGrain||1);
  let progress=0,last=-Infinity;
  while(progress<1000){
   progress=ex.pros_frame_step();if(progress<0){let a=new Uint8Array(ex.memory.buffer),i=ex.pros_frame_error(),e=i;while(a[e])e++;throw Error(new TextDecoder().decode(a.subarray(i,e))||'Ошибка проявки')}
   const now=performance.now();if(progress===1000||now-last>=140){last=now;let ptr=d.preview?ex.pros_frame_preview():0;let preview=ptr?new Uint8Array(ex.memory.buffer,ptr,160*106).slice():null;postMessage({kind:'progress',progress,preview:preview?.buffer},preview?[preview.buffer]:[])}
  }
  stage='создание JPEG';const jpg=card.read('card/DCIM/100CANON/PROS.JPG');if(!jpg?.length||jpg[0]!==255||jpg[1]!==216)throw Error('JPEG не создан');
  const out=jpg.slice();postMessage({kind:'done',bytes:out.buffer},[out.buffer])
 }finally{ex.pros_frame_end()}
 }catch(e){postMessage({kind:'error',error:stage+': '+String(e.message||e)})}
};
