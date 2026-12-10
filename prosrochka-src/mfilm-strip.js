// One film mode: all M-FILM stocks plus the distinct original ZRNO looks.
(()=>{
const main=document.querySelector('.app>main'),viewer=main.querySelector('.viewer');
const panel=document.createElement('section');panel.id='pros-mfilm-strip';panel.hidden=true;
panel.innerHTML='<div class="mf-caption"><strong id="mf-name">Плёнка</strong><span id="mf-count"></span></div><div id="mf-reel" role="group" aria-label="Все плёнки"></div>';
viewer.after(panel);
const reel=document.getElementById('mf-reel'),name=document.getElementById('mf-name'),count=document.getElementById('mf-count'),select=document.getElementById('look');
const aliases={"PORTRA.LUT":"portra400","VELVIA.LUT":"velvia50","KCHROME.LUT":"kodachrome64","HP5.LUT":"hp5","EKTAR.LUT":"ektar100","P800.LUT":"portra800","F400H.LUT":"pro400h","PROVIA.LUT":"provia100f","ASTIA.LUT":"astia100f","SUPERIA.LUT":"superia200","TRIX.LUT":"trix400","ACROS.LUT":"acros100"};
const originals=LOOKS.slice(),stockKey=k=>'MF_'+k.toUpperCase()+'.LUT';
let catalog=null,loadingCatalog=null,merged=[],photo=null,session=null,scrollTimer=0,ignoreScrollUntil=0,centered='',previewBlob=null,previewSeq=-1,previewId=-1;
const workerURL=new URL('../../preview-worker.js',location.href),fxURL=new URL('worker.js',location.href);
const prefsKey='prosrochka-film-settings-v1';
const fields=['halation','bloom','soft','grain','vignette','leaks','toy','dust','stamp','smode','stext','seed','sharp','hcol'];
function loadPrefs(){try{return JSON.parse(localStorage.getItem(prefsKey)||'null')}catch(e){return null}}
function savePrefs(){if(!photo||!catalog||s.engine!==0)return;try{localStorage.setItem(prefsKey,JSON.stringify({look:s.look,settings:Object.fromEntries(fields.map(k=>[k,s[k]]))}))}catch(e){}}
function normalize(key){return aliases[key]?stockKey(aliases[key]):key}
function selected(){return merged.find(x=>x.value===normalize(s.look))}
window.prosMfilmNormalize=()=>{if(photo&&catalog)s.look=normalize(s.look)};
window.prosMfilmActive=()=>!!photo&&!!selected()?.native;
window.prosNativeLook=()=>originals.some(x=>x[0]===s.look)?s.look:'PORTRA.LUT';
function renderCatalog(){
 const uniqueOriginals=originals.filter(([key])=>!aliases[key]);
 merged=[...catalog.films.map((f,i)=>({...f,value:stockKey(f.key),native:true,atlas:i})),...uniqueOriginals.map(([value,name])=>({value,name,native:false}))];
 if(merged.length!==152||new Set(merged.map(f=>f.value)).size!==merged.length)throw Error('Ошибка объединения каталога');
 for(const f of merged)if(f.native&&!LOOKS.some(x=>x[0]===f.value))LOOKS.push([f.value,f.name]);
 const root=document.createDocumentFragment();
 for(const f of merged){
  const b=document.createElement('button');b.type='button';b.className='mf-can';b.dataset.key=f.value;b.dataset.native=String(f.native);b.setAttribute('aria-label',f.name);b.title=f.name;
  const art=document.createElement('span');art.className=f.native?'mf-art':'mf-z-art';
  if(f.native){art.style.backgroundPosition=(f.atlas%catalog.cols/(catalog.cols-1)*100)+'% '+(Math.floor(f.atlas/catalog.cols)/(catalog.rows-1)*100)+'%'}
  else{art.textContent=f.value==='POLA669.LUT'?'669':f.value==='GOLD17.LUT'?'200':f.value==='BLEACH.LUT'?'B/W':'T&O'}
  const caption=document.createElement('small');caption.textContent=f.name;b.append(art,caption);root.append(b)
 }
 reel.replaceChildren(root);select.replaceChildren(...merged.map(f=>new Option(f.name,f.value)));
 const prefs=loadPrefs();let old=null;try{old=localStorage.getItem('prosrochka-zrno-mfilm-stock')}catch(e){}
 const restored=normalize(prefs?.look|| (old?stockKey(old):s.look));
 s.look=merged.some(f=>f.value===restored)?restored:merged[0].value;
 if(prefs?.settings)for(const k of fields){const v=prefs.settings[k];if(k==='stext'){if(typeof v==='string')s[k]=v.slice(0,24)}else if(Number.isInteger(v)&&v>=0&&v<=(k==='seed'?4294967295:k==='stamp'?4:k==='smode'?2:3))s[k]=v}
}
async function ensureCatalog(){
 if(catalog)return catalog;if(loadingCatalog)return loadingCatalog;
 loadingCatalog=(async()=>{let r=await fetch('mfilm-catalog.json');if(!r.ok)throw Error('Каталог плёнок недоступен');let data=await r.json();if(data.films?.length!==148)throw Error('Неполный каталог');catalog=data;renderCatalog();return data})();
 try{return await loadingCatalog}catch(e){catalog=null;name.textContent=e.message;throw e}finally{loadingCatalog=null}
}
function center(b){if(!b||!reel.clientWidth)return;ignoreScrollUntil=performance.now()+180;reel.scrollTo({left:reel.scrollLeft+b.getBoundingClientRect().left+b.clientWidth/2-(reel.getBoundingClientRect().left+reel.clientWidth/2),behavior:'instant'})}
function syncStrip(){
 panel.hidden=!photo||s.engine!==0;
 if(!catalog||!photo)return;
 const f=selected(),key=f?.value||'';
 name.textContent=f?.name||'Плёнка';count.textContent=(merged.indexOf(f)+1)+' / '+merged.length;
 for(const b of reel.children)b.setAttribute('aria-pressed',String(b.dataset.key===key));
 if(!panel.hidden&&centered!==key){centered=key;center([...reel.children].find(b=>b.dataset.key===key))}
 if(panel.hidden)centered='';
 savePrefs();
}
window.prosMfilmSync=syncStrip;
function allowed(){try{return window.parent.prosZFilmCanChange?.()!==false}catch(e){return true}}
function activate(key,fromScroll=false){
 if(!photo||!catalog||!allowed()||s.engine!==0||!merged.some(f=>f.value===key))return;
 if(s.look===key&&s.view!==2)return;
 if(fromScroll)centered=key;s.look=key;if(s.view===2)s.view=0;
 window.parent.prosZFilmChanged?.();document.getElementById('pros-original-image').hidden=true;const b=document.getElementById('pros-original');b.setAttribute('aria-pressed','false');b.textContent='Оригинал';requestRender();
}
select.addEventListener('change',()=>{if(photo&&catalog)window.parent.prosZFilmChanged?.()});
reel.addEventListener('click',e=>{const b=e.target.closest('.mf-can');if(!b)return;activate(b.dataset.key);center(b)});
reel.addEventListener('scroll',()=>{clearTimeout(scrollTimer);if(performance.now()<ignoreScrollUntil)return;scrollTimer=setTimeout(()=>{if(panel.hidden||!allowed()||!reel.clientWidth||performance.now()<ignoreScrollUntil)return;let mid=reel.getBoundingClientRect().left+reel.clientWidth/2,best=null,dist=Infinity;for(const b of reel.children){let r=b.getBoundingClientRect(),d=Math.abs(r.left+r.width/2-mid);if(d<dist){dist=d;best=b}}if(best)activate(best.dataset.key,true)},135)},{passive:true});
function ppm(c,limit){
 const scale=limit?Math.min(1,limit/Math.max(c.width,c.height)):1,w=Math.max(2,Math.floor(c.width*scale/2)*2),h=Math.max(2,Math.floor(c.height*scale/2)*2);
 const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;const g=tmp.getContext('2d',{alpha:false});g.drawImage(c,0,0,w,h);
 const px=g.getImageData(0,0,w,h).data,head=new TextEncoder().encode('P6\n'+w+' '+h+'\n255\n'),out=new Uint8Array(head.length+w*h*3);out.set(head);
 for(let i=0,k=head.length;i<px.length;i+=4){out[k++]=px[i];out[k++]=px[i+1];out[k++]=px[i+2]}
 tmp.width=tmp.height=1;return {ppm:out.buffer,w,h}
}
function createSession(c,seq,limit){return {c,seq,limit,worker:null,ready:false,waiting:null,pending:null,busy:false,closed:false,nonce:0}}
function close(q){
 if(!q||q.closed)return;q.closed=true;q.worker?.terminate();q.worker=null;q.lastBlob=null;
 if(q.waiting){let w=q.waiting;q.waiting=null;clearTimeout(w.timer);w.reject(Error('Обработка отменена'))}
}
function rpc(q,d,expected,timeout=180000){
 if(q.closed)return Promise.reject(Error('Обработка отменена'));if(q.waiting)return Promise.reject(Error('Движок занят'));
 if(!q.worker){q.worker=new Worker(workerURL,{type:'module'});q.worker.onmessage=e=>{let w=q.waiting;if(!w||e.data.serial!==q.seq)return;if(e.data.kind!=='error'&&e.data.kind!==w.expected)return;q.waiting=null;clearTimeout(w.timer);e.data.kind==='error'?w.reject(Error(e.data.error)):w.resolve(e.data)};q.worker.onerror=e=>{let w=q.waiting;if(w){q.waiting=null;clearTimeout(w.timer);w.reject(Error(e.message||'Ошибка M-FILM'))}q.worker?.terminate();q.worker=null;q.ready=false}}
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{q.waiting=null;q.worker?.terminate();q.worker=null;q.ready=false;reject(Error('Проявка не завершилась'))},timeout);q.waiting={resolve,reject,timer,expected};try{q.worker.postMessage({...d,serial:q.seq},d.ppm?[d.ppm]:[])}catch(e){q.waiting=null;clearTimeout(timer);reject(e)}});
}
async function develop(q,film){
 if(!q.ready){await rpc(q,{kind:'source',...ppm(q.c,q.limit)},'ready');q.ready=true}
 if(q.lastFilm===film&&q.lastBlob)return q.lastBlob;
 const d=await rpc(q,{kind:'render',id:++q.nonce,film},'image');q.lastFilm=film;q.lastBlob=new Blob([d.bytes],{type:'image/jpeg'});return q.lastBlob
}

