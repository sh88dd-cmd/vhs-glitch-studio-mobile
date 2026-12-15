from pathlib import Path
import json,re
def apply_camera(z):
 s=z.read_text()
 names=["Диапозитив","CCTV 1995","Ночная камера IR","Bodycam","Видеоглазок","Прямая вспышка","Кольцевая вспышка","Одноразовый фотоаппарат","Боковая вспышка","Красные глаза","Стробоскоп"]
 s=s.replace("const ENGINES = ['Film', 'ZrnoBoy', 'Print', 'Grade', 'Glitch', 'VHS'];","const ENGINES = ['Film', 'Камера', 'Print', 'Grade', 'Glitch', 'VHS'];\nconst CAMERA_NAMES="+json.dumps(names,ensure_ascii=False)+";\nconst CAMERA_DEFAULTS=[{power:40,grain:18,opt:48,fall:25},{power:55,grain:65,opt:60,fall:35},{power:62,grain:48,opt:40,fall:70},{power:40,grain:15,opt:42,fall:30},{power:40,grain:12,opt:67,fall:55},{power:74,grain:12,shadow:65,fall:65},{power:65,grain:8,shadow:25,fall:30},{power:65,grain:65,opt:30,shadow:45,fall:55,warm:22},{power:80,grain:8,shadow:75,dir:-75,fall:55},{power:70,grain:10,shadow:45},{power:72,grain:10,opt:75,dir:70,copies:5}];\nfunction cameraDefaults(style){return {style,amount:100,power:60,grain:30,fall:55,opt:55,warm:0,dir:-55,shadow:35,cx:50,cy:48,copies:4,stamp:1,eyeSize:30,eyes:[],...CAMERA_DEFAULTS[style]};}\nlet eyeArmed=false;\n",1)
 s=s.replace("  gboy: [0, 1, 7, 3, 2, 1, 0],", "  cameraFX:cameraDefaults(5),\n  gboy: [0, 1, 7, 3, 2, 1, 0],",1)
 s=s.replace("engine: s.engine, extraPrint:s.printExtra.slice(),","engine: s.engine, cameraFX:{...s.cameraFX,eyes:s.cameraFX.eyes.slice()},cameraClock:new Date().toISOString().slice(0,19).replace('T',' '), extraPrint:s.printExtra.slice(),",1)
 a=s.index("  // ZrnoBoy, in the camera menu's order.")
 b=s.index("  // Print: the rows depend on the style",a)
 s=s[:a]+"""
  selectControl(b,'Стиль',CAMERA_NAMES,()=>s.cameraFX.style,v=>{s.cameraFX=cameraDefaults(v);eyeArmed=false});
  const cf=(key,label,min,max,when=()=>true)=>{let c=sliderControl(b,label,min,max,()=>s.cameraFX[key],v=>s.cameraFX[key]=v);c.when=when;return c};
  const is=(...m)=>m.includes(s.cameraFX.style),flash=()=>is(5,6,7,8,9,10);
  cf('amount','Интенсивность',0,100);cf('power','Мощность / контраст',0,100,()=>!is(4));
  cf('grain','Шум / зерно',0,100);cf('fall','Падение света / виньетка',0,100,()=>!is(1));
  cf('opt','Размер рамки / оптика',0,100,()=>is(0,3,4));
  cf('opt','Деградация сигнала',0,100,()=>is(1,2));
  cf('opt','Засветка края',0,100,()=>is(7));
  cf('opt','Расстояние следов',0,100,()=>is(10));
  cf('shadow','Затемнение фона',0,100,flash);cf('warm','Температура света',-100,100,()=>!is(1,2));
  cf('dir','Направление',-100,100,()=>is(8,10));
  cf('cx','Центр света X',0,100,flash);cf('cy','Центр света Y',0,100,flash);
  cf('copies','Число экспозиций',2,7,()=>is(10));cf('eyeSize','Размер зрачков',0,100,()=>is(9));
  let stamp=segControl(b,'Индикация',['Выкл.','Вкл.'],()=>s.cameraFX.stamp,v=>s.cameraFX.stamp=v);stamp.when=()=>is(1,2,3,7);
  const eyes=document.createElement('div');eyes.id='pros-eye-tools';eyes.hidden=true;eyes.innerHTML='<button id="pros-eye-pick" type="button">Указать зрачки</button><button id="pros-eye-reset" type="button">Сбросить</button><small id="pros-eye-hint">Укажи оба зрачка на фото.</small>';b.append(eyes);
  $('pros-eye-pick').onclick=()=>{s.cameraFX.eyes=[];eyeArmed=true;syncEyeTools();requestRender()};
  $('pros-eye-reset').onclick=()=>{s.cameraFX.eyes=[];eyeArmed=false;syncEyeTools();requestRender()};
  canvas.addEventListener('click',e=>{if(!eyeArmed||s.engine!==1||s.cameraFX.style!==9)return;e.preventDefault();e.stopImmediatePropagation();const r=canvas.getBoundingClientRect();s.cameraFX.eyes.push([Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]);if(s.cameraFX.eyes.length>=2)eyeArmed=false;syncEyeTools();requestRender()},true);
  function syncEyeTools(){eyes.hidden=!is(9);$('pros-eye-pick').textContent=eyeArmed?'Укажи '+(s.cameraFX.eyes.length+1)+'-й зрачок':'Указать зрачки';$('pros-eye-hint').textContent=eyeArmed?'Коснись зрачка на изображении.':s.cameraFX.eyes.length?'Отмечено: '+s.cameraFX.eyes.length+' / 2':'Выбери оба зрачка вручную. Без отметок применяется прямая вспышка.';}
  window.prosSyncEyeTools=syncEyeTools;
"""+s[b:]
 s=s.replace("  for (const c of controls) { c.row.hidden", "  if(window.prosSyncEyeTools)window.prosSyncEyeTools();\n  for (const c of controls) { c.row.hidden",1)
 s=s.replace("    'ZrnoBoy replaces the frame with its own picture. The Viewfinder frame prints the exposure from the camera JPEG.',","    'Камера: имитация оптики, наблюдения, вспышек и многократной экспозиции. Свет и тени моделируются по 2D-фото.',",1)
 s=re.sub(r'if \(s\.engine === 1\) return \x60ZRNOBOY[^\n]+;', "if (s.engine === 1) return 'КАМЕРА · '+CAMERA_NAMES[s.cameraFX.style];",s,count=1)
 s=s.replace("if(!c.width||!c.height) throw Error('Пустое фото');","if(!c.width||!c.height) throw Error('Пустое фото');\n   s.cameraFX.eyes=[];eyeArmed=false;",1)
 s=s.replace("function applyLook(it) {\n  const st", "function applyLook(it) {\n  if(it.kind===1)return;\n  const st",1)
 assert 'cameraFX:{...s.cameraFX' in s and "КАМЕРА · " in s and 'pros-eye-tools' in s
 z.write_text(s)
 worker=z.parent/'worker.js'
 w=worker.read_text()
 w="importScripts('camera-extra.js');\n"+w
 assert "if(m.engine===2&&m.mode!==2&&(m.values[7]>=7||(m.values[7]===1&&m.silk?.enabled))){" in w, 'Print routing anchor missing'
 w=w.replace("if(m.engine===2&&m.mode!==2&&(m.values[7]>=7||(m.values[7]===1&&m.silk?.enabled))){", "if(m.engine===1&&m.mode!==2){\n        await setLut(m.look);if(m.seq!==activeSeq)continue;const t=performance.now(),p=put(new Uint8Array(25));rc=x.fl_render(2,0,0,0,0,0,0,0,0,0,m.settings.seed>>>0,p,0);x.fl_free(p,25);ms=performance.now()-t;\n      } else if(m.engine===2&&m.mode!==2&&(m.values[7]>=7||(m.values[7]===1&&m.silk?.enabled))){",1)
 assert "const pixels = mem().slice(o, o + w * h * 4);" in w, 'Pixel output anchor missing'
 w=w.replace("const pixels = mem().slice(o, o + w * h * 4);", "const pixels = mem().slice(o, o + w * h * 4);\n      if(m.engine===1&&m.mode!==2){const t=performance.now();prosCamera(pixels,w,h,m.cameraFX,m.settings.seed,m.mode===1,m.cameraClock);ms+=performance.now()-t;}",1)
 assert 'prosCamera(pixels' in w
 worker.write_text(w)
 (z.parent/'camera-extra.js').write_bytes((Path('prosrochka-src')/'camera-extra.js').read_bytes())
