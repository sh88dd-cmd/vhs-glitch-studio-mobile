// M-FILM inside the existing ZRNO editor. The film strip is a sibling of the viewer, not an overlay.
(()=>{
const main=document.querySelector('.app>main'), viewer=main.querySelector('.viewer');
const panel=document.createElement('section');panel.id='pros-mfilm-strip';panel.hidden=true;
panel.innerHTML='<div class="mf-caption"><strong id="mf-name">Плёнки M-FILM</strong><span id="mf-count">148</span></div><div id="mf-reel" role="group" aria-label="Катушки M-FILM"></div>';
viewer.after(panel);
const reel=document.getElementById('mf-reel'),name=document.getElementById('mf-name'),count=document.getElementById('mf-count');
let catalog=null,loadingCatalog=null,selected=null,photo=null,session=null,scrollTimer=0,previewBlob=null,previewSeq=-1,previewId=-1;
const workerURL=new URL('../../preview-worker.js',location.href);
const readPrefs=()=>{try{return localStorage.getItem('prosrochka-zrno-mfilm-stock')}catch(e){return null}};
const savePref=k=>{try{localStorage.setItem('prosrochka-zrno-mfilm-stock',k)}catch(e){}};
function renderCatalog(){
 const root=document.createDocumentFragment(),original=document.createElement('button');original.type='button';original.dataset.key='';original.className='mf-can mf-original';original.textContent='ZRNO';original.setAttribute('aria-label','Оригинальные эффекты ZRNO');root.append(original);
 catalog.films.forEach((f,i)=>{const b=document.createElement('button');b.type='button';b.className='mf-can';b.dataset.key=f.key;b.dataset.film=String(f.id);b.setAttribute('aria-label',f.name);b.title=f.name;
 const art=document.createElement('span');art.className='mf-art';art.style.backgroundPosition=(i%catalog.cols/(catalog.cols-1)*100)+'% '+(Math.floor(i/catalog.cols)/(catalog.rows-1)*100)+'%';const caption=document.createElement('small');caption.textContent=f.name;b.append(art,caption);root.append(b)});
 reel.replaceChildren(root);const key=readPrefs();selected=catalog.films.find(f=>f.key===key)||catalog.films[0];syncStrip();
}
async function ensureCatalog(){
 if(catalog)return catalog;if(loadingCatalog)return loadingCatalog;
 loadingCatalog=(async()=>{let r=await fetch('mfilm-catalog.json');if(!r.ok)throw Error('Каталог M-FILM недоступен');let data=await r.json();if(data.films?.length!==148)throw Error('Неполный каталог M-FILM');catalog=data;renderCatalog();return data})();
 try{return await loadingCatalog}catch(e){name.textContent=e.message;throw e}finally{loadingCatalog=null}
}
function syncStrip(){
 const active=s.engine===6&&s.view!==2;
 name.textContent=active&&selected?selected.name:'Плёнки M-FILM';
 count.textContent=active&&selected&&catalog?(catalog.films.indexOf(selected)+1)+' / 148':'148';
 for(const b of reel.children)b.setAttribute('aria-pressed',String(active?b.dataset.key===selected?.key:b.dataset.key===''));
 const v=document.querySelector('#view button:nth-child(2)');if(v)v.disabled=s.engine===6;
}
window.prosMfilmSync=syncStrip;window.prosMfilmName=()=>selected?.name||'';
function allowed(){try{return window.parent.prosZFilmCanChange?.()!==false}catch(e){return true}}
function activate(key){
 if(!photo||!catalog||!allowed())return;
 const f=catalog.films.find(x=>x.key===key);
 if(!f){if(s.engine===6){s.engine=0;s.view=0;window.parent.prosZFilmChanged?.();requestRender()}syncStrip();return}
 if(s.engine===6&&s.view===0&&selected?.key===key){syncStrip();return}
 selected=f;savePref(f.key);s.engine=6;s.view=0;
 window.parent.prosZFilmChanged?.();document.getElementById('pros-original-image').hidden=true;const b=document.getElementById('pros-original');b.setAttribute('aria-pressed','false');b.textContent='Оригинал';requestRender();
}
function center(b){reel.scrollTo({left:reel.scrollLeft+b.getBoundingClientRect().left+b.clientWidth/2-(reel.getBoundingClientRect().left+reel.clientWidth/2),behavior:'smooth'})}
reel.addEventListener('click',e=>{const b=e.target.closest('.mf-can');if(!b)return;activate(b.dataset.key);center(b)});
reel.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{if(panel.hidden||!allowed()||!reel.clientWidth)return;let mid=reel.getBoundingClientRect().left+reel.clientWidth/2,best=null,dist=Infinity;for(const b of reel.children){let r=b.getBoundingClientRect(),d=Math.abs(r.left+r.width/2-mid);if(d<dist){dist=d;best=b}}if(best)activate(best.dataset.key)},135)},{passive:true});
function ppm(c,limit){
 const scale=limit?Math.min(1,limit/Math.max(c.width,c.height)):1,w=Math.max(2,Math.floor(c.width*scale/2)*2),h=Math.max(2,Math.floor(c.height*scale/2)*2);
 const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;const g=tmp.getContext('2d',{alpha:false});g.drawImage(c,0,0,w,h);
 const px=g.getImageData(0,0,w,h).data,head=new TextEncoder().encode('P6\n'+w+' '+h+'\n255\n'),out=new Uint8Array(head.length+w*h*3);out.set(head);
 for(let i=0,k=head.length;i<px.length;i+=4){out[k++]=px[i];out[k++]=px[i+1];out[k++]=px[i+2]}
 tmp.width=tmp.height=1;return {ppm:out.buffer,w,h}
}
function createSession(c,seq,limit){return {c,seq,limit,worker:null,ready:false,waiting:null,pending:null,busy:false,closed:false,nonce:0}}
function close(q){
 if(!q||q.closed)return;q.closed=true;q.worker?.terminate();q.worker=null;
 if(q.waiting){let w=q.waiting;q.waiting=null;clearTimeout(w.timer);w.reject(Error('Обработка отменена'))}
}
function rpc(q,d,expected,timeout=180000){
 if(q.closed)return Promise.reject(Error('Обработка отменена'));if(q.waiting)return Promise.reject(Error('Движок занят'));
 if(!q.worker){q.worker=new Worker(workerURL,{type:'module'});q.worker.onmessage=e=>{let w=q.waiting;if(!w||e.data.serial!==q.seq)return;if(e.data.kind!=='error'&&e.data.kind!==w.expected)return;q.waiting=null;clearTimeout(w.timer);e.data.kind==='error'?w.reject(Error(e.data.error)):w.resolve(e.data)};q.worker.onerror=e=>{let w=q.waiting;if(w){q.waiting=null;clearTimeout(w.timer);w.reject(Error(e.message||'Ошибка M-FILM'))}q.worker?.terminate();q.worker=null;q.ready=false}}
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{q.waiting=null;q.worker?.terminate();q.worker=null;q.ready=false;reject(Error('Проявка не завершилась'))},timeout);q.waiting={resolve,reject,timer,expected};try{q.worker.postMessage({...d,serial:q.seq},d.ppm?[d.ppm]:[])}catch(e){q.waiting=null;clearTimeout(timer);reject(e)}});
}
async function develop(q,film){
 if(!q.ready){await rpc(q,{kind:'source',...ppm(q.c,q.limit)},'ready');q.ready=true}
 const d=await rpc(q,{kind:'render',id:++q.nonce,film},'image');return new Blob([d.bytes],{type:'image/jpeg'})
}
function current(q,d){return !q.closed&&q===session&&d.seq===loadSeq&&d.id===renderId&&!renderTimer&&s.engine===6&&s.view!==2}
async function paint(q,d,blob){
 const url=URL.createObjectURL(blob);try{let im=new Image();im.src=url;await im.decode();if(!current(q,d))return;
 canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;ctx.drawImage(im,0,0);sizeCanvas();
 previewBlob=blob;previewSeq=d.seq;previewId=d.id;shownSeq=d.seq;shownId=d.id;prosLastError='';hideLoading();setStatus('M-FILM: '+selected.name);prosNotice('ready');
 try{window.parent.prosZThumb?.(canvas)}catch(e){}
 if(frameWaiter&&frameWaiter.seq===d.seq){frameWaiter.resolve();frameWaiter=null}
 }finally{URL.revokeObjectURL(url)}
}
async function drain(q){
 if(q.busy)return;q.busy=true;
 try{while(q.pending&&!q.closed){let d=q.pending;q.pending=null;try{let blob=await develop(q,d.film);if(current(q,d))await paint(q,d,blob)}catch(e){if(current(q,d)){prosLastError='M-FILM: '+e.message;setStatus(prosLastError,true);hideLoading();prosNotice('failed',prosLastError);frameFailed(e)}}}}
 finally{q.busy=false}
}
window.prosRenderMfilm=async(id,seq)=>{
 try{await ensureCatalog();if(id!==renderId||seq!==loadSeq||s.engine!==6||s.view===2)return;
 if(!photo)throw Error('Выбери фотографию');if(!selected)selected=catalog.films[0];syncStrip();
 if(!session||session.seq!==seq){close(session);session=createSession(photo,seq,900)}
 session.pending={id,seq,film:selected.id};setStatus('M-FILM: '+selected.name+' · проявка…');drain(session)
 }catch(e){if(id===renderId&&seq===loadSeq){prosLastError=e.message;setStatus(e.message,true);prosNotice('failed',e.message);frameFailed(e)}}
};
const oldLoad=window.prosLoad;
window.prosLoad=async c=>{close(session);session=null;photo=c;previewBlob=null;previewSeq=previewId=-1;panel.hidden=false;ensureCatalog().catch(()=>{});return oldLoad(c)};
const oldSave=window.prosSave;
window.prosSave=async cb=>{
 if(s.engine!==6||s.view===2)return oldSave(cb);
 let q=null;try{await prosWait(loadSeq,180000);if(!photo||!selected||prosLastError||shownId!==renderId||renderTimer||previewSeq!==loadSeq||previewId!==renderId)throw Error('Предпросмотр не готов');
 const seq=loadSeq,id=renderId,film=selected.id;
 if(Math.max(photo.width,photo.height)<=900&&previewBlob){cb(previewBlob);return}
 q=createSession(photo,seq,0);const blob=await develop(q,film);if(seq!==loadSeq||id!==renderId||s.engine!==6||s.view===2)throw Error('Плёнка изменилась во время сохранения');cb(blob)
 }catch(e){setStatus('M-FILM: '+e.message,true);cb(null)}finally{close(q)}
};
window.addEventListener('pagehide',()=>close(session));
})();
