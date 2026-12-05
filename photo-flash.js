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
// Exposure presets: direct/compact cameras expose the subject and let
// ambient light fall off. Soft/bounced flash retains more room light.
// Each preset uses its own camera-response curve, not just a different gain.
const profiles={
 direct:{ev:1.55,bg:42,sat:.93,curve:'direct'},
 soft:{ev:.85,bg:8,sat:1.00,curve:'soft'},
 hard:{ev:2.55,bg:85,sat:.79,curve:'hard'},
 film:{ev:1.45,bg:35,sat:1.04,curve:'film'},
 dirty:{ev:1.25,bg:14,sat:.72,curve:'dirty'},
 edge:{ev:1.65,bg:48,sat:.95,curve:'edge'},
 double:{ev:1.90,bg:23,sat:.91,curve:'double'},
 random:{ev:1.55,bg:42,sat:.93,curve:'direct'}
};
const tuning={
 direct:{intensity:70,warmth:-8,overexposure:22,contrast:42,halo:8,dust:0},
 soft:{intensity:65,warmth:12,overexposure:5,contrast:8,halo:10,dust:0,highlights:12,softness:92},
 hard:{intensity:88,warmth:-38,overexposure:72,contrast:85,halo:0,dust:0,highlights:85,softness:6},
 film:{intensity:75,warmth:43,overexposure:22,contrast:24,halo:32,dust:0,highlights:30},
 dirty:{intensity:80,warmth:22,overexposure:8,contrast:9,halo:78,dust:65,highlights:16,softness:82},
 edge:{intensity:80,warmth:-8,overexposure:34,contrast:48,halo:8,dust:0,highlights:55},
 double:{intensity:78,warmth:-15,overexposure:42,contrast:32,halo:18,dust:0,highlights:68},
 random:{intensity:75,warmth:0,overexposure:35,contrast:35,halo:24,dust:12,highlights:40}
};
for(const p of presets)Object.assign(p,tuning[p.id],{background:profiles[p.id].bg});
const keys=['intensity','size','softness','warmth','overexposure','contrast','halo','dust','highlights','background'];
const positions=['center','top','bottom','left','right','random'];
function defaults(){return {...presets[0],enabled:false,type:'direct',seed:1837162,batchRandom:false,redEye:false,redEyeStrength:65,subjectMode:'all',algorithm:4};}
function hydrate(s){
 const d=defaults(),x={...d,...(s||{})};
 if(s&&s.algorithm!==4){
  // Reset the defective spatial-mask defaults, including persisted settings.
  const p=presets.find(p=>p.id===s.type)||presets[0];
  Object.assign(x,p,{type:p.id,subjectMode:'all',enabled:!!s.enabled});
 }
 x.algorithm=4;x.subjectMode=['ai','all','manual'].includes(x.subjectMode)?x.subjectMode:'all';
 x.type=presets.some(p=>p.id===x.type)?x.type:'direct';
 x.position=positions.includes(x.position)?x.position:'center';
 for(const k of keys)x[k]=clamp(finite(x[k],d[k]),k==='warmth'?-100:0,100);
 x.redEyeStrength=clamp(finite(x.redEyeStrength,65),0,100);
 x.seed=finite(x.seed,d.seed)>>>0;x.enabled=!!x.enabled;x.batchRandom=!!x.batchRandom;x.redEye=!!x.redEye;
 return x;
}
function choose(s,id){
 const p=presets.find(x=>x.id===id)||presets[0];
 const next={...hydrate(s),...p,type:p.id,enabled:true};
 return next;
}
function rng(seed){let x=seed>>>0;return()=>{x=(x+0x6d2b79f5)|0;let t=Math.imul(x^x>>>15,1|x);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
function resolve(settings,photoSeed,batch){
 const s=hydrate(settings),r=rng((s.seed^(batch&&s.batchRandom?photoSeed>>>0:0))>>>0);
 let type=s.type;
 if(type==='random'){
  const p=presets[Math.floor(r()*7)];type=p.id;
  for(const k of keys){
   const base=presets[7][k],delta=s[k]-base;
   s[k]=clamp(p[k]+delta+(r()-.5)*(k==='warmth'?20:16),k==='warmth'?-100:0,100);
  }
  if(settings.position==='random')s.position=p.position;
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
// Compact edge-aware foreground estimate, based on colour discontinuities and
// user/portrait seed points. This is not a metric depth map or semantic AI.
function estimate(p,w,h,s,opts={}){
 const scale=Math.min(1,96/Math.max(w,h)),gw=Math.max(2,Math.round(w*scale)),gh=Math.max(2,Math.round(h*scale)),n=gw*gh;
 const rgb=new Float32Array(n*3),fg=new Float32Array(n),bg=new Float32Array(n);
 const fseed=new Uint8Array(n),bseed=new Uint8Array(n);
 const manual=s.subjectMode==='manual'&&!opts.batch&&Array.isArray(opts.subjects)&&opts.subjects.length>0;
 const points=manual?opts.subjects:[{x:s.center[0],y:s.center[1],kind:'fg'}];
 const faces=!opts.batch&&s.subjectMode==='auto'?(opts.faces||[]):[];
 for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
  const i=y*gw+x,u=(x+.5)/gw,v=(y+.5)/gh;
  const px=Math.min(w-1,Math.floor(u*w)),py=Math.min(h-1,Math.floor(v*h)),j=(py*w+px)*4;
  rgb[i*3]=p[j]/255;rgb[i*3+1]=p[j+1]/255;rgb[i*3+2]=p[j+2]/255;
  const rx=.14+s.size/100*.10,ry=rx*(gw/gh);
  for(const point of points){
   const dx=(u-point.x)/(manual?.035:rx),dy=(v-point.y)/(manual?.035*gw/gh:Math.max(.09,ry));
   if(dx*dx+dy*dy<1){if(point.kind==='bg')bseed[i]=1;else fseed[i]=1;}
  }
  for(const f of faces){
   const dx=(u-(f.x+f.w*.5))/Math.max(.025,f.w*.43),dy=(v-(f.y+f.h*.54))/Math.max(.025,f.h*.48);
   if(dx*dx+dy*dy<1)fseed[i]=1;
  }
  if(!fseed[i]&&(x===0||y===0||x===gw-1||y===gh-1))bseed[i]=1;
  if(bseed[i])fseed[i]=0;
  fg[i]=fseed[i]?0:1e6;bg[i]=bseed[i]?0:1e6;
 }
 if(!fseed.some(Boolean)){const i=Math.floor(gh/2)*gw+Math.floor(gw/2);fg[i]=0;fseed[i]=1;}
 // Multi-pass distance transform; crossing a colour boundary costs much more
 // than travelling inside a similarly coloured surface.
 function edge(i,j){const a=i*3,b=j*3;const dr=rgb[a]-rgb[b],dg=rgb[a+1]-rgb[b+1],db=rgb[a+2]-rgb[b+2];return .65+22*Math.sqrt(dr*dr+dg*dg+db*db);}
 function relax(arr,i,j){const v=arr[j]+edge(i,j);if(v<arr[i])arr[i]=v;}
 for(let pass=0;pass<4;pass++){
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const i=y*gw+x;if(x){relax(fg,i,i-1);relax(bg,i,i-1);}if(y){relax(fg,i,i-gw);relax(bg,i,i-gw);}}
  for(let y=gh-1;y>=0;y--)for(let x=gw-1;x>=0;x--){const i=y*gw+x;if(x<gw-1){relax(fg,i,i+1);relax(bg,i,i+1);}if(y<gh-1){relax(fg,i,i+gw);relax(bg,i,i+gw);}}
 }
 const mask=new Float32Array(n),soft=s.softness/100;
 for(let i=0;i<n;i++){
  const q=bg[i]/Math.max(.00001,fg[i]+bg[i]);
  const t=clamp((q-(.38-soft*.14))/(.24+soft*.28),0,1);
  mask[i]=t*t*(3-2*t);
 }
 return{mask,gw,gh,rgb};
}
const linear=new Float32Array(256);
for(let i=0;i<256;i++){const x=i/255;linear[i]=x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}
const gamma=new Uint8Array(8193);
for(let i=0;i<gamma.length;i++){const x=i/8192;gamma[i]=Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));}
const encode=x=>gamma[Math.round(clamp(x,0,1)*8192)];
function colorWeight(rgb,j,r,g,b){const k=j*3,dr=r-rgb[k],dg=g-rgb[k+1],db=b-rgb[k+2];return 1/(1+18*(dr*dr+dg*dg+db*db));}
// Low-resolution optical scatter generated by the actual bright pixels.
// Two separable box-blur passes approximate a wide lens-scattering PSF.
// No white circles or artificial light sources are added.
function scatterMap(p,w,h){
 const scale=Math.min(1,112/Math.max(w,h)),gw=Math.max(1,Math.round(w*scale)),gh=Math.max(1,Math.round(h*scale));
 let src=new Float32Array(gw*gh),tmp=new Float32Array(src.length);
 let mean=0;
 for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
  const i=(Math.min(h-1,Math.floor((y+.5)*h/gh))*w+Math.min(w-1,Math.floor((x+.5)*w/gw)))*4;
  const l=.2126*linear[p[i]]+.7152*linear[p[i+1]]+.0722*linear[p[i+2]];
  const v=Math.max(0,l-.055);src[y*gw+x]=v;mean+=v;
 }
 mean/=src.length;
 const r=Math.max(2,Math.round(Math.min(gw,gh)*.11)),n=2*r+1;
 for(let pass=0;pass<2;pass++){
  for(let y=0;y<gh;y++){
   let sum=0;for(let k=-r;k<=r;k++)sum+=src[y*gw+clamp(k,0,gw-1)];
   for(let x=0;x<gw;x++){tmp[y*gw+x]=sum/n;sum+=src[y*gw+clamp(x+r+1,0,gw-1)]-src[y*gw+clamp(x-r,0,gw-1)];}
  }
  for(let x=0;x<gw;x++){
   let sum=0;for(let k=-r;k<=r;k++)sum+=tmp[clamp(k,0,gh-1)*gw+x];
   for(let y=0;y<gh;y++){src[y*gw+x]=sum/n;sum+=tmp[clamp(y+r+1,0,gh-1)*gw+x]-tmp[clamp(y-r,0,gh-1)*gw+x];}
  }
 }
 return{data:src,gw,gh,mean};
}
function sampleScatter(s,u,v){
 const x=clamp(u*s.gw-.5,0,s.gw-1),y=clamp(v*s.gh-.5,0,s.gh-1),x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(s.gw-1,x0+1),y1=Math.min(s.gh-1,y0+1),fx=x-x0,fy=y-y0;
 return (s.data[y0*s.gw+x0]*(1-fx)+s.data[y0*s.gw+x1]*fx)*(1-fy)+(s.data[y1*s.gw+x0]*(1-fx)+s.data[y1*s.gw+x1]*fx)*fy;
}
function apply(p,w,h,settings,opts={}){
 if(!active(settings)||!p||p.length!==w*h*4)return p;
 const s=resolve(settings,opts.seed,opts.batch),power=s.intensity/100,soft=s.softness/100;
 const profile=profiles[s.actualType],warm=s.warmth/100,contrast=s.contrast/100,clip=s.overexposure/100,shine=s.highlights/100;
 const manualReady=s.subjectMode==='manual'&&!opts.batch&&opts.subjects?.some(p=>p.kind==='fg')&&opts.subjects?.some(p=>p.kind==='bg');
 // The old automatic centre-seeded mask is NEVER used. A real semantic
 // person mask is optional; missing/uncertain masks fall back to a global curve.
 const ai=s.subjectMode==='ai'&&opts.subjectMask;
 const subject=power>0?(ai|| (manualReady?estimate(p,w,h,s,opts):null)):null;
 const gw=subject?.gw||1,gh=subject?.gh||1,mask=subject?.mask,rgb=subject?.rgb;
 const fgGain=2**(profile.ev*power),ambient=2**(-1.35*power*s.background/100);
 const shadow=power*s.background/100, saturation=1+(profile.sat-1)*power;
 const scatter=power>0&&(s.actualType==='dirty'||s.actualType==='film')&&s.halo>0?scatterMap(p,w,h):null;
 const eyes=s.redEye&&!opts.batch?(opts.eyes||[]).filter(e=>Number.isFinite(e.x)&&Number.isFinite(e.y)):[];
 const eyeRadius=.0025+clamp(finite(opts.eyeSize,6),3,50)/1000,aspectX=w/Math.min(w,h),aspectY=h/Math.min(w,h);
 const gx=new Float32Array(w);for(let x=0;x<w;x++)gx[x]=clamp((x+.5)/w*gw-.5,0,gw-1);
 for(let y=0;y<h;y++){
  const gy=clamp((y+.5)/h*gh-.5,0,gh-1),y0=Math.floor(gy),y1=Math.min(gh-1,y0+1),fy=gy-y0;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4;if(!p[i+3])continue;
   const sr=p[i],sg=p[i+1],sb=p[i+2];
   const r=linear[sr],g=linear[sg],b=linear[sb],l=.2126*r+.7152*g+.0722*b;
   if(power>0){
    let near=1;
    if(subject){
     const x0=Math.floor(gx[x]),x1=Math.min(gw-1,x0+1),fx=gx[x]-x0;
     const i0=y0*gw+x0,i1=y0*gw+x1,i2=y1*gw+x0,i3=y1*gw+x1;
     const rr=sr/255,gg=sg/255,bb=sb/255;
     const a0=(1-fx)*(1-fy)*(rgb?colorWeight(rgb,i0,rr,gg,bb):1),a1=fx*(1-fy)*(rgb?colorWeight(rgb,i1,rr,gg,bb):1),a2=(1-fx)*fy*(rgb?colorWeight(rgb,i2,rr,gg,bb):1),a3=fx*fy*(rgb?colorWeight(rgb,i3,rr,gg,bb):1);
     near=clamp((a0*mask[i0]+a1*mask[i1]+a2*mask[i2]+a3*mask[i3])/Math.max(1e-8,a0+a1+a2+a3),0,1);
     // Keep the correction conservative at segmentation boundaries; even
     // uncertain pixels retain some bounced light, not a cut-out silhouette.
     near=.28+.72*near;
    }
    // A broad flash is not a torch. Direct/soft/film/dirty presets have
    // no position-dependent illumination at all. Only edge flash has a
    // shallow directional gradient (at most ~0.3 EV); no hard circles.
    let direction=1;
    if(s.actualType==='edge'){
     const xnorm=(x+.5)/w,ynorm=(y+.5)/h;
     const d=s.position==='top'?ynorm:s.position==='bottom'?1-ynorm:s.position==='right'?1-xnorm:xnorm;
     direction=1-(.10+.12*(1-soft))*d*(1-s.size/200);
    }
    // Different tone responses for different flash technologies.
    const toe=.014+(.035+shadow*.065)*(1-soft*.55);
    const response=l/(l+toe);
    const local=subject?near:1;
    let gain=(1+(fgGain-1)*response*direction*local)*(1-shadow*(1-response)*.65)*(subject?ambient+(1-ambient)*near:1);
    let lift=0,scatterLight=0,shoulderKnee=.63+clip*.27,detail=1+power*contrast*.11*(l-.28);
    switch(profile.curve){
     case 'soft':
      // Bounced/large source: open shadows, compress highlights, retain ambient.
      gain=(1+(fgGain-1)*(.55+.45*response)*local)*(subject?.65+.35*near:1);
      lift=power*(.012+.023*soft)*(1-l)*(1-l);
      shoulderKnee=.46+clip*.22;detail=1;break;
     case 'hard':
      // Small direct xenon flash: steep toe, bright specular response, cold white.
      gain*=1-power*shadow*.95*(1-clamp(l/.16,0,1));
      gain*=1+power*contrast*.40*clamp((l-.07)/.36,0,1);
      shoulderKnee=.80+clip*.18;detail=1+power*contrast*.22*(l-.20);break;
     case 'film':
      lift=power*.009*(1-l);shoulderKnee=.52+clip*.23;
      if(scatter)scatterLight=power*s.halo/100*sampleScatter(scatter,(x+.5)/w,(y+.5)/h)*.12;
      break;
     case 'dirty':
      // Dirty optics: broad highlight-driven veiling glare and reduced
      // microcontrast. Scattered light comes from the source image, never spots.
      gain=(1+(fgGain-1)*(.35+.65*response)*local)*(.88+.12*near);
      shoulderKnee=.43+clip*.24;detail=1;
      if(scatter){
       const localScatter=sampleScatter(scatter,(x+.5)/w,(y+.5)/h);
       scatterLight=power*s.halo/100*(.55*localScatter+.24*scatter.mean);
       lift=power*(s.dust/100)*(.014+.028*scatter.mean)*(1-l);
       gain*=1-power*s.dust/100*.24;
      }
      break;
     case 'double':
      // Two exposures: open dark detail and retain a stronger secondary glint.
      lift=power*.012*(1-l)*(1-l);
      gain*=1+power*shine*.16*response;shoulderKnee=.68+clip*.23;break;
     case 'edge':
      gain*=direction;break;
    }
    const reflect=1+power*shine*(profile.curve==='hard'?.12+.55*l:.025+.15*l)*response;
    const exposure=gain*reflect;
    let rr=(l+(r-l)*saturation)*exposure*(1+warm*.24*power);
    let gg=(l+(g-l)*saturation)*exposure*(1+warm*.035*power);
    let bb=(l+(b-l)*saturation)*exposure*(1-warm*.28*power);
    const peak=Math.max(rr,gg,bb),knee=shoulderKnee;
    const t=Math.max(0,peak-knee),roll=peak>knee?(knee+(1-knee)*t/(t+1-knee))/Math.max(peak,1e-8):1;
    const strength=Math.min(1,power*2.8);
    const dirtyTint=profile.curve==='dirty';
    const sr2=encode(rr*roll*detail+lift+scatterLight*(dirtyTint?1.06:1.3));
    const sg2=encode(gg*roll*detail+lift+scatterLight*(dirtyTint?1.03:.7));
    const sb2=encode(bb*roll*detail+lift+scatterLight*(dirtyTint?.82:.48));
    p[i]=Math.round(sr*(1-strength)+sr2*strength);
    p[i+1]=Math.round(sg*(1-strength)+sg2*strength);
    p[i+2]=Math.round(sb*(1-strength)+sb2*strength);
   }
   for(const e of eyes){
    const dx=((x+.5)/w-e.x)*aspectX/eyeRadius,ey=((y+.5)/h-e.y)*aspectY/eyeRadius,d2=dx*dx+ey*ey;
    if(d2>=1)continue;
    const a=(1-d2)*s.redEyeStrength/100*(1-clamp(l-.65,0,.35)/.35);
    p[i]=clamp(p[i]+(195-p[i])*a,0,255);p[i+1]*=1-.63*a;p[i+2]*=1-.62*a;
   }
  }
 }

 return p;
}
root.VHSPhotoFlash=Object.freeze({presets,defaults,hydrate,choose,resolve,active,apply,estimate,scatterMap});
})(globalThis);
