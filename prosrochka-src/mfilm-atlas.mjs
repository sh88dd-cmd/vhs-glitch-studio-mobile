// Render original M-FILM canisters at build time. No network or runtime synthesis.
import {readFileSync,writeFileSync} from 'node:fs';
import {Card,Wasi} from '../prosrochka/engines/mfilm/js/wasi.js';
const base=new URL('../prosrochka/engines/mfilm/fos/',import.meta.url);
const file=n=>readFileSync(new URL(n,base));
const card=new Card();card.write('out/FOSFONT.BIN',file('FOSFONT.BIN'));card.write('out/FOSFILMS.BIN',file('FOSFILMS.BIN'));card.mkdirs('card/DCIM/100CANON');card.mkdirs('card/ML/DARKROOM');
const wasi=new Wasi(card,{env:{FOS_CARD:'/card/'},onOut:()=>{}});let ex;
const web={sleep(){throw Error('unexpected UI sleep')},now:()=>0,present(){},palette(){},mode(){},log(){},event(){},clock(ptr,n){new Uint8Array(ex.memory.buffer,ptr,n).fill(0)}};
ex=(await WebAssembly.instantiate(await WebAssembly.compile(file('mfilm.wasm')),{wasi_snapshot_preview1:wasi.imports(),web})).exports;
wasi.bind(ex.memory);ex._initialize();ex.web_init();if(ex.pros_preview_init()!==148)throw Error('Native catalog count');
function str(p){let a=new Uint8Array(ex.memory.buffer),e=p;while(a[e])e++;return new TextDecoder().decode(a.subarray(p,e))}
const ids=new Map(Array.from({length:148},(_,i)=>[str(ex.pros_film_key(i)),i]));
const films=JSON.parse(file('films.json')).flatMap(g=>g.films.map(f=>({...f,id:ids.get(f.key),shelf:g.shelf})));
if(films.length!==148||new Set(films.map(f=>f.id)).size!==148||films.some(f=>!Number.isInteger(f.id)))throw Error('Catalog mismatch');
const tw=88,th=70,cols=10,rows=Math.ceil(films.length/cols),aw=tw*cols,ah=th*rows,out=new Uint8Array(aw*ah*4);
for(let n=0;n<films.length;n++){
 const ptr=ex.pros_can_pixels(-1,films[n].id,-1,36),pal=new Uint32Array(ex.memory.buffer,ex.pros_can_palette(),256),px=new Uint8Array(ex.memory.buffer,ptr,720*480);
 let x0=720,y0=480,x1=0,y1=0;
 for(let y=0;y<480;y++)for(let x=0;x<720;x++)if(px[y*720+x]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 if(x1<=x0||y1<=y0)throw Error('Empty canister '+films[n].key);
 let scale=Math.min((tw-4)/(x1-x0+1),(th-4)/(y1-y0+1)),w=Math.max(1,Math.round((x1-x0+1)*scale)),h=Math.max(1,Math.round((y1-y0+1)*scale)),ox=n%cols*tw+Math.floor((tw-w)/2),oy=Math.floor(n/cols)*th+Math.floor((th-h)/2);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=px[(y0+Math.min(y1-y0,Math.floor(y/scale)))*720+x0+Math.min(x1-x0,Math.floor(x/scale))];if(!v)continue;let k=((oy+y)*aw+ox+x)*4,p=pal[v];out[k]=(p>>>16)&255;out[k+1]=(p>>>8)&255;out[k+2]=p&255;out[k+3]=255}
}
const dir=new URL('../prosrochka/engines/zrno/',import.meta.url);writeFileSync(new URL('mfilm-cans.rgba',dir),out);writeFileSync(new URL('mfilm-catalog.json',dir),JSON.stringify({tw,th,cols,rows,films}));
console.log('148 matching native film keys and original canisters generated');
