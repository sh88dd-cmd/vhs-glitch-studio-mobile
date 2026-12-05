/* VHS Video Lab 0.7 — original deterministic moving film damage.
 * Runs on the small intermediate signal buffer, no image assets/network.
 */
(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rand=(seed,a,b=0)=>{
 let n=((seed|0)^Math.imul(a+1,0x9e3779b1)^Math.imul(b+9,0x85ebca6b))>>>0;
 n^=n>>>16;n=Math.imul(n,0x7feb352d);n^=n>>>15;n=Math.imul(n,0x846ca68b);
 return((n^(n>>>16))>>>0)/4294967296;
};
// Sample the same falloff curve; 8192 samples cover 12 leak widths.
// Beyond 12 widths the original contribution rounds to zero.
const LUT_SIZE=8192,LUT_SCALE=LUT_SIZE/12;
const falloff=new Float32Array(LUT_SIZE+1);
for(let i=0;i<=LUT_SIZE;i++)falloff[i]=Math.exp(-Math.pow(i/LUT_SCALE,1.3));
function edgeAt(v){if(v<=0)return 1;if(v>=LUT_SIZE)return 0;const i=v|0;return falloff[i]+(falloff[i+1]-falloff[i])*(v-i);}
function apply(p,w,h,cfg={}){
 if(!p||p.length!==w*h*4||!cfg.enabled)return p;
 const strength=v=>clamp(Number(v)||0,0,100)/100;
 const leak=strength(cfg.leak),dust=strength(cfg.dust),grain=strength(cfg.grain);
 const scratches=strength(cfg.scratches),flicker=strength(cfg.flicker),halation=strength(cfg.halation);
 if(!Math.max(leak,dust,grain,scratches,flicker,halation))return p;
 const time=Math.max(0,Number(cfg.time)||0),seed=(Number(cfg.seed)||0)>>>0;
 const ft=Math.floor(time*12),slow=Math.floor(time*.75),ty=Math.floor(time*3);
 const globalGain=1+flicker*(.12*Math.sin(time*11)+.075*(rand(seed,ty,99)*2-1));
 const type=['edge-left','edge-right','both','first','random'].includes(cfg.type)?cfg.type:'edge-left';
 const family=type==='random'?Math.floor(rand(seed,slow,3)*4):type==='first'?0:type==='edge-left'?0:type==='edge-right'?1:2;
 const firstFade=type==='first'?clamp(1-time/1.4,0,1):1;
 const motion=Math.sin(time*1.7+seed*.000001)*.025;
 const leakWidth=.045+rand(seed,slow,5)*.07;
 const scratchNumber=Math.round(scratches*7);
 const lines=[];
 for(let i=0;i<scratchNumber;i++){
  const ix=Math.floor(time*.8)+(i*7),x=rand(seed,ix,i)*w;
  lines.push({x,light:rand(seed,ix,i+80)>.62,width:.24+rand(seed,ix,i+25)*1.4});
 }
 const spots=Math.round(dust*35);
 const flecks=[];
 for(let i=0;i<spots;i++)flecks.push({
  x:Math.floor(rand(seed,Math.floor(time*.43)+i*7,109)*w),
  y:Math.floor(rand(seed,Math.floor(time*.43)+i*7,211)*h),
  rad:Math.max(1,Math.floor((.3+rand(seed,i,317)*1.6)*Math.min(w,h)/220)),
  bright:rand(seed,i,519)>.65
 });
 const leaking=leak>0&&firstFade>0;
 if(leaking||halation||grain||globalGain!==1){
  const invW=1/Math.max(1,w),invH=1/Math.max(1,h),step=invW/leakWidth*LUT_SCALE,full=LUT_SCALE/leakWidth;
  const leakPower=leak*firstFade,green=family===1?41:68,blue=family===2?44:7;
  const grainPower=grain*64;
  for(let y=0;y<h;y++){
   const ny=y*invH,wave=Math.sin(ny*13+time*2.2)*.014+motion;
   const variation=(.7+.3*Math.sin(ny*8.5+time*2)+.12*Math.sin(ny*27-time*1.7))*leakPower;
   const offset=-wave*full;
   let i=y*w*4;
   if(leaking&&!halation&&!grain&&globalGain===1){
    // Fast common case: only the edge leak is enabled.
    for(let x=0;x<w;x++,i+=4){
     const u=x*step+offset;
     const shape=family===0?edgeAt(u):family===1?edgeAt(full-u):family===2?Math.max(edgeAt(u),edgeAt(full-u)):.7*(edgeAt(u)+edgeAt(full-u));
     const t=clamp(shape*variation,0,1.1);
     p[i]+=t*168;p[i+1]+=t*green;p[i+2]+=t*blue;
    }
   }else{
    for(let x=0;x<w;x++,i+=4){
     let r=p[i],g=p[i+1],b=p[i+2];
     if(halation){const amp=halation*clamp((.299*r+.587*g+.114*b-145)/110,0,1);r+=amp*32;g+=amp*12;b+=amp*3;}
     if(leaking){const u=x*step+offset;
      const shape=family===0?edgeAt(u):family===1?edgeAt(full-u):family===2?Math.max(edgeAt(u),edgeAt(full-u)):.7*(edgeAt(u)+edgeAt(full-u));
      const t=clamp(shape*variation,0,1.1);r+=t*168;g+=t*green;b+=t*blue;
     }
     const n=grain?(rand(seed,ft,x+y*w)-.5)*grainPower:0;
     p[i]=r*globalGain+n;p[i+1]=g*globalGain+n;p[i+2]=b*globalGain+n;
    }
   }
  }
 }
 for(const s of lines){
  const shift=Math.sin(time*3+s.x*.12)*.9;
  for(let y=0;y<h;y++){
   if(rand(seed,ft+Math.floor(y/15),Math.floor(s.x))<.08)continue;
   const cx=Math.round(s.x+shift+Math.sin(y*.07+time)*.35),start=Math.max(0,cx-Math.floor(s.width));
   for(let x=start;x<=Math.min(w-1,cx+Math.ceil(s.width));x++){
    const k=(y*w+x)*4,adj=s.light?150:-135;
    p[k]=clamp(p[k]+adj*scratches,0,255);
    p[k+1]=clamp(p[k+1]+adj*scratches,0,255);
    p[k+2]=clamp(p[k+2]+adj*scratches,0,255);
   }
  }
 }
 for(const dot of flecks){
  for(let y=Math.max(0,dot.y-dot.rad);y<=Math.min(h-1,dot.y+dot.rad);y++)
  for(let x=Math.max(0,dot.x-dot.rad);x<=Math.min(w-1,dot.x+dot.rad);x++){
   if((x-dot.x)**2+(y-dot.y)**2>dot.rad**2)continue;
   const j=(y*w+x)*4;
   const v=dot.bright?220:13;
   for(let k=0;k<3;k++)p[j+k]=p[j+k]*(1-dust*.85)+v*dust*.85;
  }
 }
 return p;
}
// Full-resolution GPU path for leaks, flicker, halation and grain.
// Dust and scratches use a sparse overlay, avoiding per-pixel shape loops.
function sparseOverlay(w,h,cfg,buffer){
 const strength=v=>clamp(Number(v)||0,0,100)/100;
 const scratches=strength(cfg.scratches),dust=strength(cfg.dust);
 const time=Math.max(0,Number(cfg.time)||0),seed=(Number(cfg.seed)||0)>>>0,ft=Math.floor(time*12);
 const data=buffer&&buffer.length===w*h*4?buffer:new Uint8Array(w*h*4);
 data.fill(0);
 for(let i=0;i<Math.round(scratches*7);i++){
  const ix=Math.floor(time*.8)+i*7,x0=rand(seed,ix,i)*w,light=rand(seed,ix,i+80)>.62,width=.24+rand(seed,ix,i+25)*1.4;
  const shift=Math.sin(time*3+x0*.12)*.9,channel=light?0:1,adj=Math.round((light?150:135)*scratches);
  for(let y=0;y<h;y++){
   if(rand(seed,ft+Math.floor(y/15),Math.floor(x0))<.08)continue;
   const cx=Math.round(x0+shift+Math.sin(y*.07+time)*.35),start=Math.max(0,cx-Math.floor(width)),end=Math.min(w-1,cx+Math.ceil(width));
   for(let x=start;x<=end;x++){const j=(y*w+x)*4+channel;data[j]=Math.min(255,data[j]+adj);}
  }
 }
 for(let i=0;i<Math.round(dust*35);i++){
  const x0=Math.floor(rand(seed,Math.floor(time*.43)+i*7,109)*w),y0=Math.floor(rand(seed,Math.floor(time*.43)+i*7,211)*h),rad=Math.max(1,Math.floor((.3+rand(seed,i,317)*1.6)*Math.min(w,h)/220));
  const value=rand(seed,i,519)>.65?220:13,alpha=dust*.85;
  for(let y=Math.max(0,y0-rad);y<=Math.min(h-1,y0+rad);y++)for(let x=Math.max(0,x0-rad);x<=Math.min(w-1,x0+rad);x++){
   if((x-x0)**2+(y-y0)**2>rad**2)continue;
   const j=(y*w+x)*4;data[j+2]=Math.round(data[j+2]*(1-alpha)+255*alpha);data[j+3]=Math.round(data[j+3]*(1-alpha)+value*alpha);
  }
 }
 return data;
}
function createGPU(){
 let canvas,gl,program,texture,overlayTexture,overlayBuffer,loc,failed=false;
 const vertex='#version 300 es\nin vec2 pos;out vec2 uv;void main(){gl_Position=vec4(pos,0.,1.);uv=vec2(pos.x*.5+.5,.5-pos.y*.5);}';
 const fragment=`#version 300 es
 precision highp float;precision highp int;
 in vec2 uv;out vec4 outColor;uniform sampler2D frame,overlay;uniform int sparse;
 uniform vec2 dims;uniform float time,leak,grain,halation,gain,motion,leakWidth;uniform int family;
 uniform uint seed,ft;
 float randomPixel(uint b){uint n=seed^((ft+1u)*0x9e3779b1u)^((b+9u)*0x85ebca6bu);
 n^=n>>16u;n*=0x7feb352du;n^=n>>15u;n*=0x846ca68bu;n^=n>>16u;return float(n)/4294967296.;}
 void main(){vec4 src=texture(frame,uv);vec3 c=src.rgb*255.;
 vec2 xy=floor(uv*dims);float nx=xy.x/dims.x,ny=xy.y/dims.y;
 if(halation>0.){float a=halation*clamp((dot(c,vec3(.299,.587,.114))-145.)/110.,0.,1.);c+=a*vec3(32.,12.,3.);}
 if(leak>0.){float wave=sin(ny*13.+time*2.2)*.014+motion;
 float l=exp(-pow(max(0.,nx-wave)/leakWidth,1.3)),r=exp(-pow(max(0.,1.-nx+wave)/leakWidth,1.3));
 float shape=family==0?l:family==1?r:family==2?max(l,r):.7*(l+r);
 float t=clamp(shape*(.7+.3*sin(ny*8.5+time*2.)+.12*sin(ny*27.-time*1.7))*leak,0.,1.1);
 c+=t*vec3(168.,family==1?41.:68.,family==2?44.:7.);}
 float n=grain>0.?(randomPixel(uint(xy.x)+uint(xy.y)*uint(dims.x))-.5)*grain*64.:0.;
 c=clamp(c*gain+n,0.,255.);if(sparse==1){vec4 o=texture(overlay,uv);c=clamp(c+255.*(o.r-o.g),0.,255.);c=c*(1.-o.b)+o.a*255.;}
 outColor=vec4(clamp(c/255.,0.,1.),src.a);}`;
 function init(){
  canvas=document.createElement('canvas');gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true});if(!gl)throw Error('WebGL2 unavailable');
  function shader(t,s){const v=gl.createShader(t);gl.shaderSource(v,s);gl.compileShader(v);if(!gl.getShaderParameter(v,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(v));return v;}
  program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'pos');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  overlayTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,overlayTexture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));gl.activeTexture(gl.TEXTURE0);
  loc={};for(const k of ['frame','overlay','sparse','dims','time','leak','grain','halation','gain','motion','leakWidth','family','seed','ft'])loc[k]=gl.getUniformLocation(program,k);
 }
 function render(target,cfg={}){
  if(!cfg.enabled)return true;if(failed)return false;
  const sparse=Number(cfg.dust)>0||Number(cfg.scratches)>0;
  const strength=v=>clamp(Number(v)||0,0,100)/100;
  const time=Math.max(0,Number(cfg.time)||0),seed=(Number(cfg.seed)||0)>>>0,ft=Math.floor(time*12),slow=Math.floor(time*.75),ty=Math.floor(time*3);
  const type=['edge-left','edge-right','both','first','random'].includes(cfg.type)?cfg.type:'edge-left';
  const family=type==='random'?Math.floor(rand(seed,slow,3)*4):type==='first'||type==='edge-left'?0:type==='edge-right'?1:2;
  const leak=strength(cfg.leak)*(type==='first'?clamp(1-time/1.4,0,1):1),grain=strength(cfg.grain),halation=strength(cfg.halation),flicker=strength(cfg.flicker);
  if(!Math.max(leak,grain,halation,flicker)&&!sparse)return true;
  try{
   if(!gl)init();if(gl.isContextLost())return false;
   const w=target.width,h=target.height;if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
   gl.viewport(0,0,w,h);gl.useProgram(program);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,target);
   gl.uniform1i(loc.frame,0);gl.uniform1i(loc.overlay,1);gl.uniform1i(loc.sparse,sparse?1:0);
   if(sparse){overlayBuffer=sparseOverlay(w,h,cfg,overlayBuffer);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,overlayTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,overlayBuffer);gl.activeTexture(gl.TEXTURE0);}
   gl.uniform2f(loc.dims,w,h);gl.uniform1i(loc.family,family);gl.uniform1ui(loc.seed,seed);gl.uniform1ui(loc.ft,ft>>>0);
   for(const [k,v] of Object.entries({time,leak,grain,halation,gain:1+flicker*(.12*Math.sin(time*11)+.075*(rand(seed,ty,99)*2-1)),motion:Math.sin(time*1.7+seed*.000001)*.025,leakWidth:.045+rand(seed,slow,5)*.07}))gl.uniform1f(loc[k],v);
   gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(gl.getError()!==gl.NO_ERROR)throw Error('GPU film damage failed');
   target.getContext('2d').drawImage(canvas,0,0,w,h);return true;
  }catch(e){failed=true;console.warn('Film damage GPU fallback',e);return false;}
 }
 return Object.freeze({render});
}
root.VHSVideoFilmDamage=Object.freeze({apply,createGPU,sparseOverlay});
})(window);
