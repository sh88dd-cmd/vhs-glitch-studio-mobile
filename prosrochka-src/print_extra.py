from pathlib import Path
import json,re
def apply_print(z):
 s=z.read_text()
 names=["CMYK — офсет","Газетная печать","Точечная гравюра","Линогравюра","Литография","Высокая печать","Термопечать","Матричная печать","Двухцветная печать","Советский плакат","Цианотипия","Ферротипия","Ван Дейк","Платина / палладий","Альбуминовая печать","Угольная печать","Фотогравюра","Гумбихромат"]
 labels=['Ризография','Шелкография','Гравюра','Ксилография','Ксерокопия','Комикс','Текстовый режим']
 s=s.replace("  riso: [0, 0, 0, 2, 2, 3, 0, 0, 0],", "  printExtra:[45,50,35,100,0,0,25],\n  riso: [0, 0, 0, 2, 2, 3, 0, 0, 0],",1)
 s=s.replace("engine: s.engine, values:", "engine: s.engine, extraPrint:s.printExtra.slice(), values:",1)
 a=s.index("  selectControl(p, 'Style', n.styles")
 b=s.index("  // Grade, in the camera menu's order.",a)
 native=s[a:b]
 native=native.replace("selectControl(p, 'Style', n.styles,", "selectControl(p, 'Style', "+json.dumps(labels+names,ensure_ascii=False)+",")
 native=native.replace("[s.riso[3], s.riso[4], s.riso[5]] = RISO_STYLE_DEFAULTS[v];","if(v<7)[s.riso[3], s.riso[4], s.riso[5]] = RISO_STYLE_DEFAULTS[v];")
 native=native.replace("c.when = when;","c.when = () => s.riso[7]<7 && when();")
 native += """
  const ext = (c, when=()=>true) => { c.when=()=>s.riso[7]>=7&&when(); return c; };
  const ep=(label,i,when=()=>true)=>ext(sliderControl(p,label,0,100,()=>s.printExtra[i],v=>s.printExtra[i]=v),when);
  ep('Размер растра / фактуры',0,()=>[7,8,9,10,14,16,23,24].includes(s.riso[7]));
  ep('Контраст',1);ep('Фактура бумаги',2);ep('Интенсивность',3);
  ext(selectControl(p,'Бумага',['Оригинальная','Белая','Старая','Холодная'],()=>s.printExtra[4],v=>s.printExtra[4]=v));
  ext(selectControl(p,'Краска',['Оригинальная','Чёрная','Синяя','Красная','Зелёная','Коричневая'],()=>s.printExtra[5],v=>s.printExtra[5]=v),()=>![7,16,24].includes(s.riso[7]));
  ep('Смещение красок',6,()=>s.riso[7]===7);
"""
 s=s[:a]+native+s[b:]
 s=s.replace("if (s.engine === 2) return \x60PRINT", "if(s.engine===2&&s.riso[7]>=7)return 'ПЕЧАТЬ '+("+json.dumps(names,ensure_ascii=False)+")[s.riso[7]-7];\n  if (s.engine === 2) return \x60PRINT",1)
 assert 'extraPrint:s.printExtra' in s and "Размер растра / фактуры" in s
 z.write_text(s)
 worker=z.parent/'worker.js'
 w=worker.read_text()
 w="importScripts('print-extra.js');\n"+w
 w=w.replace("if (m.engine && m.mode !== 2) {","if(m.engine===2&&m.mode!==2&&m.values[7]>=7){\n        await setLut(m.look);if(m.seq!==activeSeq)continue;const t=performance.now(),p=put(new Uint8Array(25));rc=x.fl_render(2,0,0,0,0,0,0,0,0,0,m.settings.seed>>>0,p,0);x.fl_free(p,25);ms=performance.now()-t;\n      } else if (m.engine && m.mode !== 2) {",1)
 w=w.replace("const pixels = mem().slice(o, o + w * h * 4);","const pixels = mem().slice(o, o + w * h * 4);\n      if(m.engine===2&&m.mode!==2&&m.values[7]>=7){const t=performance.now();prosPrint(pixels,w,h,m.values[7],m.extraPrint,m.settings.seed);ms+=performance.now()-t;}")
 assert "prosPrint(pixels" in w
 worker.write_text(w)
 (z.parent/'print-extra.js').write_bytes((Path('prosrochka-src')/'print-extra.js').read_bytes())
