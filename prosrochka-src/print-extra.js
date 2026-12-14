// Local artistic print-process simulations; never changes original Zrno engines.
function prosPrint(p,w,h,style,opts,seed){
 const n=style-7,cl=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
 const [size,contrast,texture,strength,paper,ink,shift]=opts||[45,50,35,100,0,0,25];
 const scale=Math.max(1,Math.min(w,h)/850),cell=Math.max(2,Math.round((2+size*.12)*scale)),gr=texture/100,amount=strength/100,mis=Math.round(shift/100*cell*.75),ct=.65+contrast*.014;
 const palettes=[[0,0,0],[20,19,18],[42,54,112],[121,36,37],[61,86,59],[82,44,26]];
 const papers=[[247,244,234],[255,255,255],[227,211,175],[214,218,216]];
 const defaults=[[250,245,230],[235,225,199],[249,244,231],[245,234,213],[247,243,232],[244,233,215],[248,248,241],[241,243,235],[245,238,218],[235,220,184],[234,241,232],[193,188,171],[240,225,200],[243,239,229],[247,231,201],[242,239,227],[243,231,211],[238,229,207]];
 const dyes=[[25,24,23],[30,28,25],[31,26,22],[22,25,24],[58,49,42],[39,31,26],[28,26,26],[52,49,45],[55,38,53],[159,37,33],[14,52,101],[41,41,38],[95,53,29],[46,44,40],[119,77,43],[26,22,19],[70,48,31],[78,64,43]];
 let bg=paper?papers[paper]:defaults[n],fg=ink?palettes[ink]:dyes[n];
 const hash=(x,y)=>{let a=Math.imul(x+12345,374761393)^Math.imul(y+6789,668265263)^(seed|0);a=Math.imul(a^(a>>>13),1274126177);return ((a^(a>>>16))>>>0)/4294967295};
 const frac=x=>x-Math.floor(x);
 const dot=(x,y,a,b,d,angle)=>{let u=frac((x*a+y*b)/d)-.5,v=frac((-x*b+y*a)/d)-.5;return cl((Math.sqrt(u*u+v*v)-Math.sqrt(cl(angle)*.34))*(-d)*1.8+.5)};
 const gray=(i)=> (p[i]*.2126+p[i+1]*.7152+p[i+2]*.0722)/255;
 // Immutable compact luminance field and RGB sampling for registration.
 const lum=new Uint8Array(w*h),source=new Uint8Array(p);
 for(let i=0,k=0;i<source.length;i+=4,k++)lum[k]=Math.round(source[i]*.2126+source[i+1]*.7152+source[i+2]*.0722);
 const at=(x,y)=>lum[Math.max(0,Math.min(h-1,y))*w+Math.max(0,Math.min(w-1,x))]/255;
 const luma=(x,y)=>cl((at(x,y)-.5)*ct+.5);
 const smooth=(x,y)=>.5*luma(x,y)+.125*(luma(x-cell,y)+luma(x+cell,y)+luma(x,y-cell)+luma(x,y+cell));
 const q=(v,levels)=>Math.round(cl(v)*(levels-1))/(levels-1);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
   let r=source[k]/255,g=source[k+1]/255,b=source[k+2]/255,l=cl((lum[k/4]/255-.5)*ct+.5),d=1-l,noise=hash(x,y)-.5,fiber=hash(Math.floor(x/Math.max(1,scale)),Math.floor(y/Math.max(1,scale)))-.5;
   let a=d,rr,gg,bb,edge=0;
   switch(n){
    case 0:{let i=(y*w+Math.min(w-1,x+mis))*4,j=(y*w+Math.max(0,x-mis))*4;
      let c=dot(x,y,.966,.259,cell,1-source[i]/255),m=dot(x,y,.259,.966,cell,1-source[j+1]/255),z=dot(x,y,1,0,cell,1-b),black=dot(x,y,.707,.707,cell,Math.min(1-r,1-g,1-b)*.65);
      rr=bg[0]*(1-.79*c)*(1-.13*m)*(1-.80*black);gg=bg[1]*(1-.74*m)*(1-.12*c)*(1-.80*black);bb=bg[2]*(1-.83*z)*(1-.13*m)*(1-.80*black);break}
    case 1:a=dot(x,y,.707,.707,cell,d*.91)+noise*.10*gr;break;
    case 2:{let cx=Math.floor(x/cell),cy=Math.floor(y/cell),dx=frac(x/cell)-hash(cx,cy)*.75-.125,dy=frac(y/cell)-hash(cy,cx)*.75-.125;let v=1-luma(Math.min(w-1,cx*cell),Math.min(h-1,cy*cell));a=cl((Math.sqrt(v)*.48-Math.hypot(dx,dy))*cell*1.6+.5);break}
    case 3:edge=Math.abs(at(x+cell,y)-at(x-cell,y))+Math.abs(at(x,y+cell)-at(x,y-cell));a=cl((d-.48)*5+edge*.9);if(frac((x+y*.3)/cell)<.18&&d>.24&&d<.8)a=Math.max(a,.68);break;
    case 4:a=cl(Math.pow(d,.82)+noise*gr*.52+fiber*.10);break;
    case 5:a=cl((q(d,5)-.08)*1.18+fiber*gr*.42);if(noise> .46&&gr>.15)a*=.4;break;
    case 6:{let v=((x&1)*2+(y&1))*0.25+.125;a=d+noise*.10>v?1:0;break}
    case 7:{let xx=Math.floor(x/cell)*cell,yy=Math.floor(y/cell)*cell;let dd=1-luma(xx,yy);a=dot(x,y,1,0,cell,dd*.7);if(y%cell===0)a*=.45;break}
    case 8:{let t=cl((d-.28)*1.35),u=cl(d*1.1);rr=bg[0]*(1-u)+140*u*(1-t)+fg[0]*t*u;gg=bg[1]*(1-u)+60*u*(1-t)+fg[1]*t*u;bb=bg[2]*(1-u)+64*u*(1-t)+fg[2]*t*u;break}
    case 9:{let z=q(l,4);let c=z<.25?[26,23,22]:z<.6?[164,41,34]:z<.9?[208,158,88]:bg;[rr,gg,bb]=c;break}
    case 10:a=Math.pow(d,.82);break;
    case 11:{let nx=(x-w/2)/(w/2),ny=(y-h/2)/(h/2);a=cl(Math.pow(d,.76)*.89+(nx*nx+ny*ny)*.16+noise*gr*.12);break}
    case 12:a=Math.pow(d,1.28)*.93;break;
    case 13:a=Math.pow(d,.95)*.96;break;
    case 14:a=Math.pow(d,1.18)*.87;break;
    case 15:a=cl(Math.pow(d,.76)*1.07);break;
    case 16:a=cl(d*.72+dot(x,y,.707,.707,cell*.72,d)*.28);break;
    case 17:{let v=q(smooth(x,y),6),u=cl(1-v+fiber*gr*.25);rr=mix(bg[0],source[k]*.64+fg[0]*.36,u);gg=mix(bg[1],source[k+1]*.64+fg[1]*.36,u);bb=mix(bg[2],source[k+2]*.64+fg[2]*.36,u);break}
   }
   if(rr===undefined){a=cl(a);rr=mix(bg[0],fg[0],a);gg=mix(bg[1],fg[1],a);bb=mix(bg[2],fg[2],a)}
   let tex=(noise*16+fiber*12)*gr;p[k]=Math.max(0,Math.min(255,mix(source[k],rr+tex,amount)));p[k+1]=Math.max(0,Math.min(255,mix(source[k+1],gg+tex,amount)));p[k+2]=Math.max(0,Math.min(255,mix(source[k+2],bb+tex,amount)));p[k+3]=255;
 }
}

