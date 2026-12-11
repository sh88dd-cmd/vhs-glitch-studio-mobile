#!/usr/bin/env bash
set -euo pipefail
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git clone --depth 1 https://github.com/suzvuk/zrno.git "$WORK/zrno"
git clone --depth 1 https://github.com/HNGSeries/mfilm-canon-film-simulation.git "$WORK/mfilm"
git -C "$WORK/zrno" fetch --depth 1 origin 604067df618cb7f165ddc3efc37ea280e8f864c5
git -C "$WORK/zrno" checkout --detach 604067df618cb7f165ddc3efc37ea280e8f864c5
git -C "$WORK/mfilm" fetch --depth 1 origin 7aad4c6f130fa6e43cd7cecba18757c04f5bcc4e
git -C "$WORK/mfilm" checkout --detach 7aad4c6f130fa6e43cd7cecba18757c04f5bcc4e
python3 prosrochka-src/mfilm_touch.py "$WORK/mfilm"
python3 prosrochka-src/extend-films.py "$WORK/mfilm" prepare
(cd "$WORK/zrno/web" && ./build.sh)
(cd "$WORK/mfilm" && env -u MFILM_PLAIN bash ml-dev/filmos/web/build.sh site/fos)
python3 prosrochka-src/extend-films.py "$WORK/mfilm" samples
rm -rf prosrochka
mkdir -p prosrochka/engines/{zrno,mfilm} prosrochka/licenses
cp prosrochka-src/index.html prosrochka-src/app-v09.js prosrochka-src/recover.html prosrochka-src/raw-worker.js prosrochka-src/preview-worker.js prosrochka-src/develop-worker.js prosrochka/
cp -a "$WORK/zrno/web/dist/." prosrochka/engines/zrno/
cp -a "$WORK/mfilm/site/js" "$WORK/mfilm/site/fos" prosrochka/engines/mfilm/
# License notices and exact upstream sources are part of distribution.
for r in zrno mfilm; do
  for f in LICENSE LICENSE.txt COPYING THIRD_PARTY.md README.md; do
    if [ -f "$WORK/$r/$f" ]; then cp "$WORK/$r/$f" "prosrochka/licenses/$r-$f"; fi
  done
  git -C "$WORK/$r" archive HEAD | gzip > "prosrochka/licenses/$r-source.tar.gz"
  printf '%s %s\n' "$r" "$(git -C "$WORK/$r" rev-parse HEAD)" >> prosrochka/licenses/revisions.txt
done
cp prosrochka-src/mfilm_touch.py prosrochka/licenses/mfilm-touch-adapter.py
cp prosrochka-src/extend-films.py prosrochka-src/extra-films.json prosrochka/licenses/
python3 prosrochka-src/finalize.py
