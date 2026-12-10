from pathlib import Path
import subprocess,json
from PIL import Image
def apply_mfilm(z):
 s=z.read_text()
 def rep(a,b):
  nonlocal s
  assert a in s,a[:100]
  s=s.replace(a,b,1)
 rep("const ENGINES = ['Film', 'Камера', 'Print', 'Grade', 'Glitch', 'VHS'];","const ENGINES = ['Film', 'Камера', 'Print', 'Grade', 'Glitch', 'VHS', 'M-FILM'];")
 rep('<div class="panel" id="panel-5" hidden></div>','<div class="panel" id="panel-5" hidden></div><div class="panel" id="panel-6" hidden><p class="note">Листай катушки под фото. Используется тот же проявочный движок M-FILM. При сохранении — полное доступное разрешение.</p></div>')
 rep('    renderId++;\n    setStatus(\'Rendering…\');','    renderId++;\n    if(s.engine===6&&s.view!==2){window.prosRenderMfilm(renderId,loadedSeq);return;}\n    setStatus(\'Rendering…\');')
 rep("  $('engine-note').hidden=s.engine===0;","  $('engine-note').hidden=s.engine===0||s.engine===6;\n  if(window.prosMfilmSync)window.prosMfilmSync();")
 rep("function engineSummary() {","function engineSummary() {\n  if(s.engine===6)return 'M-FILM '+(window.prosMfilmName?.()||'');")
 rep("function lookRest(st) {","function lookRest(st) {\n  if(st.engine===6)return 'M-FILM';")
 rep('</body>','<script src="mfilm-strip.js"></script></body>')
 z.write_text(s)
 src=Path('prosrochka-src')
 (z.parent/'mfilm-strip.js').write_bytes((src/'mfilm-strip.js').read_bytes())
 subprocess.run(['node','--experimental-default-type=module',str(src/'mfilm-atlas.mjs')],check=True)
 meta=json.loads((z.parent/'mfilm-catalog.json').read_text())
 raw=z.parent/'mfilm-cans.rgba'
 im=Image.frombytes('RGBA',(meta['tw']*meta['cols'],meta['th']*meta['rows']),raw.read_bytes())
 im.save(z.parent/'mfilm-cans.png',optimize=True)
 raw.unlink()
 assert len(meta['films'])==148
