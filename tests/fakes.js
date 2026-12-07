// In-memory fakes for the share/retag handler tests.
import { vi } from 'vitest';
import { createAuthenticator, sha256Hex } from '../server/lib/auth.js';
import { DuplicateError, NotFoundError } from '../server/lib/db.js';
import { YouTubeError } from '../server/lib/youtube.js';

export const USER_A = '11111111-1111-1111-1111-111111111111';
export const USER_B = '22222222-2222-2222-2222-222222222222';
export const TOKEN_A = `bt_${'A'.repeat(43)}`;
export const TOKEN_B = `bt_${'B'.repeat(43)}`;
export const TOKEN_REVOKED = `bt_${'R'.repeat(43)}`;
/** The web app's session cookie for USER_A (see call()). */
export const SESSION_A = 'session-for-user-a';

export const VIDEOS = {
  aircAruvnKk: {
    id: 'aircAruvnKk',
    title: 'But what is a neural network?',
    description: 'Neural networks from scratch.',
    channelId: 'UCYO_jab_esuFRV4b17AJtAw',
    channelTitle: '3Blue1Brown',
    publishedAt: '2017-10-05T00:00:00Z',
    duration: 'PT18M40S',
    thumbnail: 'https://i.ytimg.com/vi/aircAruvnKk/maxresdefault.jpg',
  },
  dQw4w9WgXcQ: {
    id: 'dQw4w9WgXcQ',
    title: 'Never Gonna Give You Up',
    description: 'The official video.',
    channelId: 'UCuAXFkgsw1L7xaCfnd5JJOw',
    channelTitle: 'Rick Astley',
    publishedAt: '2009-10-25T00:00:00Z',
    duration: 'PT3M33S',
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
  },
};

export const CHANNELS = {
  UCYO_jab_esuFRV4b17AJtAw: { id: 'UCYO_jab_esuFRV4b17AJtAw', name: '3Blue1Brown', thumbnail: 'https://yt3/3b1b', uploadsPlaylistId: 'UUYO_jab_esuFRV4b17AJtAw' },
  UCuAXFkgsw1L7xaCfnd5JJOw: { id: 'UCuAXFkgsw1L7xaCfnd5JJOw', name: 'Rick Astley', thumbnail: 'https://yt3/rick', uploadsPlaylistId: 'UUuAXFkgsw1L7xaCfnd5JJOw' },
  UCHnyfMqiRRG1u_2MsSQLbXA: { id: 'UCHnyfMqiRRG1u_2MsSQLbXA', name: 'Veritasium', thumbnail: 'https://yt3/veritasium', uploadsPlaylistId: 'UUHnyfMqiRRG1u_2MsSQLbXA' },
};

const HANDLES = { veritasium: 'UCHnyfMqiRRG1u_2MsSQLbXA' };

/** Share tokens as consume_share_token() sees them. */
export function createFakeTokens({ tokens } = {}) {
  const rows = new Map(
    (tokens || [
      { token: TOKEN_A, user: USER_A },
      { token: TOKEN_B, user: USER_B },
      { token: TOKEN_REVOKED, user: USER_A, revoked: true },
    ]).map((t, i) => [sha256Hex(t.token), { id: `token-${i}`, user_id: t.user, revoked: Boolean(t.revoked), count: 0 }]),
  );
  return {
    rows,
    consume: vi.fn(async (tokenHash, limit = 60) => {
      const row = rows.get(tokenHash);
      if (!row) return null;
      if (row.revoked) return { token_id: row.id, token_user_id: row.user_id, is_revoked: true, is_allowed: false };
      if (row.count >= limit) return { token_id: row.id, token_user_id: row.user_id, is_revoked: false, is_allowed: false };
      row.count += 1;
      return { token_id: row.id, token_user_id: row.user_id, is_revoked: false, is_allowed: true };
    }),
  };
}

/** Session cookie -> user, like Better Auth's getSession. */
export const fakeSessionUserId = vi.fn(async (headers) => (headers.cookie === `bt_session=${SESSION_A}` ? USER_A : null));

