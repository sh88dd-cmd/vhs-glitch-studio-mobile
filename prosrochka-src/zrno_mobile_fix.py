from pathlib import Path
import re
def apply(z):
 s=z.read_text()
 # These controls only write Canon camera presets. They have no effect on a phone JPEG.
 s,n=re.subn(r"^  (?:selectControl|segControl)\([gr], '(?:Sharpening|Halation colour)'[^\n]*\n","",s,flags=re.M)
 assert n==3,n
 # Use the original frame waiter, instead of polling an old successful frame.
 a=s.index("window.prosLoad = async function(c)")
 b=s.index("</script>",a)
 s=s[:a]+'''function prosNotice(state,error='') {
   const v={state,error,engine:s.engine,seq:loadSeq,id:renderId,width:canvas.width,height:canvas.height};
   window.prosRenderState=v;
   try{window.parent.prosZRenderNotice?.(v)}catch(e){}
 }
 let prosLastError='';
 function prosWait(seq,ms=90000){
   let t;
   return Promise.race([frameShown(seq),new Promise((_,no)=>{t=setTimeout(()=>no(Error('Обработка не завершилась')),ms)})]).finally(()=>clearTimeout(t));
 }
 window.prosLoad = async function(c) {
   const end = Date.now()+30000;
   while(!ready && Date.now()<end) await new Promise(r=>setTimeout(r,100));
   if(!ready) throw Error('Оригинальный движок не запустился');
   if(!c.width||!c.height) throw Error('Пустое фото');
   if(c.width%4||c.height%2||c.width>3744||c.height>4096||c.width<640||c.height<480)throw Error('Размер кадра не совместим с Zrno');
   clearTimeout(renderTimer);renderTimer=0;
   current=-1; shots=[]; source={kind:'photo',name:'iPhone',date:null,wb:null,ms:0};
   const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   const seq=++loadSeq;prosLastError='';prosNotice('processing');
   const done=prosWait(seq);
   worker.postMessage({type:'load-rgba',buffer:data.buffer,width:c.width,height:c.height,kind:'photo',seq},[data.buffer]);
   await done;
 };
 window.prosSave=async function(callback){
   try{
     if(prosLastError)throw Error(prosLastError);
     await prosWait(loadSeq);
     if(prosLastError||shownSeq!==loadSeq||shownId!==renderId||renderTimer)throw Error('Результат не готов');
     canvas.toBlob(callback,'image/jpeg',0.95);
   }catch(e){callback(null)}
 };
 '''+s[b:]
 # Do not let a previous render error contaminate another photo.
 s=s.replace("function requestRender() {\n  sync();\n  if (!ready) return;", "function requestRender() {\n  sync();\n  if (!ready || loadedSeq!==loadSeq) return;\n  prosLastError='';prosNotice('processing');")
 s=s.replace("else if (m.type === 'error') { hideLoading(); setStatus(m.message, true); frameFailed(new Error(m.message)); }","else if (m.type === 'error') { if(m.seq!==undefined&&m.seq!==loadSeq)return;if(m.id!==undefined&&(m.id!==renderId||renderTimer))return;prosLastError=m.message;hideLoading();setStatus(m.message,true);prosNotice('failed',m.message);frameFailed(new Error(m.message)); }")
 s=s.replace("const why = m.rc === -1 ?", "const why = source.kind==='photo' ? 'Zrno не смог загрузить размеры фотографии ('+m.rc+').' : m.rc === -1 ?")
 s=s.replace("setStatus(why, true);\n      frameFailed", "prosLastError=why;setStatus(why, true);prosNotice('failed',why);\n      frameFailed")
 s=s.replace("if (m.id < shownId) return;", "if (m.seq!==loadSeq || m.id < shownId || m.id!==renderId || renderTimer) return;")
 s=s.replace("shownSeq = m.seq;\n", "shownSeq = m.seq;prosLastError='';prosNotice('ready');\n",1)
 assert "prosNotice('ready')" in s and "loadedSeq!==loadSeq" in s
 s=s.replace("    'Sharpening and Halation colour are the camera\\'s: they are saved with a look but not shown here.',","    '',")
 s=s.replace("  ][s.engine];\n}\nfunction engineSummary()", "  ][s.engine];\n  $('engine-note').hidden=s.engine===0;\n}\nfunction engineSummary()")
 assert "$('engine-note').hidden=s.engine===0" in s
 z.write_text(s)
 worker=z.parent/'worker.js'
 w=worker.read_text()
 w=w.replace("let busy = false;","let busy = false;\nlet activeSeq = -1;")
 w=w.replace("if (m.engine === 2) await loadPrint();","if (m.engine === 2) await loadPrint();\n  if(m.seq!==activeSeq)return null;")
 w=w.replace("    try {\n      let rc, ms;", "    try {\n      if(m.seq!==activeSeq)continue;\n      let rc, ms;")
 w=w.replace("await setLut(m.look);\n        const t", "await setLut(m.look);\n        if(m.seq!==activeSeq)continue;\n        const t")
 w=w.replace("      if (rc) {\n        postMessage({ type: 'error', message: 'Render failed (code ' + rc + ')' });", "      if(rc===null||m.seq!==activeSeq)continue;\n      if (rc) {\n        postMessage({ type: 'error', seq:m.seq,id:m.id,message:'Ошибка обработки Zrno ('+rc+') · '+x.fl_width()+'×'+x.fl_height() });")
 w=w.replace("postMessage({ type: 'error', message: String(err.message || err) });","postMessage({ type: 'error', seq:m.seq,id:m.id,message: String(err.message || err) });")
 w=w.replace("function loaded(rc, ms, kind, seq) {","function loaded(rc, ms, kind, seq) {\n  if(rc===0)activeSeq=seq;else activeSeq=-1;")
 worker.write_text(w)
