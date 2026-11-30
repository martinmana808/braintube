// Small localStorage helpers. Every cache key is scoped to the signed-in user
// so two accounts on the same browser never see each other's data.

const PREFIX = 'bt:v2';

export const userKey = (userId, name) => `${PREFIX}:${userId}:${name}`;

export function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`[storage] could not write ${key}`, error);
  }
}

/** Old (v1) global caches we still read once, for backwards compatibility. */
export const LEGACY_KEYS = {
  videosCache: 'bt_videos_cache',
  apiKeys: 'bt_api_keys',
};
