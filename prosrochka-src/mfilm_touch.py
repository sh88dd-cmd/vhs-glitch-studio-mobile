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
