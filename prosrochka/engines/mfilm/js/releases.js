// The newest release of a kind, from GitHub's API: M-Film's (v*) in M-Film's repository, Darkrooms'
// (app-v*) in its own, darkrooms-app. Darkrooms up to 0.2.2 was published in M-Film's repository too,
// and those releases stay there, so M-Film's are still picked by tag. Kept for an hour in sessionStorage.

export const MFILM = 'HNGSeries/mfilm-canon-film-simulation';
export const DARKROOMS = 'HNGSeries/Darkrooms-app';
const lists = {};

async function releases(repo) {
  if (lists[repo]) return lists[repo];
  const key = repo === MFILM ? 'mfilm.releases' : 'mfilm.releases.' + repo;
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (kept && Date.now() - kept.t < 3600e3) return (lists[repo] = kept.list);
  } catch {}
  const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=30`,
                        { headers: { accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('GitHub ' + r.status);
  const list = (lists[repo] = (await r.json())
    .filter((x) => !x.draft && !x.prerelease)
    .map((x) => ({ tag: x.tag_name, at: x.published_at,
                   assets: x.assets.map((a) => ({ name: a.name, browser_download_url: a.browser_download_url })) })));
  try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), list })); } catch {}
  return list;
}

// the newest in a repository (M-Film's unless named) whose tag passes the test, or null
// (no answer from GitHub, or none)
export async function latestRelease(test, repo = MFILM) {
  try {
    const all = (await releases(repo)).filter((x) => test(x.tag));
    all.sort((a, b) => (a.at < b.at ? 1 : -1));
    return all[0] || null;
  } catch (e) {
    console.warn('releases:', e);
    return null;
  }
}

// A release zip's name, new or old, as ml-dev/tools/zipname.py reads it (zipnametest.mjs checks they agree):
//   mfilm-<model>-<fw>-<version>[-<variant>][_BETA].zip   from 0.2.5   mfilm-eosm2-103-0.2.5_BETA.zip
//   mfilm-<version>-tables.zip                                         mfilm-0.2.5-tables.zip
//   M-Film-<version>-camera-<platform>[-<variant>].zip     0.2.4        M-Film-0.2.4-camera-EOSM.202.zip
//   M-Film-camera-<platform>.zip                           before       M-Film-camera-EOSM.202.zip
//   M-Film-<version>-tables.zip, M-Film-tables.zip
// -> { kind: 'camera' | 'tables', platform, version, variant, beta }, or null
const NEW_CAMERA = /^mfilm-([a-z0-9]+)-([0-9]+)-([0-9][0-9a-z.]*)(?:-([a-z]+))?(_BETA)?\.zip$/;
const NEW_TABLES = /^mfilm-([0-9][0-9a-z.]*)-tables\.zip$/;
const OLD_CAMERA = /^M-Film-(?:([0-9][\w.]*)-)?camera-([A-Z0-9]+\.[0-9]+)(?:-([a-z]+))?\.zip$/;
const OLD_TABLES = /^M-Film-(?:([0-9][\w.]*)-)?tables\.zip$/;
export function parseZip(name) {
  let m = NEW_CAMERA.exec(name);
  if (m) return { kind: 'camera', platform: `${m[1].toUpperCase()}.${m[2]}`, version: m[3], variant: m[4] || '', beta: !!m[5] };
  m = NEW_TABLES.exec(name) || OLD_TABLES.exec(name);
  if (m) return { kind: 'tables', platform: null, version: m[1] || null, variant: '', beta: false };
  m = OLD_CAMERA.exec(name);
  if (m) return { kind: 'camera', platform: m[2], version: m[1] || null, variant: m[3] || '', beta: false };
  return null;
}

// a camera's zip in a release, by either name (above), not a variant such as -nodark:
// { name, browser_download_url }, or null
export function cameraZip(release, platform) {
  if (!release) return null;
  return release.assets.find((a) => {
    const z = parseZip(a.name);
    return z && z.kind === 'camera' && z.platform === platform && !z.variant;
  }) || null;
}
