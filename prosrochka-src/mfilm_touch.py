from pathlib import Path
import sys
root=Path(sys.argv[1])/'ml-dev/filmos'
p=root/'web/web.c'
s=p.read_text()
needle='void fos_port_action(int a, int x, int y)'
assert needle in s
# This is a thin touch adapter for the original roll/shutter/darkroom APIs.
# The processing, LUTs, grain, RAW decoder and JPEG encoder are untouched.
s=s.replace(needle,'''void dark_queue_clear(void);
void dark_queue_add(int roll);

EXPORT("pros_can_pixels") const uint8_t *pros_can_pixels(int left, int mid, int right, int exposures) {
    static uint8_t px[FOS_W * FOS_H];
    struct fos_canvas cv = { .px=px, .pitch=FOS_W, .w=FOS_W, .h=FOS_H, .cx0=0, .cy0=0, .cx1=FOS_W, .cy1=FOS_H };
    memset(px, 0, sizeof(px));
    int ids[3] = {left,right,mid};
    int xs[3] = {145,575,360};
    int scales[3] = {175,175,256};
    for (int j=0;j<3;j++) {
        if(ids[j]<0 || ids[j]>=fos_nfilms) continue;
        struct fos_can *c=fos_can_new(ids[j],exposures);
        if(!c) continue;
        struct fos_can_pose p={.cx8=xs[j]*256,.floor_y=375,.scale=scales[j],.rot=j==0?-4500:j==1?4500:0,.light=j==2?256:160,.leader=256,.reflect=45,.fast=0};
        fos_can_draw(&cv,c,&p);
        fos_can_free(c);
    }
    return px;
}
EXPORT("pros_can_palette") const uint32_t *pros_can_palette(void) { return fos_pal; }
/* Worker-only initialization: the normal web_main loop loads these before its first sleep.
 * The preview worker must load the same catalog without starting a UI loop. */
EXPORT("pros_preview_init") int pros_preview_init(void) {
    fos_ui_init();
    sim_fonts();
    sim_films();
    return fos_nfilms;
}
EXPORT("pros_film_count") int pros_film_count(void) { return fos_nfilms; }
EXPORT("pros_film_key") const char *pros_film_key(int i) {
    return i >= 0 && i < fos_nfilms ? fos_films[i].key : "";
}
EXPORT("pros_load") int pros_load(int film, int exposures) {
    if (ui_running || film < 0 || film >= fos_nfilms || exposures < 1 || exposures > 36) return 0;
    if (roll.loaded && roll.shot) return 0;
    if (roll.loaded) rewind_roll();
    settings[FS_FILM] = film;
    load_roll(film, exposures);
    return 1;
}
EXPORT("pros_restore_roll") int pros_restore_roll(int film, int exposures, int shot, int last_file) {
    if(ui_running || film<0 || film>=fos_nfilms || exposures<1 || exposures>36 || shot<0 || shot>exposures || last_file<0) return 0;
    if(roll.loaded) rewind_roll();
    settings[FS_FILM]=film;
    load_roll(film,exposures);
    roll.shot=shot;
    if(file_no<last_file) file_no=last_file;
    end_due=0;
    return 1;
}
EXPORT("pros_option") void pros_option(int what, int value) {
    if (what == 0) fos_port_set(FS_SIZE, fos_clamp(value,0,FOS_SIZES-1));
    if (what == 1) fos_port_set(FS_STAMP, !!value);
    if (what == 2) fos_port_set(FS_HUD_STYLE, fos_clamp(value,0,FOS_HUD_STYLES-1));
    if (what == 3) fos_port_set(FS_FSTOP, fos_clamp(value,settings[FS_LENS_WIDE],fos_nfstops-1));
}
static struct fos_dev *pros_dev = 0;
static char pros_when[20];
static char pros_err[120];
EXPORT("pros_when_ptr") char *pros_when_ptr(void) { return pros_when; }
EXPORT("pros_frame_error") const char *pros_frame_error(void) { return pros_err; }
EXPORT("pros_frame_start") int pros_frame_start(int film, int frame, int number, int stamp, int aperture) {
    if(pros_dev || film<0 || film>=fos_nfilms) return 0;
    char rawpath[80], fstop[8], cache[64];
    snprintf(rawpath,sizeof(rawpath),"/card/DCIM/100CANON/IMG_%04d.CR2",number);
    fos_format_fstop(fstop,sizeof(fstop),aperture);
    fos_lab_cache_dir(cache,sizeof(cache));
    fos_dev_cache(cache);
    pros_dev=fos_dev_start(rawpath,"/card/ML/DARKROOM/PROS.BMP",film,frame,pros_when,fstop);
    if(!pros_dev) return 0;
    fos_dev_jpeg(pros_dev,"/card/DCIM/100CANON/PROS.JPG");
    fos_dev_big(pros_dev,FOS_SIZE_L,0);
    fos_dev_stamp(pros_dev,stamp);
    pros_err[0]=0;
    return 1;
}
void fos_dev_pros_iso(struct fos_dev *d, float stops, float grain);
EXPORT("pros_frame_iso") void pros_frame_iso(float stops,float grain) {
    if(pros_dev) fos_dev_pros_iso(pros_dev,stops,grain);
}
EXPORT("pros_frame_step") int pros_frame_step(void) {
    if(!pros_dev) return -1;
    int p=fos_dev_step(pros_dev,12);
    if(p<0) snprintf(pros_err,sizeof(pros_err),"%s",fos_dev_error(pros_dev));
    return p;
}
EXPORT("pros_frame_preview") const uint8_t *pros_frame_preview(void) {
    static uint8_t preview[160*106];
    if(!pros_dev || !fos_dev_preview(pros_dev,preview,160,106))return 0;
    return preview;
}
EXPORT("pros_frame_end") void pros_frame_end(void) {
    if(pros_dev){fos_dev_free(pros_dev);pros_dev=0;}
}
EXPORT("pros_finish_roll") void pros_finish_roll(void) {
    if(roll.loaded) rewind_roll();
    end_due=0; fos_dev_release();
}

EXPORT("pros_develop") int pros_develop(void) {
    if (ui_running || !roll.loaded || !roll.shot) return 0;
    int number = roll.number;
    rewind_roll();
    end_due = 0;
    dark_queue_clear();
    dark_queue_add(number);
    open_req = 7; /* enter the original develop screen directly */
    return 1;
}

'''+needle,1)
assert 'open_req = FOS_OPEN_BOOT;' in s
s=s.replace('open_req = FOS_OPEN_BOOT;', 'open_req = -1;',1)
# The Russian shell displays the end-of-roll prompt, rather than opening the English canvas.
s=s.replace('open_req = FOS_OPEN_END;\n        }','/* mobile shell handles end of roll */\n        }',1)
p.write_text(s)
p=root/'fos_ui.c'
s=p.read_text()
needle='case FOS_OPEN_DARKROOM: screen = SCR_DARK; dark_enter(0); break;'
assert needle in s
s=s.replace(needle,needle+'\n            case 7: screen = SCR_DEVELOP; develop_enter(0); break;',1)
p.write_text(s)