function prosSilk(p,w,h,o,seed){
 const clamp=(v,l=0,u=1)=>Math.max(l,Math.min(u,v)),rgb=s=>[parseInt(s.slice(1,3),16),parseInt(s.slice(3,5),16),parseInt(s.slice(5,7),16)];
 const count=Math.round(clamp(o.inks||4,2,6)),colors=o.colors.slice(0,count).map(rgb),paper=rgb(o.paper);
 const scale=Math.max(.6,Math.min(w,h)/850),cell=Math.max(2,(2+o.size*.13)*scale),theta=o.angle*Math.PI/180,cs=Math.cos(theta),sn=Math.sin(theta);
 const contrast=.35+o.contrast*.026,gamma=Math.pow(2,(50-o.midtones)/45),bias=(o.brightness-o.threshold)/100;
 const detail=o.detail/100,soft=o.softness/100,alpha=o.opacity/100,density=o.ink/100,tex=o.texture/100,grain=o.grain/100,wear=o.wear/100,shift=o.shift*.10*scale;
 const hash=(x,y,salt=0)=>{let n=Math.imul(x+123,374761393)^Math.imul(y+257,668265263)^(seed|0)^Math.imul(salt+1,1442695041);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295};
 const gray=new Uint8Array(w*h),source=new Uint8Array(p);
 for(let k=0,i=0;k<gray.length;k++,i+=4){const r=source[i],g=source[i+1],b=source[i+2];gray[k]=o.channel===1?r:o.channel===2?g:o.channel===3?b:o.channel===4?Math.max(r,g,b)-Math.min(r,g,b):Math.round(.2126*r+.7152*g+.0722*b)}
 const toneLut=new Float32Array(256);for(let n=0;n<256;n++)toneLut[n]=Math.pow(clamp((n/255-.5)*contrast+.5+bias),gamma)*(count-1);
 const offsets=colors.map((_,n)=>[Math.round(Math.cos(n*2.39)*shift),Math.round(Math.sin(n*2.39)*shift)]);
 const tone=(x,y)=>toneLut[gray[clamp(y,0,h-1)*w+clamp(x,0,w-1)]],period=n=>n-Math.floor(n);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
  const i=k*4,raw=toneLut[gray[k]],average=detail===0?raw:(tone(x-1,y)+tone(x+1,y)+tone(x,y-1)+tone(x,y+1))*.25;
  let v=clamp(raw+(raw-average)*detail,0,count-1);
  if(shift>0){const off=offsets[Math.min(count-1,Math.round(v))];v=clamp(v+tone(x+off[0],y+off[1])-raw,0,count-1)}
  const lo=Math.min(count-1,Math.floor(v)),hi=Math.min(count-1,lo+1),f=v-lo;
  let threshold=.5;
  if(o.screen){
   const u=period((x*cs+y*sn)/cell),z=period((-x*sn+y*cs)/cell),dx=Math.abs(u-.5)*2,dy=Math.abs(z-.5)*2;
   if(o.screen===1)threshold=clamp((dx*dx+dy*dy)*.7);
   else if(o.screen===2)threshold=dx;
   else if(o.screen===3)threshold=Math.max(dx,dy);
   else threshold=hash(Math.floor(x/Math.max(1,scale)),Math.floor(y/Math.max(1,scale)),4);
  }
  const n=hash(x,y),paperNoise=tex*((hash(Math.floor(x/Math.max(1,scale*2)),Math.floor(y/Math.max(1,scale*2)),3)-.5)*34+(n-.5)*14);
  threshold=clamp(threshold+(n-.5)*grain*.7);
  const blend=soft?clamp((f-threshold)/Math.max(.01,soft*.8)+.5):Number(f>=threshold);
  const dry=wear>0&&hash(Math.floor(x/Math.max(1,scale*2)),Math.floor(y/Math.max(1,scale*2)),7)>1-wear*.23?wear*.88:0;
  const cover=density*(1-dry);
  for(let c=0;c<3;c++){const ink=colors[lo][c]+(colors[hi][c]-colors[lo][c])*blend;const printed=paper[c]+(ink-paper[c])*cover+paperNoise+(n-.5)*grain*26;p[i+c]=clamp(source[i+c]+(printed-source[i+c])*alpha,0,255)}
  p[i+3]=255
 }
}
