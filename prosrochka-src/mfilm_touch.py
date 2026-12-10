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
EXPORT("pros_option") void pros_option(int what, int value) {
    if (what == 0) fos_port_set(FS_SIZE, fos_clamp(value,0,FOS_SIZES-1));
    if (what == 1) fos_port_set(FS_STAMP, !!value);
    if (what == 2) fos_port_set(FS_HUD_STYLE, fos_clamp(value,0,FOS_HUD_STYLES-1));
    if (what == 3) fos_port_set(FS_FSTOP, fos_clamp(value,settings[FS_LENS_WIDE],fos_nfstops-1));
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
