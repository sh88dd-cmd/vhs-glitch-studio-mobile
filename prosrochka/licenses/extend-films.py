from pathlib import Path
import sys,json,os,subprocess,tempfile,hashlib
from PIL import Image
root=Path(sys.argv[1]).resolve()
mode=sys.argv[2]
profiles=json.loads(Path(__file__).with_name('extra-films.json').read_text())
lab=root/'ml-dev/films'
tools=root/'ml-dev/filmos/tools'
if mode=='prepare':
    p=lab/'films.py'
    s=p.read_text()
    extra={}
    for f in profiles:
        key=f['key']
        brand,name=f['name'].split(' ',1)
        # Native C records have fixed ASCII field widths; the web catalog retains full names.
        name=name[:23]
        stock={k:f[k] for k in ('iso','kind','balance','ev','sat','contrast','pivot','black','white','hues','halation','hal_thr','hal_tint','grain','grain_size')}
        if 'mono' in f:stock['mono']=f['mono']
        if f.get('slide'):stock['slide']=True
        stock.update(name=brand+' '+name,short=key)
        extra[key]=stock
    s+='\n# Prosrochka artistic extensions, not paired-scan measurements.\nFILMS.update('+repr(extra)+')\n'
    p.write_text(s)
    p=tools/'catalog.py'
    s=p.read_text()
    for f in profiles:
        key=f['key'];brand,name=f['name'].split(' ',1)
        ink=f['ink'];word=name.replace('LomoChrome ','').replace('Color Negative ','COLOR ').upper()[:13]
        s+='\nDESC['+repr(key)+']=' + repr('Artistic film emulation, not measured')+'\n'
        s+='LABELS['+repr(key)+']=L(BAND,('+str(ink)+',160),(GRAY,26),('+str(ink)+',210),W,W,'+repr(brand.upper()[:19])+','+repr(word)+','+repr(str(f['iso']))+',"PROSROCHKA",leader='+('50' if f['kind']=='bw' else '0')+')\n'
    p.write_text(s)
    p=tools/'genfilms.py'
    s=p.read_text()
    anchor='    if key.startswith("kodachrome"):'
    assert anchor in s
    s=s.replace(anchor,'    if key.startswith("vision"): process = "ECN-2"\n'+anchor,1)
    p.write_text(s)
elif mode=='samples':
    out=root/'site/fos'
    tables=out/'tables'
    photos=out/'films'
    sys.path.insert(0,str(tools))
    import gentables
    keys=gentables.shelf()
    assert len(keys)==148,len(keys)
    # All extensions have real native LUT files, checked by gentables at build.
    for i,k in enumerate(keys):
        assert gentables.check(tables/f'LOOK{i:02d}.LUT',k) is None,k
    dev=root/'ml-dev/filmos/sim/out/devtest'
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp)
        (tmp/'frame.CR2').symlink_to(lab/'sample/SAMPLE.CR2')
        (tmp/'FOSFILMS.BIN').symlink_to(out/'FOSFILMS.BIN')
        (tmp/'T').symlink_to(tables)
        for f in profiles:
            key=f['key']
            result=subprocess.run([str(dev),'-f',key,'frame.CR2','o.fop'],cwd=tmp,capture_output=True,text=True,env=dict(os.environ,FOS_FILMS='FOSFILMS.BIN',FOS_LUT_DIR='T',FOS_SIZE='2',FOS_JPEG='out.jpg'))
            p=tmp/'out.jpg'
            if result.returncode or not p.exists():raise RuntimeError(key+': '+result.stderr)
            with Image.open(p) as raw:
                im=raw.convert('RGB').resize((900,600),Image.Resampling.LANCZOS)
            p.unlink()
            im.save(photos/(key+'.jpg'),quality=88,optimize=True)
            print('Native developer rendered',key,flush=True)
    catalog=json.loads((out/'films.json').read_text())
    for name in dict.fromkeys(f['shelf'] for f in profiles):
        items=[]
        for f in profiles:
            if f['shelf']!=name:continue
            items.append(dict(key=f['key'],name=f['name'],iso=f.get('displayISO',str(f['iso'])),process=f['process'],desc=f['desc'],state='style',state_en='Artistic emulation; not measured against paired film scans',extra=True))
        catalog.append(dict(shelf=name,films=items))
    assert sum(len(g['films']) for g in catalog)==148
    (out/'films.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=1))
    (out/'extra-films.json').write_text(json.dumps(profiles,ensure_ascii=False,indent=1))
    assert len({hashlib.sha256((photos/(f['key']+'.jpg')).read_bytes()).digest() for f in profiles})==80
    print('148 validated tables and 80 distinct native-developer samples')
else:raise ValueError(mode)