p=root/'../..'/'site/js/camera.js'
s=p.read_text()
needle='const pfm = this.live.capturePFM(864, 576);'
assert needle in s
s=s.replace(needle,'const portrait = !!this.prosPortrait;\n      const w = this.prosFull ? 2592 : 1728, h = this.prosFull ? 1728 : 1152;\n      const pfm = this.live.capturePFM(portrait ? h : w, portrait ? w : h);',1)
needle="['mkcr2', name, '--small', '--image', '/tmp/shot.pfm', '--seed', String(n)]"
assert needle in s
s=s.replace(needle,"['mkcr2', name, ...(this.prosFull ? [] : ['--half']), '--image', '/tmp/shot.pfm', '--seed', String(n), '--ev', String(this.prosEV || 0), ...(portrait ? ['--portrait'] : [])]",1)
p.write_text(s)

# High-resolution web prints: the original box-demosaic and film processing stay intact.
p=root/'fos_dev.c'
s=p.read_text()
assert '#define BIG_BANDS   64' in s
s=s.replace('#define BIG_BANDS   64','#define BIG_BANDS   128',1)
# Per-frame scanner gain after automatic metering. Do not alter the stock's LUT hash.
needle='    const struct fos_look *look;'
assert needle in s
s=s.replace(needle,needle+'\n    float pros_iso_ev, pros_iso_grain;',1)
needle='void fos_dev_stamp(struct fos_dev *d, int on)'
assert needle in s
s=s.replace(needle,'''void fos_dev_pros_iso(struct fos_dev *d,float stops,float grain)
{
    if(!d)return;
    d->pros_iso_ev=stops < -3 ? -3 : stops > 3 ? 3 : stops;
    d->pros_iso_grain=grain < .5f ? .5f : grain > 2.0f ? 2.0f : grain;
}
'''+needle,1)
needle='    for (int c = 0; c < 3; c++) d->mul[c] = (int) (k * 4096 + 0.5f);'
assert needle in s
s=s.replace(needle,'    k *= exp2f(d->pros_iso_ev);\n'+needle,1)
assert s.count('grain_strength(L->grain,')==2
s=s.replace('grain_strength(L->grain,','grain_strength(L->grain * (d->pros_iso_grain > 0 ? d->pros_iso_grain : 1.0f),')
p.write_text(s)

