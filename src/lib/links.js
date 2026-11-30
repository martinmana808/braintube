// Link parsing, cleaning and classification for "Send to BrainTube".
//
// Pure ESM with no Node- or browser-only APIs: the frontend, the Netlify
// functions and the tests all import this same file.
//
//   extractFirstUrl(text)  -> first http(s) URL found in free text, or null
//   cleanUrl(url)          -> same URL without tracking params (kept as "url")
//   normalizeUrl(url)      -> canonical key used for de-duplication
//   classifyLink(input)    -> { kind, url, normalizedUrl, ...details }

// ---------------------------------------------------------------------------
// Tracking parameters
// ---------------------------------------------------------------------------

const TRACKING_PARAMS = new Set([
  // YouTube / Spotify / Instagram share ids
  'si', 'feature', 'pp', 'igsh', 'igshid', 'ab_channel', 'embeds_referring_euri',
  'embeds_referring_origin', 'source_ve_path',
  // Click ids
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'twclid',
  'ttclid', 'li_fat_id', 'epik', 'srsltid',
  // Mailchimp, HubSpot, Marketo, misc
  'mc_cid', 'mc_eid', '_hsenc', '_hsmi', 'mkt_tok', 'ref', 'ref_src', 'ref_url',
  'referrer', 'spm', 'share_source', 'rdt', 'cmpid', 'campaign_id',
]);

const TRACKING_PREFIXES = ['utm_', 'hsa_', 'pk_', 'mtm_', 'vero_', 'oly_'];

const isTrackingParam = (name) => {
  const key = name.toLowerCase();
  return TRACKING_PARAMS.has(key) || TRACKING_PREFIXES.some((prefix) => key.startsWith(prefix));
};

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

