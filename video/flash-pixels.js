/* PHOTO VHS: deterministic photographic flash, only original pixel processing. */
(function(root){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,d)=>Number.isFinite(Number(v))?Number(v):d;
const presets=[
 {id:'direct',name:'Прямая',intensity:70,size:70,softness:32,warmth:0,overexposure:30,contrast:38,halo:12,dust:0,highlights:42,position:'center'},
 {id:'soft',name:'Мягкая',intensity:48,size:95,softness:85,warmth:5,overexposure:9,contrast:12,halo:18,dust:0,highlights:18,position:'center'},
 {id:'hard',name:'Жёсткая',intensity:94,size:57,softness:12,warmth:-8,overexposure:68,contrast:74,halo:7,dust:0,highlights:78,position:'center'},
 {id:'film',name:'Плёночная',intensity:68,size:78,softness:55,warmth:36,overexposure:29,contrast:29,halo:38,dust:7,highlights:35,position:'center'},
 {id:'dirty',name:'Грязная',intensity:71,size:62,softness:63,warmth:16,overexposure:32,contrast:30,halo:58,dust:70,highlights:28,position:'center'},
 {id:'edge',name:'Краевая',intensity:81,size:54,softness:42,warmth:8,overexposure:39,contrast:35,halo:32,dust:5,highlights:47,position:'left'},
 {id:'double',name:'Двойная',intensity:74,size:56,softness:48,warmth:-4,overexposure:27,contrast:33,halo:31,dust:0,highlights:40,position:'center'},
 {id:'random',name:'Случайная',intensity:75,size:70,softness:45,warmth:0,overexposure:35,contrast:35,halo:24,dust:12,highlights:40,position:'random'}
];
const originalPresets=presets.map(p=>({...p}));
const tuned={soft:{size:100,softness:93,contrast:7,overexposure:8,highlights:12,intensity:53},hard:{size:57,softness:8,contrast:83,overexposure:60,highlights:85,warmth:-14,intensity:94},dirty:{size:79,softness:77,contrast:18,overexposure:20,highlights:24,halo:68,dust:78,intensity:68,warmth:20}};
for(const p of presets)Object.assign(p,tuned[p.id]||{});
const keys=['intensity','size','softness','warmth','overexposure','contrast','halo','dust','highlights'];
const positions=['center','top','bottom','left','right','random'];
function defaults(){return {...presets[0],enabled:false,type:'direct',seed:1837162,batchRandom:false,redEye:false,redEyeStrength:65,classic:false,algorithm:6};}
function hydrate(s){
 const d=defaults(),x={...d,...(s||{})};
 if(s&&s.algorithm!==6){const p=presets.find(p=>p.id===s.type)||presets[0];Object.assign(x,p,{type:p.id,classic:false});}
 x.algorithm=6;x.classic=!!x.classic;
 x.type=presets.some(p=>p.id===x.type)?x.type:'direct';
 x.position=positions.includes(x.position)?x.position:'center';
 for(const k of keys)x[k]=clamp(finite(x[k],d[k]),k==='warmth'?-100:0,100);
 x.redEyeStrength=clamp(finite(x.redEyeStrength,65),0,100);
 x.seed=finite(x.seed,d.seed)>>>0;x.enabled=!!x.enabled;x.batchRandom=!!x.batchRandom;x.redEye=!!x.redEye;
 return x;
}
function choose(s,id){
 const hydrated=hydrate(s),list=hydrated.classic?originalPresets:presets;
 const p=list.find(x=>x.id===id)||list[0];
 const next={...hydrated,...p,type:p.id,enabled:true};
 return next;
}
function rng(seed){let x=seed>>>0;return()=>{x=(x+0x6d2b79f5)|0;let t=Math.imul(x^x>>>15,1|x);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
function resolve(settings,photoSeed,batch){
 const s=hydrate(settings),r=rng((s.seed^(batch&&s.batchRandom?photoSeed>>>0:0))>>>0);
 let type=s.type;
 if(type==='random'){
  const list=s.classic?originalPresets:presets,p=list[Math.floor(r()*7)];type=p.id;
  for(const k of keys){
   const base=list[7][k],delta=s[k]-base;
   s[k]=clamp(p[k]+delta+(r()-.5)*(k==='warmth'?20:16),k==='warmth'?-100:0,100);
  }
  if(settings.position==='random')s.position='random';
 }
 if(batch&&s.batchRandom&&settings.type!=='random'){
  for(const k of ['intensity','size','softness','warmth','overexposure','halo','dust','highlights'])s[k]=clamp(s[k]+(r()-.5)*18,k==='warmth'?-100:0,100);
 }
 const centers={center:[.5,.46],top:[.5,.18],bottom:[.5,.82],left:[.18,.48],right:[.82,.48]};
 let center=s.position==='random'?[.18+.64*r(),.15+.7*r()]:centers[s.position].slice();
 if(batch&&s.batchRandom&&s.position!=='random')center=[clamp(center[0]+(r()-.5)*.12,.05,.95),clamp(center[1]+(r()-.5)*.12,.05,.95)];
 const spots=Array.from({length:12},()=>({x:r(),y:r(),radius:.015+.065*r(),strength:.15+.85*r()}));
 return {...s,actualType:type,center,spots};
}
function active(s){return !!(s?.enabled&&(Number(s.intensity)>0||s.redEye&&Number(s.redEyeStrength)>0));}
function apply(p,w,h,settings,opts={}){
 if(!active(settings)||!p||p.length!==w*h*4)return p;
 const s=opts.resolved||resolve(settings,opts.seed,opts.batch),power=s.intensity/100,soft=s.softness/100;
 const radius=.20+s.size/100*.95,aspectX=w/Math.min(w,h),aspectY=h/Math.min(w,h);
 const cx=s.center[0],cy=s.center[1],secondX=cx<.5?cx+.40:cx-.35,secondY=clamp(cy+.16,.1,.9);
 const warm=s.warmth/100,contrast=s.contrast/100,clip=s.overexposure/100,halo=s.halo/100,shine=s.highlights/100;
 const xs=new Float32Array(w),xs2=new Float32Array(w);
 for(let x=0;x<w;x++){xs[x]=((x+.5)/w-cx)*aspectX/radius;xs2[x]=((x+.5)/w-secondX)*aspectX/radius;}
 const eyes=s.redEye&&!opts.batch?(opts.eyes||[]).filter(e=>Number.isFinite(e.x)&&Number.isFinite(e.y)):[];
 const eyeRadius=.0025+clamp(finite(opts.eyeSize,6),3,50)/1000;
 for(let y=0;y<h;y++){
  const dy=((y+.5)/h-cy)*aspectY/radius,dy2=((y+.5)/h-secondY)*aspectY/radius;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4;if(!p[i+3])continue;
   const d=xs[x]*xs[x]+dy*dy;
   let beam=Math.exp(-d*(1.9-soft*1.35));
   if(s.actualType==='hard')beam=Math.pow(beam,1.8);
   if(s.actualType==='soft')beam=s.classic?.22+.78*beam:.48+.52*beam;
   if(s.actualType==='double')beam=Math.min(1.35,beam+.58*Math.exp(-(xs2[x]*xs2[x]+dy2*dy2)*1.7));
   const r=p[i]/255,g=p[i+1]/255,b=p[i+2]/255,l=.2126*r+.7152*g+.0722*b;
   // Approximate reflectance and falloff, not a reconstruction of actual depth.
   // Preserve original texture using exposure/gamma-like gain rather than an opaque white disk.
   const response=.23+.77*Math.sqrt(l),lit=power*beam*response;
   const ambient=1-power*contrast*(1-Math.min(1,beam))*.72;
   let gain=ambient*(1+lit*(1.10+clip*1.5));
   let lift=lit*(.032+soft*.075),spec=power*beam*shine*Math.pow(l,3)*.42;
   let bloom=power*halo*(.033*Math.exp(-d*.65)+Math.pow(l,5)*beam*.12);
   if(!s.classic){
    if(s.actualType==='soft'){gain=ambient*(1+lit*(.82+clip*.7));spec*=.38;lift*=.75;}
    if(s.actualType==='hard'){gain*=1+lit*.23;lift*=.42;spec*=1.24;}
    if(s.actualType==='dirty'){gain=1+(gain-1)*.70;lift+=power*halo*.055*(1-l);spec*=.40;bloom*=1.45;}
   }
   for(let c=0;c<3;c++){
    const tint=c===0?1+warm*power*beam*.19:c===2?1-warm*power*beam*.24:1+warm*power*beam*.025;
    let v=c===0?r:c===1?g:b;
    if(!s.classic&&s.actualType==='dirty')v=l+(v-l)*(1-.18*power*s.dust/100);
    let q=v*gain+lift+spec+bloom;
    q+=(q-.5)*contrast*power*.12;
    if(!s.classic&&(s.actualType==='soft'||s.actualType==='dirty')&&q>.75){const t=q-.75;q=.75+.25*t/(t+.25);}
    p[i+c]=clamp(q*tint*255,0,255);
   }
   if(eyes.length){
    for(const e of eyes){
     const dx=((x+.5)/w-e.x)*aspectX/eyeRadius,ey=((y+.5)/h-e.y)*aspectY/eyeRadius,d2=dx*dx+ey*ey;
     if(d2>=1)continue;
     const a=(1-d2)*s.redEyeStrength/100*(1-clamp(l-.65,0,.35)/.35);
     p[i]=clamp(p[i]+(195-p[i])*a,0,255);p[i+1]*=1-.63*a;p[i+2]*=1-.62*a;
    }
   }
  }
 }
 if(s.dust>0&&power>0){
  // Sparse translucent lens blemishes, resolution-independent and seeded.
  for(const spot of s.spots){
   const sx=spot.x*w,sy=spot.y*h,rad=spot.radius*Math.min(w,h),rad2=rad*rad;
   for(let y=Math.max(0,Math.floor(sy-rad));y<Math.min(h,Math.ceil(sy+rad));y++)for(let x=Math.max(0,Math.floor(sx-rad));x<Math.min(w,Math.ceil(sx+rad));x++){
    const d=((x-sx)**2+(y-sy)**2)/rad2;if(d>=1)continue;
    const ring=Math.max(0,1-Math.abs(Math.sqrt(d)-.73)*5),a=power*s.dust/100*spot.strength*(s.classic||s.actualType!=='dirty'?((1-d)*.09+ring*.12):((1-d)*(1-d)*.16+ring*.045)),i=(y*w+x)*4;
    if(!p[i+3])continue;for(let c=0;c<3;c++)p[i+c]+= (255-p[i+c])*a;
   }
  }
 }
 return p;
}
root.VHSVideoFlashPixels=Object.freeze({presets,defaults,hydrate,choose,resolve,active,apply});
})(globalThis);
