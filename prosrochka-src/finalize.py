from pathlib import Path
import json, hashlib, re
from PIL import Image, ImageDraw, ImageFont
p=Path('prosrochka')
z=p/'engines/zrno/index.html'
s=z.read_text()
# Keep every original engine and control. Add a phone-photo bridge to the existing RGBA loader.
assert "function loadChart()" in s and "let loadSeq" in s and "type: 'load-rgba'" in s
s=s.replace('</head>','<style>:root{--bg:#111;--panel:#1b1b1b;--accent:#ffe100;--accent-ink:#111;--warn:#ff369d}footer{display:none!important}@media(max-width:700px){html,body{height:auto;min-height:100%}.app{display:flex;flex-direction:column;height:auto}.app main{order:-1;min-height:320px;max-height:52vh}aside{overflow:visible;border-right:0;padding:10px}.viewer{min-height:220px}.seg button{min-height:36px}}</style></head>',1)
bridge="""
window.prosLoad = async function(c) {
  const end = Date.now()+30000;
  while(!ready && Date.now()<end) await new Promise(r=>setTimeout(r,100));
  if(!ready) throw Error('Оригинальный движок не запустился');
  if(!c.width||!c.height) throw Error('Пустое фото');
  current=-1; shots=[]; source={kind:'photo',name:'iPhone',date:null,wb:null,ms:0};
  const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  const seq=++loadSeq;
  worker.postMessage({type:'load-rgba',buffer:data.buffer,width:c.width,height:c.height,kind:'photo',seq},[data.buffer]);
  const deadline=Date.now()+90000;
  while(shownSeq!==seq && Date.now()<deadline) await new Promise(r=>setTimeout(r,100));
  if(shownSeq!==seq) throw Error('Фото не обработано');
};
window.prosSave=async function(callback) { const deadline=Date.now()+90000; while((shownSeq!==loadedSeq||renderTimer||shownId!==renderId)&&Date.now()<deadline) await new Promise(r=>setTimeout(r,80)); if(shownSeq!==loadedSeq||renderTimer||shownId!==renderId) { callback(null); return; } canvas.toBlob(callback,'image/jpeg',0.95); };
"""
assert '</script>\n</body>' in s
s=s.replace('</script>\n</body>',bridge+'</script>\n</body>',1)
s=re.sub(r'<link[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>\s*','',s)
s=s.replace('</head>','<link rel="stylesheet" href="mobile-v07.css"></head>',1)
s=s.replace('</body>','<script src="mobile-v07.js"></script></body>',1)
s=re.sub(r'function sizeCanvas\(\) \{[\s\S]*?\n\}\n(?=// The loader)',"function sizeCanvas() {\n  const pad=6;\n  const fit=Math.max(0.01,Math.min((stage.clientWidth-pad)/canvas.width,(stage.clientHeight-pad)/canvas.height,1));\n  const scale=Math.min(1,fit*(window.prosPreviewZoom||1));\n  canvas.style.width=Math.max(1,Math.round(canvas.width*scale))+'px';\n  canvas.style.height=Math.max(1,Math.round(canvas.height*scale))+'px';\n  sizeLoading();\n}\n",s,count=1)
assert 'window.prosPreviewZoom' in s
s=s.replace("segmented($('engine'), ENGINES, 'engine', requestRender);","segmented($('engine'), ENGINES, 'engine', () => { s.view=0; requestRender(); });")
s=s.replace("function setStatus(text, bad) { $('status').textContent = text; $('status').classList.toggle('bad', !!bad); }","function setStatus(text, bad) { $('status').textContent = text; $('status').classList.toggle('bad', !!bad); try{window.parent.prosZStatus?.(text,bad)}catch(e){} }")
s=s.replace("shownSeq = m.seq;\n    if (loading","shownSeq = m.seq;\n    if(m.seq===loadSeq&&m.id===renderId&&!renderTimer){try{window.parent.prosZThumb?.(canvas)}catch(e){}}\n    if (loading")
z.write_text(s)
from zrno_mobile_fix import apply
apply(z)
from print_extra import apply_print
apply_print(z)
from camera_extra import apply_camera
apply_camera(z)
from mfilm_strip import apply_mfilm
apply_mfilm(z)
for name in ('mobile-v07.css','mobile-v07.js'):
 (z.parent/name).write_bytes((Path('prosrochka-src')/name).read_bytes())