function current(q,d){return !q.closed&&q===session&&d.seq===loadSeq&&d.id===renderId&&!renderTimer&&s.engine===0&&s.view!==2&&selected()?.native}
function effectsState(){return {mode:s.view,text:stampText(),settings:{halation:s.halation,bloom:s.bloom,soft:s.soft,grain:s.grain,vignette:s.vignette,leaks:s.leaks,toy:s.toy,dust:s.dust,dustDark:/E-6|K-14/.test(selected()?.process||'')?1:0,stamp:s.stamp,seed:s.seed}}}
async function filmCanvas(q,blob){
 const url=URL.createObjectURL(blob);try{let im=new Image();im.src=url;await im.decode();
 const scale=q.limit?Math.min(1,q.limit/Math.max(q.c.width,q.c.height)):1;
 const c=document.createElement('canvas');c.width=Math.max(4,Math.floor(q.c.width*scale/4)*4);c.height=Math.max(2,Math.floor(q.c.height*scale/2)*2);c.getContext('2d',{alpha:false}).drawImage(im,0,0,c.width,c.height);return c
 }finally{URL.revokeObjectURL(url)}
}
async function withEffects(q,blob,fx){
 const c=await filmCanvas(q,blob);
 if(fx.mode===1||!['halation','bloom','soft','grain','vignette','leaks','toy','dust','stamp'].some(k=>fx.settings[k]))return c;
 let w;try{
 const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
 const result=await new Promise((resolve,reject)=>{
  w=new Worker(fxURL);let timer=setTimeout(()=>reject(Error('Эффекты ZRNO не завершились')),180000);
  const fail=e=>{clearTimeout(timer);reject(Error(e))};
  w.onerror=e=>fail(e.message||'Ошибка ZRNO');
  w.onmessage=e=>{let m=e.data;
   if(m.type==='ready')w.postMessage({type:'load-rgba',buffer:data.buffer,width:c.width,height:c.height,kind:'photo',seq:1},[data.buffer]);
   else if(m.type==='loaded'){if(m.rc!==0)fail('Размеры кадра: '+m.rc);else w.postMessage({type:'render',id:1,seq:1,engine:0,mode:0,look:'PROS_NEUTRAL',text:fx.text,settings:fx.settings})}
   else if(m.type==='rendered'){clearTimeout(timer);resolve(m)}
   else if(m.type==='error'||m.type==='fatal')fail(m.message)
  };
 });
 c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(result.pixels),result.width,result.height),0,0);return c
 }catch(e){c.width=c.height=1;throw e}finally{w?.terminate()}
}
function encodeCanvas(c){return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('JPEG не создан')),'image/jpeg',.95))}
async function paint(q,d,c){
 try{if(!current(q,d))return;
 canvas.width=c.width;canvas.height=c.height;ctx.drawImage(c,0,0);sizeCanvas();
 const blob=await encodeCanvas(c);if(!current(q,d))return;
 previewBlob=blob;previewSeq=d.seq;previewId=d.id;shownSeq=d.seq;shownId=d.id;prosLastError='';hideLoading();setStatus(selected().name);prosNotice('ready');
 try{window.parent.prosZThumb?.(canvas)}catch(e){}
 if(frameWaiter&&frameWaiter.seq===d.seq){frameWaiter.resolve();frameWaiter=null}
 }finally{c.width=c.height=1}
}
async function drain(q){
 if(q.busy)return;q.busy=true;
 try{while(q.pending&&!q.closed){let d=q.pending;q.pending=null;try{let blob=await develop(q,d.film);if(!current(q,d))continue;let c=await withEffects(q,blob,d.fx);await paint(q,d,c)}catch(e){if(current(q,d)){prosLastError='Плёнка: '+e.message;setStatus(prosLastError,true);hideLoading();prosNotice('failed',prosLastError);frameFailed(e)}}}}
 finally{q.busy=false}
}
window.prosRenderMfilm=async(id,seq)=>{
 try{await ensureCatalog();if(id!==renderId||seq!==loadSeq||s.engine!==0||s.view===2||!selected()?.native)return;
 if(!photo)throw Error('Выбери фотографию');syncStrip();
 if(!session||session.seq!==seq){close(session);session=createSession(photo,seq,900)}
 session.pending={id,seq,film:selected().id,fx:effectsState()};setStatus(selected().name+' · проявка…');drain(session)
 }catch(e){if(id===renderId&&seq===loadSeq){prosLastError=e.message;setStatus(e.message,true);prosNotice('failed',e.message);frameFailed(e)}}
};
const oldLoad=window.prosLoad;
window.prosLoad=async c=>{close(session);session=null;photo=c;previewBlob=null;previewSeq=previewId=-1;try{await ensureCatalog()}catch(e){}syncStrip();return oldLoad(c)};
const oldSave=window.prosSave;
window.prosSave=async cb=>{
 if(s.engine!==0||s.view===2||!selected()?.native)return oldSave(cb);
 let q=null,c=null;try{await prosWait(loadSeq,180000);if(!photo||prosLastError||shownId!==renderId||renderTimer||previewSeq!==loadSeq||previewId!==renderId)throw Error('Предпросмотр не готов');
 const seq=loadSeq,id=renderId,film=selected().id,fx=effectsState();
 if(Math.max(photo.width,photo.height)<=900&&previewBlob){cb(previewBlob);return}
 q=createSession(photo,seq,0);const blob=await develop(q,film);c=await withEffects(q,blob,fx);
 if(seq!==loadSeq||id!==renderId||s.engine!==0||s.view===2)throw Error('Плёнка изменилась во время сохранения');cb(await encodeCanvas(c))
 }catch(e){setStatus('Плёнка: '+e.message,true);cb(null)}finally{if(c)c.width=c.height=1;close(q)}
};
window.addEventListener('pagehide',()=>{savePrefs();close(session)});
})();
