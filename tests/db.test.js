import { beforeEach, describe, expect, it } from 'vitest';
import { createAuthenticator, sha256Hex, shareTokenConsumer } from '../server/lib/auth.js';
import { DuplicateError, NotFoundError, createDb } from '../server/lib/db.js';
import { createTestDatabase, USERS } from './pglite.js';

// The share/retag functions' data access and the share-token check, on a real
// (in-memory) Postgres with the real schema.

let db;
let query;
let data;

beforeEach(async () => {
  ({ db, query } = await createTestDatabase());
  data = createDb(query);
});

describe('createDb', () => {
  it('inserts and finds saved items per user; a duplicate link is a DuplicateError', async () => {
    const row = { source_type: 'web', url: 'https://x', normalized_url: 'https://x', title: 'X', tags_status: 'pending', note: null };
    const item = await data.insertSavedItem(USERS.a.id, row);
    expect(item).toMatchObject({ user_id: USERS.a.id, title: 'X', tags: [] });
    expect(await data.findSavedItem(USERS.a.id, 'https://x')).toMatchObject({ id: item.id });
    expect(await data.findSavedItem(USERS.b.id, 'https://x')).toBeNull();
    await expect(data.insertSavedItem(USERS.a.id, row)).rejects.toBeInstanceOf(DuplicateError);
    // the same link is fine for someone else
    expect(await data.insertSavedItem(USERS.b.id, row)).toMatchObject({ user_id: USERS.b.id });
  });

  it('updates only the owner\'s item; someone else\'s id is NotFound', async () => {
    const item = await data.insertSavedItem(USERS.a.id, { source_type: 'web', url: 'u', normalized_url: 'u' });
    const updated = await data.updateSavedItem(USERS.a.id, item.id, { tags: ['AI'], tags_status: 'done' });
    expect(updated).toMatchObject({ tags: ['AI'], tags_status: 'done' });
    expect(Date.parse(updated.updated_at)).toBeGreaterThanOrEqual(Date.parse(item.updated_at));
    await expect(data.updateSavedItem(USERS.b.id, item.id, { title: 'x' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lists and counts tag candidates, newest first', async () => {
    for (const [n, status] of [[1, 'pending'], [2, 'failed'], [3, 'done'], [4, 'pending']]) {
      await data.insertSavedItem(USERS.a.id, { source_type: 'web', url: `u${n}`, normalized_url: `u${n}`, tags_status: status, saved_at: `2026-12-0${n}T00:00:00Z` });
    }
    expect((await data.listTagCandidates(USERS.a.id, 10)).map((r) => r.url)).toEqual(['u4', 'u1']);
    expect((await data.listTagCandidates(USERS.a.id, 1, ['pending', 'failed'])).map((r) => r.url)).toEqual(['u4']);
    expect(await data.countTagCandidates(USERS.a.id, ['pending', 'failed'])).toBe(3);
    expect(await data.countTagCandidates(USERS.b.id)).toBe(0);
  });

  it('video metadata: insert, read, update', async () => {
    await data.insertVideoMeta(USERS.a.id, { video_id: 'v1', seen: false, saved: true, deleted: false, last_updated: new Date().toISOString() });
    await expect(data.insertVideoMeta(USERS.a.id, { video_id: 'v1', saved: true })).rejects.toBeInstanceOf(DuplicateError);
    expect(await data.getVideoMeta(USERS.a.id, 'v1')).toEqual({ video_id: 'v1', user_id: USERS.a.id, seen: false, saved: true, deleted: false, notes: null });
    expect(await data.updateVideoMeta(USERS.a.id, 'v1', { notes: 'hi' })).toMatchObject({ notes: 'hi' });
    expect(await data.getVideoMeta(USERS.b.id, 'v1')).toBeNull();
  });

  it('channels: insert (with an empty JSON cache) and find', async () => {
    const channel = await data.insertChannel(USERS.a.id, { id: 'UC1', name: 'One', thumbnail: null, uploads_playlist_id: 'UU1', visible: true, category_id: null, cached_videos: [], last_synced_at: null });
    expect(channel).toMatchObject({ id: 'UC1', user_id: USERS.a.id, visible: true });
    expect(await data.findChannel(USERS.a.id, 'UC1')).toMatchObject({ name: 'One' });
    expect(await data.findChannel(USERS.b.id, 'UC1')).toBeNull();
    const { rows } = await db.query('select cached_videos from channels');
    expect(rows[0].cached_videos).toEqual([]);
  });
});

describe('share tokens (consume_share_token)', () => {
  const TOKEN = `bt_${'Q'.repeat(43)}`;
  const authenticate = (rateLimit) =>
    createAuthenticator({ consumeShareToken: shareTokenConsumer(query), getSessionUserId: async () => null, rateLimit });
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeEach(async () => {
    await db.query('insert into share_tokens (user_id, token_hash) values ($1, $2)', [USERS.b.id, sha256Hex(TOKEN)]);
  });

  it('resolves the token to its owner and records the use', async () => {
    expect(await authenticate(60)(bearer)).toMatchObject({ ok: true, userId: USERS.b.id, via: 'token' });
    const { rows } = await db.query('select last_used_at, rate_window_count from share_tokens');
    expect(rows[0].last_used_at).toBeTruthy();
    expect(rows[0].rate_window_count).toBe(1);
  });

  it('rate limits per token', async () => {
    const auth = authenticate(2);
    expect((await auth(bearer)).ok).toBe(true);
    expect((await auth(bearer)).ok).toBe(true);
    expect(await auth(bearer)).toMatchObject({ ok: false, status: 429 });
  });

  it('rejects unknown and revoked tokens', async () => {
    expect(await authenticate(60)({ authorization: `Bearer bt_${'Z'.repeat(43)}` })).toMatchObject({ ok: false, status: 401 });
    await db.query('update share_tokens set revoked_at = now()');
    expect(await authenticate(60)(bearer)).toMatchObject({ ok: false, status: 401, message: 'This token was revoked' });
  });
});