# The synthetic-negative generator accepts compact RGB instead of allocating two float images.
# Its camera conversion, grain/noise, and lossless JPEG predictor are unchanged.
p=root/'sim/tools/mkcr2.c'
s=p.read_text()
needle='static int photo_w, photo_h;'
assert needle in s
s=s.replace(needle,needle+'''
static uint8_t *photo8;
static double photo_lin[256];
static int load_ppm(const char *path)
{
    FILE *f=fopen(path,"rb"); char kind[3]={0}; int max=0;
    if(!f || fscanf(f,"%2s %d %d %d",kind,&photo_w,&photo_h,&max)!=4 || strcmp(kind,"P6") || max!=255 || fgetc(f)==EOF || photo_w<1 || photo_h<1 || (size_t)photo_w*photo_h>13000000) { if(f)fclose(f); return 0; }
    size_t n=(size_t)photo_w*photo_h*3;
    photo8=malloc(n);
    if(!photo8 || fread(photo8,1,n,f)!=n){fclose(f);return 0;}
    fclose(f);
    for(int i=0;i<256;i++){double v=i/255.0;photo_lin[i]=v<=.04045?v/12.92:pow((v+.055)/1.055,2.4);}
    return 1;
}
''',1)
s=s.replace('if (photo)\n    {','if (photo || photo8)\n    {',1)
needle='const float *p = photo + ((size_t) py * photo_w + px) * 3;\n                for (int i = 0; i < 3; i++) rgb[i] += w * p[i];'
assert needle in s
s=s.replace(needle,'''size_t at=((size_t)py*photo_w+px)*3;
                for(int i=0;i<3;i++) rgb[i]+=w*(photo8?photo_lin[photo8[at+i]]:photo[at+i]);''',1)
needle='else if (!strcmp(argv[i], "--image")'
assert needle in s
s=s.replace(needle,'else if (!strcmp(argv[i], "--ppm") && i + 1 < argc) { if (!load_ppm(argv[++i])) return 1; }\n        '+needle,1)
# Read the lossless-JPEG sequence directly from raw in both predictor passes.
needle='static void ljpeg_write(int clrs, int slices[3])'
if needle not in s:
    import re
    m=re.search(r'static void ljpeg_write\([^\n]*\)',s)
    assert m, 'ljpeg_write declaration'
    needle=m.group(0)
s=s.replace(needle,'''static uint16_t pros_seq_at(size_t i, const int *slices)
{
    size_t block=(size_t)slices[1]*RAW_H;
    int slice=block ? (int)(i/block) : 0;
    if(slice>slices[0])slice=slices[0];
    size_t k=i-(size_t)slice*block;
    int w=slice<slices[0]?slices[1]:slices[2];
    return raw[(k/w)*(size_t)RAW_W+(size_t)slice*slices[1]+k%w];
}
'''+needle,1)
a=s.index('    uint16_t *seq = malloc(n * 2);')
b=s.index('    int vpred[4];',a)
s=s[:a]+s[b:]
s=s.replace('int pred = col ? seq[i - clrs] : vpred[c];\n                int d = (int) seq[i] - pred;\n                if (!col) vpred[c] = seq[i];\n                diff[i] = d;', '''int value=pros_seq_at(i,slices);
                int pred=col?pros_seq_at(i-clrs,slices):vpred[c];
                int d=value-pred;
                if(!col)vpred[c]=value;''',1)
needle='    for (size_t i = 0; i < n; i++)\n    {\n        int c = (int) (i % jwide) % clrs, d = diff[i], s = ssss(d);'
assert needle in s
s=s.replace(needle,'''    for(int c=0;c<clrs;c++)vpred[c]=1<<13;
    for (size_t i = 0; i < n; i++)
    {
        int col=(int)(i%jwide)/clrs,c=(int)(i%jwide)%clrs;
        int value=pros_seq_at(i,slices),d=value-(col?pros_seq_at(i-clrs,slices):vpred[c]),s=ssss(d);
        if(!col)vpred[c]=value;''',1)
s=s.replace('    free(seq);\n    free(diff);','',1)
s=s.replace('    expose(portrait, ev);\n    ljpeg_write(clrs, slices);','    expose(portrait, ev);\n    free(photo8); photo8=0;\n    ljpeg_write(clrs, slices);\n    if(!raw_out){free(raw);raw=0;}',1)
p.write_text(s)
