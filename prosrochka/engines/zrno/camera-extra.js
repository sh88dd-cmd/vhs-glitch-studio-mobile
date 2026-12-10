// Camera-style effects, deterministic pixel processing, independent of the native kernels.
function prosCamera(p,w,h,o,seed,colorOnly,clock){
 o=o||{};const mode=o.style??5,cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,v)=>{let q=cl((v-a)/(b-a));return q*q*(3-2*q)};
 const amount=cl((o.amount??100)/100),power=cl((o.power??60)/100),grain=cl((o.grain??30)/100),fall=cl((o.fall??55)/100),opt=cl((o.opt??55)/100),warm=(o.warm??0)/100,dir=(o.dir??-55)/100,shadow=cl((o.shadow??35)/100),cx=(o.cx??50)/100,cy=(o.cy??48)/100,copies=cl(o.copies??4,2,7);
 if(!amount)return;
 const src=new Uint8Array(p),short=Math.min(w,h),scale=Math.max(1,short/720),geom=!colorOnly,frame=Math.round(short*(.035+opt*.09));
 const at=(x,y)=>(cl(Math.round(y),0,h-1)*w+cl(Math.round(x),0,w-1))*4;
 const noise=(x,y,z=0)=>{let a=Math.imul(x+12457,374761393)^Math.imul(y+6789,668265263)^(seed|0)^Math.imul(z,2246822519);a=Math.imul(a^(a>>>13),1274126177);return ((a^(a>>>16))>>>0)/4294967295-.5};
 const eyes=Array.isArray(o.eyes)?o.eyes.slice(0,2):[],er=Math.max(1,short*(.001+(o.eyeSize??30)*.00013)),byte=v=>cl(Math.round(v),0,255);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
   let nx=(x-cx*w)/(w*.5),ny=(y-cy*h)/(h*.5),rad=Math.hypot(nx,ny),i=k,border=false,iris=1,flare=0;
   if(geom&&mode===0){
     let f=frame,c=Math.max(2,f*.22),dx=Math.max(f+c-x,0,x-(w-f-c)),dy=Math.max(f+c-y,0,y-(h-f-c));
     border=x<f||x>=w-f||y<f||y>=h-f||Math.hypot(dx,dy)>c;
     if(!border)i=at((x-f)*w/(w-2*f),(y-f)*h/(h-2*f));
   }else if(geom&&(mode===3||mode===4)){
     let X=(x-w*.5)/(short*.5),Y=(y-h*.5)/(short*.5),d=Math.hypot(X,Y);
     if(mode===4){let aperture=.91+opt*.07;iris=1-sm(aperture-.045,aperture+.025,d);let q=.58+opt*.30,f=.62+q*Math.min(1,d*d);i=at(w*.5+X*w*.5*f,h*.5+Y*h*.5*f);flare=Math.exp(-Math.pow((d-aperture+.045)*52,2))*.36}
     else{let f=1-(.10+.18*opt)*Math.min(1,d*d);i=at(w*.5+(x-w*.5)*f,h*.5+(y-h*.5)*f)}
   }else if(geom&&(mode===1||mode===2)){
     let block=Math.max(1,Math.round(scale*(1+opt*4))),tear=mode===1?Math.round(noise(0,Math.floor(y/(scale*14)),1)*opt*scale*6):0;i=at(Math.floor((x+tear)/block)*block,Math.floor(y/block)*block);
   }
   let R=src[i]/255,G=src[i+1]/255,B=src[i+2]/255,L=.2126*R+.7152*G+.0722*B;
   let N=geom?noise(x,y):0,N2=geom?noise(Math.floor(x/scale),Math.floor(y/scale),3):0;
   if(mode===0){
     if(border){let a=.91+N*.035+N2*.018;R=a;G=a*.974;B=a*.885}
     else{let c=1.10+power*.22,v=1-fall*.14*sm(.52,1.35,rad);R=cl((R-.5)*c+.5+(R-L)*.12)*v;G=cl((G-.5)*c+.5+(G-L)*.12)*v;B=cl((B-.5)*c+.5+(B-L)*.12)*v}
   }else if(mode===1){
     let v=cl((L-.5)*(1.12+power*.65)+.50);if(geom)v+=(Math.floor(y/scale)%3===0?-.09:0)*(.4+opt)+noise(0,Math.floor(y/scale),2)*grain*.12;R=v*.97;G=v;B=v*.96;
   }else if(mode===2){
     let spot=Math.max(.10,1-fall*.82*sm(.22,1.5,rad)),v=cl(Math.pow(L,.97-power*.35)*spot*(.85+power*.6));R=v*.96;G=v;B=v*.99;
   }else if(mode===3){
     let v=1-fall*.38*sm(.35,1.4,rad),c=1.05+power*.34;R=cl((R-.5)*c+.47)*v;G=cl((G-.5)*c+.50)*v;B=cl((B-.5)*c+.54)*v;
   }else if(mode===4){
     let v=1-fall*.45*sm(.30,1.20,rad);R=R*v*iris+flare*.85;G=G*v*iris+flare*.70;B=B*v*iris+flare*.46;
   }else{
     // 2-D approximation of foreground and flash falloff; no synthetic face replacement.
     let sky=sm(.03,.20,B-R)*sm(.47,.80,L),skin=sm(.025,.16,R-B)*sm(.20,.56,R),center=1-sm(.25,1.30,Math.hypot(nx*1.07,ny*.80)),subject=cl((.20+.51*center+.31*skin+.13*(1-L))*(1-.80*sky));
     let distance=1-sm(.12,1.55,rad),beam=mode===6?.73+.27*distance:Math.max(.16,distance);
     let light=power*(.35+.65*subject)*beam,ambient=1-shadow*(1-subject)*(.38+fall*.60);
     if(mode===8){let side=cl(.5+nx*(dir<0?-1:1)*(.5+Math.abs(dir)*.65));light*=.13+1.6*side;ambient*=1-shadow*.76*(1-side)}
     if(mode===6){ambient=1-shadow*.22*(1-subject);light*=.85}
     if(mode===7){ambient*=.93;light*=1.13}
     const add=v=>cl(Math.pow(cl(v*ambient),1-light*.32)+light*(1-v)*.30);
     R=add(R);G=add(G);B=add(B);
     if(mode===5||mode===9){R=cl((R-.5)*1.10+.5);G=cl((G-.5)*1.10+.5);B=cl((B-.5)*1.10+.5)}
     if(mode===7){let v=1-(.12+.32*fall)*sm(.30,1.42,rad);R=cl(R*1.035*v+.013);G=cl(G*1.01*v+.018);B=cl(B*.92*v+.018);if(geom){let leak=opt*.36*Math.exp(-x/(short*.037+1))*(.5+.5*cl(1-y/h));R+=leak;G+=leak*.34}}
     if(mode===9&&geom)for(let e of eyes){let dx=x-e[0]*w,dy=y-e[1]*h;if(Math.abs(dx)>er||Math.abs(dy)>er)continue;let a=(1-sm(.40,1,Math.hypot(dx,dy)/er))*(.55+.45*power);R=mix(R,cl(.62+L*.30),a);G=mix(G,.07+L*.22,a);B=mix(B,.055+L*.12,a)}
     if(mode===10&&geom){let shift=short*(.008+.06*opt)/Math.max(1,copies-1),direction=dir<0?-1:1,sr=0,sg=0,sb=0,weight=0;for(let c=1;c<copies;c++){let ii=at(x-direction*shift*c,y-shift*c*.14),a=(copies-c)/copies*.34*power;sr+=src[ii]/255*a;sg+=src[ii+1]/255*a;sb+=src[ii+2]/255*a;weight+=a}if(weight){R=mix(R,sr/weight,cl(weight*.60));G=mix(G,sg/weight,cl(weight*.60));B=mix(B,sb/weight,cl(weight*.60))}}
   }
   if((mode!==0||!border)&&mode!==1&&mode!==2){R+=warm*.065;G+=warm*.013;B-=warm*.065}
   let g=grain*(mode===1||mode===2?.18:mode===7?.13:.052)*(N*.70+N2*.30);
   p[k]=byte(mix(src[k],(R+g)*255,amount));p[k+1]=byte(mix(src[k+1],(G+g)*255,amount));p[k+2]=byte(mix(src[k+2],(B+g)*255,amount));p[k+3]=255;
 }
 if(geom&&o.stamp&&[1,2,3,7].includes(mode))cameraStamp(p,w,h,mode,clock,amount);
}
// Pixel font: avoids browser-dependent text rendering.
const cameraFont={'0':[14,17,19,21,25,17,14],'1':[4,12,4,4,4,4,14],'2':[14,17,1,2,4,8,31],'3':[30,1,1,14,1,1,30],'4':[2,6,10,18,31,2,2],'5':[31,16,16,30,1,1,30],'6':[14,16,16,30,17,17,14],'7':[31,1,2,4,8,8,8],'8':[14,17,17,14,17,17,14],'9':[14,17,17,15,1,1,14],'A':[14,17,17,31,17,17,17],'B':[30,17,17,30,17,17,30],'C':[15,16,16,16,16,16,15],'D':[30,17,17,17,17,17,30],'E':[31,16,16,30,16,16,31],'I':[14,4,4,4,4,4,14],'M':[17,27,21,21,17,17,17],'O':[14,17,17,17,17,17,14],'R':[30,17,17,30,20,18,17],'T':[31,4,4,4,4,4,4],'V':[17,17,17,17,17,10,4],'Y':[17,17,10,4,4,4,4],'-':[0,0,0,31,0,0,0],':':[0,4,4,0,4,4,0]};
function cameraStamp(p,w,h,mode,clock,alpha){let scale=Math.max(1,Math.round(Math.min(w,h)/240)),margin=scale*5,date=String(clock||'').replace(/[^0-9: -]/g,'').slice(0,19),color=mode===7?[255,134,40]:[238,238,238];if(!date)date='00:00:00';if(mode===1&&date.length>=10)date='1995'+date.slice(4);
 function draw(text,X,Y){for(let j=0;j<text.length;j++){let g=cameraFont[text[j]];if(!g)continue;for(let y=0;y<7;y++)for(let x=0;x<5;x++)if(g[y]&(16>>x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){let xx=X+j*6*scale+x*scale+dx,yy=Y+y*scale+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;let i=(yy*w+xx)*4;for(let c=0;c<3;c++)p[i+c]=Math.round(p[i+c]*(1-alpha)+color[c]*alpha)}}}
 if(mode===7)draw(date.slice(0,10),Math.max(margin,w-margin-60*scale),h-margin-7*scale);else{draw(mode===1?'CCTV 1995':mode===2?'CAM 03 IR':'BODYCAM REC',margin,margin);draw(date,Math.max(margin,w-margin-date.length*6*scale),margin+10*scale)}
}
