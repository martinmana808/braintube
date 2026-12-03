// Lazy-loaded screens live in their own hashed files. After a deploy the old
// files are gone, so a tab opened before the deploy can't load them any more
// ("Failed to fetch dynamically imported module"). Reload once to pick up the
// new version instead of showing an error. At most one automatic reload every
// 10 seconds, so a real failure (e.g. offline and not cached) still surfaces.

const KEY = 'bt:chunk-reload-at';
const MIN_GAP_MS = 10_000;

export function importWithReload(
  load,
  { storage = globalThis.sessionStorage, reload = () => window.location.reload(), now = Date.now } = {},
) {
  return load().catch((error) => {
    let last = 0;
    try {
      last = Number(storage?.getItem(KEY) || 0);
    } catch {
      // storage unavailable: fall through and surface the error
      throw error;
    }
    if (now() - last < MIN_GAP_MS) throw error;
    try {
      storage.setItem(KEY, String(now()));
    } catch {
      throw error;
    }
    reload();
    return new Promise(() => {}); // the page is reloading
  });
}
