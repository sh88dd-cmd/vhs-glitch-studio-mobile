import {Card,Wasi,WasiExit} from './engines/mfilm/js/wasi.js';
const BASE=new URL('./engines/mfilm/fos/',import.meta.url);
let engine=null,rawModule=null,raw=null,sourceSerial=-1,ready=null;
async function bytes(name){let r=await fetch(new URL(name,BASE));if(!r.ok)throw Error(name+': '+r.status);return new Uint8Array(await r.arrayBuffer())}
async function initialize(){
 if(engine)return engine;
 if(ready)return ready;
 ready=(async()=>{
  const [m,rm,font,films]=await Promise.all([bytes('mfilm.wasm').then(x=>WebAssembly.compile(x)),bytes('mkcr2.wasm').then(x=>WebAssembly.compile(x)),bytes('FOSFONT.BIN'),bytes('FOSFILMS.BIN')]);
  const card=new Card();card.write('out/FOSFONT.BIN',font);card.write('out/FOSFILMS.BIN',films);card.mkdirs('card/DCIM/100CANON');card.mkdirs('card/ML/DARKROOM');
  const wasi=new Wasi(card,{env:{FOS_CARD:'/card/'},onOut:()=>{}});let ex;
  const web={sleep(){throw Error('Unexpected UI sleep in preview')},now:()=>Math.floor(performance.now()),present(){},palette(){},mode(){},log(){},event(){},clock(ptr,n,date){let a=new Uint8Array(ex.memory.buffer,ptr,n);a.fill(0);a.set(new TextEncoder().encode(date?'2026-01-01 12:00':'12:00').subarray(0,n-1))}};
  ex=(await WebAssembly.instantiate(m,{wasi_snapshot_preview1:wasi.imports(),web})).exports;wasi.bind(ex.memory);ex._initialize();ex.web_init();if(!ex.pros_preview_init||ex.pros_preview_init()!==148)throw Error('Не загружен полный каталог плёнок');rawModule=rm;engine={card,ex,tables:new Set()};return engine;
 })();try{return await ready}finally{ready=null}
}
const rawPath='card/DCIM/100CANON/IMG_0001.CR2';
async function prepare(d){
 await initialize();const c=new Card();c.mkdirs('card/DCIM/100CANON');c.write('tmp/shot.ppm',new Uint8Array(d.ppm));let portrait=d.h>d.w,sw=portrait?d.h:d.w,sh=portrait?d.w:d.h;
 const wasi=new Wasi(c,{args:['mkcr2','/'+rawPath,'--sensor',String(sw*2+84)+','+String(sh*2+64)+',84,64','--ppm','/tmp/shot.ppm','--seed','1','--ev','0',...(portrait?['--portrait']:[])],onOut:()=>{}});
 const ex=new WebAssembly.Instance(rawModule,{wasi_snapshot_preview1:wasi.imports()}).exports;wasi.bind(ex.memory);try{ex._start()}catch(e){if(!(e instanceof WasiExit)||e.code)throw e}
 raw=c.read(rawPath)?.slice();if(!raw?.length)throw Error('Не создан негатив для предпросмотра');sourceSerial=d.serial;
}
async function render(d){let {card,ex,tables}=await initialize();if(!raw||sourceSerial!==d.serial)throw Error('Нет исходного фото');let key='LOOK'+String(d.film).padStart(2,'0')+'.LUT';if(!tables.has(key)){card.write('card/ML/DARKROOM/'+key,await bytes('tables/'+key));tables.add(key)}card.write(rawPath,raw);let when=new Uint8Array(ex.memory.buffer,ex.pros_when_ptr(),20);when.fill(0);when.set(new TextEncoder().encode('2026-01-01 12:00'));const jpg='card/DCIM/100CANON/PROS.JPG',bmp='card/ML/DARKROOM/PROS.BMP';
 try{if(!ex.pros_frame_start(d.film,1,1,0,14))throw Error('Не удалось начать проявку примера');ex.pros_frame_iso(0,1);let p=0;while(p<1000){p=ex.pros_frame_step();if(p<0){let a=new Uint8Array(ex.memory.buffer),i=ex.pros_frame_error(),e=i;while(a[e])e++;throw Error(new TextDecoder().decode(a.subarray(i,e))||'Ошибка проявки примера')}}let data=card.read(jpg);if(!data?.length)throw Error('Нет JPEG примера');let result=data.slice();postMessage({kind:'image',id:d.id,serial:d.serial,film:d.film,bytes:result.buffer},[result.buffer])}finally{ex.pros_frame_end();card.nodes.delete(rawPath);card.nodes.delete(jpg);card.nodes.delete(bmp)}
}
let chain=Promise.resolve();self.onmessage=e=>{let d=e.data;chain=chain.then(async()=>{try{if(d.kind==='source'){await prepare(d);postMessage({kind:'ready',serial:d.serial})}else if(d.kind==='render')await render(d)}catch(e){postMessage({kind:'error',serial:d.serial,id:d.id,error:String(e.message||e)})}})};
