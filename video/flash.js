/* Video flash: independent copy of PHOTO VHS 1.8.30, with timed envelopes.
 * GPU path preserves full output resolution; pixel path is the fallback.
 */
(function(root){
'use strict';
const P=root.VHSVideoFlashPixels,C=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,d)=>Number.isFinite(Number(v))?Number(v):d;
function defaults(){return{look:P.defaults(),mode:'steady',interval:2,duration:.18,sensitivity:60,shadow:false,shadowAngle:45,shadowOffset:35,shadowSoftness:40,shadowOpacity:55};}
function hydrate(s){const x={...defaults(),...(s||{})};x.look=P.hydrate(x.look);
 x.mode=['steady','pulse','random','music'].includes(x.mode)?x.mode:'steady';
 x.interval=C(finite(x.interval,2),.8,12);x.duration=C(finite(x.duration,.18),.08,.65);x.sensitivity=C(finite(x.sensitivity,60),0,100);
 x.shadow=!!x.shadow;x.shadowAngle=C(finite(x.shadowAngle,45),0,359);
 for(const k of ['shadowOffset','shadowSoftness','shadowOpacity'])x[k]=C(finite(x[k],defaults()[k]),0,100);
 return x;
}
function active(s){return !!(s?.look?.enabled&&Number(s.look.intensity)>0);}
function music(s){return active(s)&&s.mode==='music';}
function hash(n){n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return((n^(n>>>16))>>>0)/4294967296;}
function envelope(s,t,levels){
 if(!active(s))return 0;
 t=Math.max(0,finite(t,0));if(s.mode==='steady')return 1;
 if(s.mode==='music'){
  if(!levels?.available)return 0;
  // Broad musical response; no frame-to-frame random flash.
  const gate=.65-.48*s.sensitivity/100;
  const level=.80*finite(levels.bass,0)+.20*finite(levels.high,0);
  const x=C((level-gate)/Math.max(.16,1-gate),0,1);
  return x*x*(3-2*x);
 }
 const slot=Math.floor(t/s.interval),phase=t-slot*s.interval;
 const offset=s.mode==='random'?hash(slot^(s.look.seed>>>0))*Math.max(0,s.interval-s.duration-.08):0;
 const dt=phase-offset,amp=s.mode==='random'?.65+.35*hash(slot+((s.look.seed>>>0)^0x32f97)):1;
 if(dt<0||dt>=s.duration)return 0;
 // Brief attack, then a soft decay at the same time in preview and export.
 const attack=Math.min(.025,s.duration*.25),rise=dt<attack?dt/attack:1;
 return amp*rise*Math.pow(C((s.duration-dt)/Math.max(.001,s.duration-attack),0,1),.7);
}
let gpu=null,disabled=false;
const V='attribute vec2 pos; varying vec2 uv; void main(){gl_Position=vec4(pos,0.,1.);uv=vec2(pos.x*.5+.5,.5-pos.y*.5);}';
const F=`precision highp float; varying vec2 uv; uniform sampler2D tex;
uniform vec2 aspect,center,second; uniform float radius,power,soft,warm,contrast,clip,halo,shine,dust;
uniform int kind,classic; uniform vec4 spots[12];
void main(){
 vec4 src=texture2D(tex,uv); vec3 rgb=src.rgb;
 vec2 v=(uv-center)*aspect/radius; float d=dot(v,v),beam=exp(-d*(1.9-soft*1.35));
 if(kind==2)beam=pow(beam,1.8);
 if(kind==1)beam=classic==1?.22+.78*beam:.48+.52*beam;
 if(kind==6){vec2 q=(uv-second)*aspect/radius;beam=min(1.35,beam+.58*exp(-dot(q,q)*1.7));}
 float l=dot(rgb,vec3(.2126,.7152,.0722)),lit=power*beam*(.23+.77*sqrt(l));
 float ambient=1.-power*contrast*(1.-min(1.,beam))*.72;
 float gain=ambient*(1.+lit*(1.10+clip*1.5));
 float lift=lit*(.032+soft*.075),spec=power*beam*shine*pow(l,3.)*.42;
 float bloom=power*halo*(.033*exp(-d*.65)+pow(l,5.)*beam*.12);
 if(classic==0){
  if(kind==1){gain=ambient*(1.+lit*(.82+clip*.7));spec*=.38;lift*=.75;}
  if(kind==2){gain*=1.+lit*.23;lift*=.42;spec*=1.24;}
  if(kind==4){gain=1.+(gain-1.)*.70;lift+=power*halo*.055*(1.-l);spec*=.40;bloom*=1.45;rgb=mix(vec3(l),rgb,1.-.18*power*dust);}
 }
 vec3 q=rgb*gain+lift+spec+bloom;q+=(q-.5)*contrast*power*.12;
 if(classic==0&&(kind==1||kind==4)){vec3 t=max(q-.75,0.);q=mix(q,.75+.25*t/(t+.25),step(vec3(.75),q));}
 q=clamp(q*(1.+warm*power*beam*vec3(.19,.025,-.24)),0.,1.);
 if(dust>0.){for(int j=0;j<12;j++){vec4 spot=spots[j];vec2 k=(uv-spot.xy)*aspect/max(spot.z,.001);float a=dot(k,k);
 if(a<1.){float ring=max(0.,1.-abs(sqrt(a)-.73)*5.);float shape=(classic==1||kind!=4)?((1.-a)*.09+ring*.12):((1.-a)*(1.-a)*.16+ring*.045);
 q=mix(q,vec3(1.),power*dust*spot.w*shape);}}}
 gl_FragColor=vec4(q,src.a);
}`;
function makeGPU(){
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{alpha:false,premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false});if(!gl)throw Error('WebGL unavailable');
 function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
 const prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,V));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,F));gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
 gl.useProgram(prog);const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 const pos=gl.getAttribLocation(prog,'pos');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
 const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
 for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
 const loc={};for(const k of ['tex','aspect','center','second','radius','power','soft','warm','contrast','clip','halo','shine','dust','kind','classic','spots[0]'])loc[k]=gl.getUniformLocation(prog,k);
 return{canvas,gl,prog,loc,tex};
}
function drawGPU(target,look){
 if(!gpu)gpu=makeGPU();const {canvas,gl,prog,loc,tex}=gpu,w=target.width,h=target.height;
 if(gl.isContextLost())throw Error('WebGL context lost');
 if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
 gl.viewport(0,0,w,h);gl.useProgram(prog);gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,target);
 if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL texture upload failed');
 const s=P.resolve(look,0,false),power=s.intensity/100,asp=Math.min(w,h),cx=s.center[0],cy=s.center[1];
 gl.uniform1i(loc.tex,0);gl.uniform2f(loc.aspect,w/asp,h/asp);gl.uniform2f(loc.center,cx,cy);gl.uniform2f(loc.second,cx<.5?cx+.40:cx-.35,C(cy+.16,.1,.9));
 for(const [k,v] of Object.entries({radius:.20+s.size/100*.95,power,soft:s.softness/100,warm:s.warmth/100,contrast:s.contrast/100,clip:s.overexposure/100,halo:s.halo/100,shine:s.highlights/100,dust:s.dust/100}))gl.uniform1f(loc[k],v);
 gl.uniform1i(loc.kind,['direct','soft','hard','film','dirty','edge','double'].indexOf(s.actualType));gl.uniform1i(loc.classic,s.classic?1:0);
 gl.uniform4fv(loc['spots[0]'],new Float32Array(s.spots.flatMap(v=>[v.x,v.y,v.radius,v.strength])));
 gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL rendering failed');
 target.getContext('2d').drawImage(canvas,0,0,w,h);
}
function apply(canvas,s,amount){
 if(!active(s)||amount<=.0001)return;
 // Resolve random type once at full preset intensity, then apply the temporal
 // envelope. Otherwise randomisation can accidentally raise zero strength.
 const resolved=P.resolve(s.look,0,false);
 const look={...resolved,type:resolved.actualType,position:resolved.position,intensity:resolved.intensity*C(amount,0,1),enabled:true,redEye:false};
 // Use the original random seed and position by retaining the type when
 // full power; for temporal random looks preserve resolved controls.
 if(s.look.type==='random'){look.position=s.look.position;look.seed=s.look.seed;}
 if(!disabled){try{drawGPU(canvas,look);return;}catch(e){disabled=true;console.warn('Flash GPU fallback',e);}}
 const ctx=canvas.getContext('2d'),img=ctx.getImageData(0,0,canvas.width,canvas.height);
 P.apply(img.data,canvas.width,canvas.height,look);ctx.putImageData(img,0,0);
}
root.VHSVideoFlash=Object.freeze({defaults,hydrate,active,music,envelope,apply,pixels:P,shader:F});
})(globalThis);