# Native FOS controls remain in WASM; skip drawing unused hidden canvases and pause idle native UI off-tab.
camjs=p/'engines/mfilm/js/camera.js'
cs=camjs.read_text()
assert 'await wake;' in cs and 'if (this.dirty) {' in cs
cs=cs.replace('await wake;', 'await wake;\n        while (cam.prosPaused) await sleep(100);',1).replace('if (this.dirty) {','if (this.dirty && !this.canvas.hidden && !this.prosPaused) {',1)
camjs.write_text(cs)
lvjs=p/'engines/mfilm/js/liveview.js'
ls=lvjs.read_text()
assert 'draw(now) {' in ls
ls=ls.replace('draw(now) {','draw(now) {\n    if(this.canvas.hidden){requestAnimationFrame(this.draw);return}',1)
lvjs.write_text(ls)
# Preserve upstream licensing, no footer in phone interface.
for size in (192,512):
 im=Image.new('RGB',(size,size),'#111111');d=ImageDraw.Draw(im);q=size/512
 d.rounded_rectangle((36*q,36*q,476*q,476*q),radius=int(92*q),fill='#ffe100')
 d.rounded_rectangle((94*q,152*q,418*q,370*q),radius=int(28*q),fill='#111111')
 d.ellipse((181*q,179*q,331*q,329*q),fill='#ff369d')
 d.ellipse((219*q,217*q,293*q,291*q),fill='#111111')
 d.rounded_rectangle((145*q,116*q,255*q,163*q),radius=int(9*q),fill='#111111')
 im.save(p/f'icon-{size}.png')
manifest={'name':'ПРОСРОЧКА','short_name':'ПРОСРОЧКА','id':'./','start_url':'./','scope':'./','display':'standalone','background_color':'#111111','theme_color':'#111111','icons':[{'src':f'icon-{size}.png','sizes':f'{size}x{size}','type':'image/png','purpose':'any'} for size in (192,512)]}
(p/'manifest.webmanifest').write_text(json.dumps(manifest,ensure_ascii=False))
required=['engines/zrno/zrno.wasm','engines/zrno/luts.json','engines/mfilm/fos/mfilm.wasm','engines/mfilm/fos/mkcr2.wasm','engines/mfilm/fos/FOSFONT.BIN','engines/mfilm/fos/FOSFILMS.BIN']
for name in required:
 f=p/name
 assert f.is_file() and f.stat().st_size>0, name
 if f.suffix=='.wasm': assert f.open('rb').read(4)==bytes([0,97,115,109])
# Verify all film tables exist, not substitute look tables.
assert len(list((p/'engines/mfilm/fos/tables').glob('*.LUT')))==148
assert len(json.loads((p/'engines/zrno/luts.json').read_text()))>=16
(p/'launch-v030.html').write_bytes((p/'index.html').read_bytes())
(p/'update-v030.html').write_bytes((p/'recover.html').read_bytes())
files=sorted(f for f in p.rglob('*') if f.is_file() and f.name not in ('sw.js','recover.html','update-v030.html') and 'licenses' not in f.relative_to(p).parts)
h=hashlib.sha256()
for f in files:
 h.update(str(f.relative_to(p)).encode());h.update(hashlib.sha256(f.read_bytes()).digest())
cache='prosrochka-'+h.hexdigest()[:16]
assets=['./'+f.relative_to(p).as_posix() for f in files]
sw='const CACHE='+json.dumps(cache)+';const ASSETS='+json.dumps(assets)+';\n'+"""
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);try{await c.addAll(['./index.html','./launch-v030.html','./app-v09.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'].map(x=>new Request(new URL(x,self.registration.scope),{cache:'reload'})))}catch(err){await caches.delete(CACHE);throw err}})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('prosrochka-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('message',e=>{if(e.data==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url),scope=new URL(self.registration.scope);if(u.pathname===new URL('recover.html',scope).pathname||/\\/update-v[0-9]+\\.html$/.test(u.pathname))return;if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;e.respondWith((async()=>{const c=await caches.open(CACHE);const hit=await c.match(r,{ignoreSearch:true});if(hit)return hit;if(r.mode==='navigate'&&u.pathname===scope.pathname){const shell=await c.match(new URL('index.html',scope));if(shell)return shell}const response=await fetch(r);if(response.ok&&response.type!=='opaque'&&ASSETS.includes('./'+u.pathname.slice(scope.pathname.length))){try{await c.put(new URL(u.pathname,u.origin).href,response.clone())}catch(err){}}return response})())});
"""
(p/'sw.js').write_text(sw)
print('Validated local assets:',len(files),sum(f.stat().st_size for f in files))
