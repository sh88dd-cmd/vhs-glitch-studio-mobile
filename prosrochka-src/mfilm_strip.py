from pathlib import Path
import subprocess,json,struct
from PIL import Image
def apply_mfilm(z):
 s=z.read_text()
 def rep(a,b):
  nonlocal s
  assert a in s,a[:100]
  s=s.replace(a,b,1)
 rep('    renderId++;\n    setStatus(\'Rendering…\');','    renderId++;\n    if(s.engine===0&&s.view!==2&&window.prosMfilmActive?.()){window.prosRenderMfilm(renderId,loadedSeq);return;}\n    setStatus(\'Rendering…\');')
 rep("  $('look').value = s.look;","  if(window.prosMfilmNormalize)window.prosMfilmNormalize();\n  $('look').value = s.look;")
 rep("  $('engine-note').hidden=s.engine===0;","  $('engine-note').hidden=s.engine===0;\n  if(window.prosMfilmSync)window.prosMfilmSync();")
 rep("look: s.look, text: stampText(),","look: window.prosNativeLook?.()||s.look, text: stampText(),")
 rep("function label(file) { return LOOKS.find((l) => l[0] === file)[1]; }","function label(file) { return LOOKS.find((l) => l[0] === file)?.[1] || file; }")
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
 # Neutral sRGB cube: native ZRNO optical/print kernels without a second colour look.
 n=17
 payload=b''.join(struct.pack('<3H',*(round(v*65535/(n-1)) for v in (r,g,b))) for b in range(n) for g in range(n) for r in range(n))
 h=2166136261
 for v in payload:h=((h^v)*16777619)&0xffffffff
 (z.parent/'neutral-effects.lut').write_bytes(b'G12LUT1\0'+struct.pack('<HHI',n,1,h)+payload)
 wpath=z.parent/'worker.js'
 w=wpath.read_text()
 anchor="  if (name === lutName) return;"
 assert anchor in w
 w=w.replace(anchor,anchor+"""
  if(name==='PROS_NEUTRAL'){
    if(!lutBytes.has(name)){const r=await fetch('neutral-effects.lut');if(!r.ok)throw Error('Neutral effects LUT unavailable');lutBytes.set(name,new Uint8Array(await r.arrayBuffer()))}
    const bytes=lutBytes.get(name),p=put(bytes),rc=x.fl_set_lut(p,bytes.length);x.fl_free(p,bytes.length);
    if(rc)throw Error('Neutral effects LUT invalid: '+rc);lutName=name;return;
  }
""",1)
 # The worker may have only cached the neutral table; load the real pack if needed.
 w=w.replace("if (!lutBytes.size) {","if (!lutBytes.has('PORTRA.LUT')) {",1)
 wpath.write_text(w)