export function createFakeDb() {
  const state = { saved: [], meta: [], channels: [] };
  let seq = 0;
  const copy = (row) => (row ? JSON.parse(JSON.stringify(row)) : null);
  const calls = [];
  const track = (name, userId) => calls.push({ name, userId });

  return {
    state,
    calls,
    async findSavedItem(userId, normalizedUrl) {
      track('findSavedItem', userId);
      return copy(state.saved.find((r) => r.user_id === userId && r.normalized_url === normalizedUrl));
    },
    async insertSavedItem(userId, row) {
      track('insertSavedItem', userId);
      if (state.saved.some((r) => r.user_id === userId && r.normalized_url === row.normalized_url)) {
        throw new DuplicateError('duplicate key');
      }
      seq += 1;
      const created = { id: `item-${seq}`, tags: [], note: null, saved_at: new Date().toISOString(), ...row, user_id: userId };
      state.saved.push(created);
      return copy(created);
    },
    async updateSavedItem(userId, id, patch) {
      track('updateSavedItem', userId);
      const row = state.saved.find((r) => r.user_id === userId && r.id === id);
      if (!row) throw new NotFoundError('not found');
      Object.assign(row, patch);
      return copy(row);
    },
    async listTagCandidates(userId, limit, statuses = ['pending']) {
      track('listTagCandidates', userId);
      return copy(state.saved.filter((r) => r.user_id === userId && statuses.includes(r.tags_status)).slice(0, limit));
    },
    async countTagCandidates(userId, statuses = ['pending']) {
      track('countTagCandidates', userId);
      return state.saved.filter((r) => r.user_id === userId && statuses.includes(r.tags_status)).length;
    },
    async getVideoMeta(userId, videoId) {
      track('getVideoMeta', userId);
      return copy(state.meta.find((r) => r.user_id === userId && r.video_id === videoId));
    },
    async insertVideoMeta(userId, row) {
      track('insertVideoMeta', userId);
      if (state.meta.some((r) => r.user_id === userId && r.video_id === row.video_id)) throw new DuplicateError('duplicate');
      const created = { notes: null, ...row, user_id: userId };
      state.meta.push(created);
      return copy(created);
    },
    async updateVideoMeta(userId, videoId, patch) {
      track('updateVideoMeta', userId);
      const row = state.meta.find((r) => r.user_id === userId && r.video_id === videoId);
      Object.assign(row, patch);
      return copy(row);
    },
    async findChannel(userId, channelId) {
      track('findChannel', userId);
      return copy(state.channels.find((r) => r.user_id === userId && r.id === channelId));
    },
    async insertChannel(userId, row) {
      track('insertChannel', userId);
      if (state.channels.some((r) => r.user_id === userId && r.id === row.id)) throw new DuplicateError('duplicate');
      const created = { ...row, user_id: userId };
      state.channels.push(created);
      return copy(created);
    },
  };
}

export function createFakeYouTube({ quotaExceeded = false } = {}) {
  const units = { count: 0 };
  return {
    units,
    getVideo: vi.fn(async (id) => {
      if (quotaExceeded) throw new YouTubeError('quota', 'QUOTA');
      units.count += 1;
      return VIDEOS[id] ? { ...VIDEOS[id] } : null;
    }),
    getChannel: vi.fn(async (ref) => {
      if (quotaExceeded) throw new YouTubeError('quota', 'QUOTA');
      units.count += 1;
      const id = ref.type === 'id' ? ref.value : HANDLES[String(ref.value).toLowerCase()];
      return CHANNELS[id] ? { ...CHANNELS[id] } : null;
    }),
    getOEmbed: vi.fn(async (url) => {
      const id = new URL(url).searchParams.get('v');
      return VIDEOS[id] ? { title: VIDEOS[id].title, authorName: VIDEOS[id].channelTitle } : null;
    }),
  };
}

export function createFakeFetchPage() {
  return vi.fn(async (url) => {
    if (url.includes('instagram.com')) {
      return { ok: true, url, title: 'Instagram', siteName: 'Instagram', image: 'https://ig/logo.png' };
    }
    if (url.includes('down.example')) {
      return { ok: false, url, title: 'down.example', siteName: 'down.example', error: 'Timed out' };
    }
    return {
      ok: true,
      url,
      title: 'How rockets work',
      description: 'A long read about rockets.',
      image: 'https://cdn.example.com/rocket.jpg',
      siteName: 'Example Science',
    };
  });
}

export function createDeps(overrides = {}) {
  const tokens = overrides.tokens || createFakeTokens();
  let clock = 0;
  return {
    tokens,
    auth: createAuthenticator({
      consumeShareToken: tokens.consume,
      getSessionUserId: fakeSessionUserId,
      rateLimit: overrides.rateLimit ?? 60,
    }),
    db: overrides.db || createFakeDb(),
    youtube: overrides.youtube || createFakeYouTube(),
    fetchPage: overrides.fetchPage || createFakeFetchPage(),
    tagger: overrides.tagger || vi.fn(async () => ({ tags: ['Science'], status: 'done' })),
    now: overrides.now || (() => clock),
    advance: (ms) => {
      clock += ms;
    },
    deadlineMs: overrides.deadlineMs ?? 9000,
    log: { log: () => {}, error: () => {} },
  };
}

/** token: a share token (sent as Bearer), SESSION_A (sent as the session cookie) or null. */
export async function call(handler, { token = TOKEN_A, body, method = 'POST', rawBody } = {}) {
  const headers = !token
    ? {}
    : token === SESSION_A
      ? { Cookie: `bt_session=${token}`, 'Content-Type': 'application/json' }
      : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const response = await handler({
    httpMethod: method,
    headers,
    body: rawBody !== undefined ? rawBody : body === undefined ? '' : JSON.stringify(body),
    isBase64Encoded: false,
  });
  return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : null, headers: response.headers };
}