const URL_RE = /https?:\/\/[^\s<>"'`{}|\\^]+/i;
const BARE_KNOWN_RE = /(?:^|[\s(])((?:www\.|m\.)?(?:youtube\.com|youtu\.be|instagram\.com|instagr\.am)\/[^\s<>"'`]*)/i;
const BARE_WWW_RE = /(?:^|[\s(])(www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#][^\s<>"'`]*)?)/i;
const TRAILING_PUNCTUATION = '.,;:!?\'"»”’…*';

const trimTrailing = (candidate) => {
  let value = candidate;
  for (;;) {
    const last = value.slice(-1);
    if (!last) return value;
    if (TRAILING_PUNCTUATION.includes(last)) {
      value = value.slice(0, -1);
      continue;
    }
    const pairs = { ')': '(', ']': '[', '}': '{' };
    if (pairs[last]) {
      const opens = value.split(pairs[last]).length - 1;
      const closes = value.split(last).length - 1;
      if (closes > opens) {
        value = value.slice(0, -1);
        continue;
      }
    }
    return value;
  }
};

/**
 * Returns the first http(s) URL inside `text` (Instagram and many apps share
 * "caption text https://…"), or null. Bare youtube.com / instagram.com / www.
 * links without a scheme are accepted and get https:// prepended.
 */
export function extractFirstUrl(text) {
  if (typeof text !== 'string') return null;
  const source = text.trim();
  if (!source) return null;

  const match = source.match(URL_RE);
  if (match) return trimTrailing(match[0]) || null;

  const bare = source.match(BARE_KNOWN_RE) || source.match(BARE_WWW_RE);
  if (bare) return `https://${trimTrailing(bare[1])}`;

  return null;
}

// ---------------------------------------------------------------------------
// Cleaning and normalisation
// ---------------------------------------------------------------------------

const parseHttpUrl = (value) => {
  if (typeof value !== 'string' || !value) return null;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname;
  const isIpv6 = host.startsWith('[');
  if (!host || (!host.includes('.') && !isIpv6)) return null;
  return parsed;
};

const stripTracking = (parsed) => {
  const names = [...new Set([...parsed.searchParams.keys()])];
  for (const name of names) {
    if (isTrackingParam(name)) parsed.searchParams.delete(name);
  }
  return parsed;
};

/**
 * The URL as shared, minus tracking parameters and text fragments (#:~:text=…).
 * Returns null for anything that is not a valid http(s) URL.
 */
export function cleanUrl(value) {
  const parsed = parseHttpUrl(value);
  if (!parsed) return null;
  stripTracking(parsed);
  if (parsed.hash.startsWith('#:~:')) parsed.hash = '';
  return parsed.toString();
}

const genericNormalize = (parsed) => {
  const url = stripTracking(new URL(parsed.toString()));
  const host = url.hostname.replace(/^(www\.|m\.)/, '');
  const port = url.port ? `:${url.port}` : '';
  let path = url.pathname.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  const params = [...url.searchParams.entries()].sort(([a, av], [b, bv]) =>
    a === b ? av.localeCompare(bv) : a.localeCompare(b),
  );
  const search = params.length ? `?${new URLSearchParams(params).toString()}` : '';
  return `https://${host}${port}${path === '/' ? '' : path}${search}`;
};

/**
 * Canonical key for de-duplication: YouTube videos become
 * https://www.youtube.com/watch?v=ID, Instagram posts /p|reel|tv/ID/,
 * everything else https + host without www./m. + path without trailing
 * slash + sorted query without tracking params and without hash.
 */
export function normalizeUrl(value) {
  const result = classifyLink(value);
  return result.kind === 'invalid' ? null : result.normalizedUrl;
}

// ---------------------------------------------------------------------------
// YouTube
// ---------------------------------------------------------------------------

const YOUTUBE_HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtube-nocookie.com', 'www.youtube-nocookie.com',
]);
const YOUTU_BE_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_PATH_PREFIXES = new Set(['shorts', 'live', 'embed', 'v', 'e']);
// First path segments that are YouTube features, not legacy vanity channel URLs.
const YOUTUBE_RESERVED = new Set([
  'about', 'account', 'ads', 'attribution_link', 'c', 'channel', 'creators', 'embed',
  'feed', 'gaming', 'hashtag', 'howyoutubeworks', 'kids', 'live', 'logout', 'music',
  'new', 'oops', 'playlist', 'post', 'premium', 'redirect', 'results', 'shorts',
  'signin', 'source', 'supported_browsers', 't', 'trending', 'upload', 'user', 'v',
  'e', 'watch', 'yt', 'jobs', 'press', 'copyright', 'channel_switcher', 'podcasts',
  'courses', 'movies', 'store', 'fashion', 'learning', 'sports', 'news', 'select',
]);

const parseTimestamp = (raw) => {
  if (!raw) return undefined;
  const value = String(raw).trim().toLowerCase();
  if (/^\d+s?$/.test(value)) return parseInt(value, 10);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return undefined;
  return (parseInt(match[1] || '0', 10) * 3600) + (parseInt(match[2] || '0', 10) * 60) + parseInt(match[3] || '0', 10);
};

const safeDecode = (segment) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const youtubeVideo = (parsed, videoId) => {
  const startSeconds = parseTimestamp(parsed.searchParams.get('t') || parsed.searchParams.get('start'));
  const result = {
    kind: 'youtube_video',
    url: cleanUrl(parsed.toString()),
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
    videoId,
  };
  if (startSeconds !== undefined) result.startSeconds = startSeconds;
  return result;
};

const youtubeChannel = (parsed, type, value, normalizedPath) => ({
  kind: 'youtube_channel',
  url: cleanUrl(parsed.toString()),
  normalizedUrl: `https://www.youtube.com/${normalizedPath}`,
  channelRef: { type, value },
});

const invalid = (reason) => ({ kind: 'invalid', url: null, normalizedUrl: null, reason });

const web = (parsed) => ({
  kind: 'web',
  url: cleanUrl(parsed.toString()),
  normalizedUrl: genericNormalize(parsed),
});

const classifyYouTube = (parsed, depth = 0) => {
  const host = parsed.hostname;
  const parts = parsed.pathname.split('/').filter(Boolean).map(safeDecode);

  if (YOUTU_BE_HOSTS.has(host)) {
    if (!parts[0]) return web(parsed);
    return VIDEO_ID_RE.test(parts[0]) ? youtubeVideo(parsed, parts[0]) : invalid('Invalid YouTube video id');
  }

  const first = (parts[0] || '').toLowerCase();

  if (first === 'watch') {
    const id = parsed.searchParams.get('v');
    if (!id) return web(parsed);
    return VIDEO_ID_RE.test(id) ? youtubeVideo(parsed, id) : invalid('Invalid YouTube video id');
  }

  if (VIDEO_PATH_PREFIXES.has(first) && parts[1]) {
    if (parts[1] === 'videoseries') return web(parsed); // embedded playlist, not a video
    return VIDEO_ID_RE.test(parts[1]) ? youtubeVideo(parsed, parts[1]) : invalid('Invalid YouTube video id');
  }

  if (first === 'attribution_link' && depth === 0) {
    const inner = parsed.searchParams.get('u');
    if (inner && inner.startsWith('/')) {
      return classifyYouTube(new URL(`https://www.youtube.com${inner}`), depth + 1);
    }
    return web(parsed);
  }

  if (parts[0] && parts[0].startsWith('@') && parts[0].length > 1) {
    const handle = parts[0].slice(1);
    if (/\s/.test(handle)) return invalid('Invalid YouTube handle');
    return youtubeChannel(parsed, 'handle', handle, `@${handle.toLowerCase()}`);
  }

  if (first === 'channel' && parts[1]) {
    return CHANNEL_ID_RE.test(parts[1])
      ? youtubeChannel(parsed, 'id', parts[1], `channel/${parts[1]}`)
      : invalid('Invalid YouTube channel id');
  }

  if ((first === 'c' || first === 'user') && parts[1]) {
    const type = first === 'c' ? 'custom' : 'user';
    return youtubeChannel(parsed, type, parts[1], `${first}/${parts[1].toLowerCase()}`);
  }

  if (parts.length >= 1 && !YOUTUBE_RESERVED.has(first) && /^[A-Za-z0-9_.-]+$/.test(parts[0])) {
    // Legacy vanity URL: youtube.com/<name>
    return youtubeChannel(parsed, 'custom', parts[0], `c/${parts[0].toLowerCase()}`);
  }

  return web(parsed);
};

// ---------------------------------------------------------------------------
// Instagram
// ---------------------------------------------------------------------------

const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com', 'instagr.am', 'www.instagr.am']);
const INSTAGRAM_POST_TYPES = { p: 'p', reel: 'reel', reels: 'reel', tv: 'tv' };
const SHORTCODE_RE = /^[A-Za-z0-9_-]{5,64}$/;
const INSTAGRAM_USERNAME_RE = /^[A-Za-z0-9._]{1,30}$/;
const INSTAGRAM_PROFILE_TABS = new Set(['reels', 'tagged', 'guides', 'saved', 'followers', 'following', 'featured', 'igtv']);
const INSTAGRAM_RESERVED = new Set([
  'about', 'accounts', 'api', 'ar', 'audio', 'challenge', 'create', 'developer', 'direct',
  'directory', 'emails', 'explore', 'help', 'legal', 'lite', 'login', 'oauth', 'p', 'press',
  'privacy', 'reel', 'reels', 's', 'session', 'signup', 'stories', 'tv', 'web', 'threads',
  'topics', 'locations', 'nametag', 'qr', 'your_activity', 'archive', 'terms',
]);

const instagramPost = (parsed, type, code) => ({
  kind: 'instagram_post',
  url: cleanUrl(parsed.toString()),
  normalizedUrl: `https://www.instagram.com/${type}/${code}/`,
  postId: code,
  postType: type,
});

const classifyInstagram = (parsed) => {
  const parts = parsed.pathname.split('/').filter(Boolean).map(safeDecode);
  const first = (parts[0] || '').toLowerCase();

  // /p/ID, /reel/ID, /reels/ID, /tv/ID
  if (INSTAGRAM_POST_TYPES[first] && parts[1] && parts[1].toLowerCase() !== 'audio' && SHORTCODE_RE.test(parts[1])) {
    return instagramPost(parsed, INSTAGRAM_POST_TYPES[first], parts[1]);
  }

  // /<username>/p/ID and /<username>/reel/ID
  const second = (parts[1] || '').toLowerCase();
  if (
    parts.length >= 3 &&
    INSTAGRAM_POST_TYPES[second] &&
    INSTAGRAM_USERNAME_RE.test(parts[0]) &&
    !INSTAGRAM_RESERVED.has(first) &&
    SHORTCODE_RE.test(parts[2])
  ) {
    return instagramPost(parsed, INSTAGRAM_POST_TYPES[second], parts[2]);
  }

  if (
    parts.length >= 1 &&
    !INSTAGRAM_RESERVED.has(first) &&
    INSTAGRAM_USERNAME_RE.test(parts[0]) &&
    (parts.length === 1 || INSTAGRAM_PROFILE_TABS.has(second))
  ) {
    return {
      kind: 'instagram_profile',
      url: cleanUrl(parsed.toString()),
      normalizedUrl: `https://www.instagram.com/${first}/`,
      username: parts[0],
    };
  }

  return web(parsed);
};

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/**
 * Classifies free text or a URL.
 *
 * Returns one of:
 *   { kind: 'youtube_video',     url, normalizedUrl, videoId, startSeconds? }
 *   { kind: 'youtube_channel',   url, normalizedUrl, channelRef: { type: 'id'|'handle'|'custom'|'user', value } }
 *   { kind: 'instagram_post',    url, normalizedUrl, postId, postType: 'p'|'reel'|'tv' }
 *   { kind: 'instagram_profile', url, normalizedUrl, username }
 *   { kind: 'web',               url, normalizedUrl }
 *   { kind: 'invalid',           url: null, normalizedUrl: null, reason }
 *
 * `url` is the shared URL without tracking params; `normalizedUrl` is the
 * canonical de-duplication key. Handle values never include the "@".
 */
export function classifyLink(input) {
  const raw = extractFirstUrl(typeof input === 'string' ? input : '');
  if (!raw) return invalid('No link found');

  const parsed = parseHttpUrl(raw);
  if (!parsed) return invalid('Not a valid http(s) link');

  if (YOUTUBE_HOSTS.has(parsed.hostname) || YOUTU_BE_HOSTS.has(parsed.hostname)) {
    return classifyYouTube(parsed);
  }
  if (INSTAGRAM_HOSTS.has(parsed.hostname)) {
    return classifyInstagram(parsed);
  }
  return web(parsed);
}

// ---------------------------------------------------------------------------
// Options shown by the iOS Shortcut, and the actions behind them
// ---------------------------------------------------------------------------

export const ACTIONS = Object.freeze(['inspect', 'save_item', 'follow_source', 'both']);

export const OPTION_LABELS = Object.freeze({
  saveVideo: 'Save video',
  followChannel: 'Follow channel',
  both: 'Both',
  savePost: 'Save post',
  savePage: 'Save page',
});

const LABEL_ACTIONS = {
  'save video': 'save_item',
  'save post': 'save_item',
  'save page': 'save_item',
  'follow channel': 'follow_source',
  both: 'both',
};

const OPTIONS_BY_KIND = {
  youtube_video: [OPTION_LABELS.saveVideo, OPTION_LABELS.followChannel, OPTION_LABELS.both],
  youtube_channel: [OPTION_LABELS.followChannel],
  instagram_post: [OPTION_LABELS.savePost],
  web: [OPTION_LABELS.savePage],
  instagram_profile: [],
  invalid: [],
};

const ACTIONS_BY_KIND = {
  youtube_video: ['save_item', 'follow_source', 'both'],
  youtube_channel: ['follow_source'],
  instagram_post: ['save_item'],
  web: ['save_item'],
  instagram_profile: [],
  invalid: [],
};

export const TYPE_LABELS = Object.freeze({
  youtube_video: 'YouTube video',
  youtube_channel: 'YouTube channel',
  instagram_post: 'Instagram post',
  instagram_profile: 'Instagram profile',
  web: 'Web page',
  invalid: 'Invalid link',
});

/** Option labels to offer for a link kind (a new array each call). */
export function optionsFor(kind) {
  return [...(OPTIONS_BY_KIND[kind] || [])];
}

/** Write actions allowed for a link kind ('inspect' is always allowed). */
export function actionsFor(kind) {
  return [...(ACTIONS_BY_KIND[kind] || [])];
}

/**
 * Maps an action name or an option label (case-insensitive) to its action:
 * 'inspect' | 'save_item' | 'follow_source' | 'both', or null when unknown.
 */
export function labelToAction(value) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  if (!key) return null;
  if (ACTIONS.includes(key)) return key;
  return LABEL_ACTIONS[key] || null;
}
