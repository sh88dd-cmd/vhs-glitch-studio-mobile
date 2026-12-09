#!/usr/bin/env bash
set -euo pipefail
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git clone --depth 1 https://github.com/suzvuk/zrno.git "$WORK/zrno"
git clone --depth 1 https://github.com/HNGSeries/mfilm-canon-film-simulation.git "$WORK/mfilm"
(cd "$WORK/zrno/web" && ./build.sh)
(cd "$WORK/mfilm" && env -u MFILM_PLAIN bash ml-dev/filmos/web/build.sh site/fos)
rm -rf prosrochka
mkdir -p prosrochka/engines/{zrno,mfilm} prosrochka/licenses
cp prosrochka-src/index.html prosrochka/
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
python3 prosrochka-src/finalize.py
