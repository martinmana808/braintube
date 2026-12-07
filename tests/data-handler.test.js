import { beforeEach, describe, expect, it } from 'vitest';
import { createDataHandler } from '../server/handlers/data.js';
import { createAuthenticator, sha256Hex, shareTokenConsumer } from '../server/lib/auth.js';
import { createTestDatabase, USERS } from './pglite.js';

// The data API against a real (in-memory) Postgres with the real schema.
// Sessions: cookie "s=a" is user a, "s=b" is user b.

let db;
let handler;

const getSessionUserId = async (headers) => ({ 's=a': USERS.a.id, 's=b': USERS.b.id })[headers.cookie] ?? null;

async function send(user, { method = 'POST', body, table } = {}) {
  const res = await handler({
    httpMethod: method,
    headers: user ? { cookie: `s=${user}`, 'content-type': 'application/json' } : {},
    queryStringParameters: table ? { table } : {},
    body: body === undefined ? '' : JSON.stringify(body),
  });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

const write = (user, op) => send(user, { body: op });
const pull = (user) => send(user, { method: 'GET' });

beforeEach(async () => {
  ({ db } = await createTestDatabase());
  const query = (text, params) => db.query(text, params).then((r) => r.rows);
  handler = createDataHandler({
    query,
    auth: createAuthenticator({ consumeShareToken: shareTokenConsumer(query), getSessionUserId }),
    log: { error: () => {} },
  });
  await db.query(`insert into channels (id, user_id, name, cached_videos) values ('UC1', $1, 'Mine', '[{"id":"v1"}]'), ('UC1', $2, 'Theirs', '[]')`, [
    USERS.a.id,
    USERS.b.id,
  ]);
});

describe('data API: access', () => {
  it('needs a session (401 NO_SESSION), and share tokens are not accepted', async () => {
    expect(await pull(null)).toMatchObject({ status: 401, body: { code: 'NO_SESSION' } });
    const token = `bt_${'A'.repeat(43)}`;
    await db.query('insert into share_tokens (user_id, token_hash) values ($1, $2)', [USERS.a.id, sha256Hex(token)]);
    const res = await handler({ httpMethod: 'GET', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(401);
  });

  it('only returns the signed-in user\'s rows', async () => {
    const res = await pull('a');
    expect(res.status).toBe(200);
    expect(res.body.channels).toHaveLength(1);
    expect(res.body.channels[0]).toMatchObject({ name: 'Mine', cached_videos: [{ id: 'v1' }] });
    expect(res.body).toMatchObject({ categories: [], videoMetadata: [], savedItems: [] });
  });

  it('refuses unknown tables, operations and columns', async () => {
    expect((await write('a', { type: 'insert', table: 'user', values: { name: 'x' } })).status).toBe(400);
    expect((await write('a', { type: 'insert', table: 'channels', values: { id: 'UC2' } })).status).toBe(400);
    expect((await write('a', { type: 'update', table: 'channels', values: { 'name" = 1; --': 'x' }, match: { id: 'UC1' } })).status).toBe(400);
    expect((await write('a', { type: 'update', table: 'share_tokens', values: { token_hash: 'f'.repeat(64) }, match: { id: 'x' } })).status).toBe(400);
    expect((await write('a', { type: 'delete', table: 'channels', match: {} })).status).toBe(400);
    expect((await write('a', { type: 'upsert', table: 'saved_items', values: {}, onConflict: 'url' })).status).toBe(400);
  });

  it("can't touch another user's rows, even by naming their user_id", async () => {
    const res = await write('a', { type: 'update', table: 'channels', values: { name: 'Hacked' }, match: { id: 'UC1', user_id: USERS.b.id } });
    expect(res.body.rows).toHaveLength(1); // its own UC1 row, not b's
    const { rows } = await db.query('select user_id, name from channels order by name');
    expect(rows).toEqual([
      { user_id: USERS.a.id, name: 'Hacked' },
      { user_id: USERS.b.id, name: 'Theirs' },
    ]);

    await write('a', { type: 'delete', table: 'channels', match: { id: 'UC1' } });
    expect((await db.query('select user_id from channels')).rows).toEqual([{ user_id: USERS.b.id }]);
  });

  it('never overwrites another user\'s saved item through an upsert on its id', async () => {
    const { body } = await write('b', { type: 'insert', table: 'saved_items', values: { source_type: 'web', url: 'https://b.example', normalized_url: 'https://b.example' } });
    const theirs = body.rows[0];
    const res = await write('a', {
      type: 'upsert',
      table: 'saved_items',
      values: { id: theirs.id, user_id: USERS.a.id, source_type: 'web', url: 'https://evil', normalized_url: 'https://evil', title: 'pwned' },
    });
    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([]);
    const { rows } = await db.query('select user_id, title from saved_items');
    expect(rows).toEqual([{ user_id: USERS.b.id, title: null }]);
  });
});

describe('data API: what the app does', () => {
  it('marks a video watched, then saved (upsert on video_id)', async () => {
    const base = { video_id: 'v1', user_id: 'ignored', seen: true, saved: false, deleted: false, notes: null, custom_title: null, last_updated: '2026-12-07T10:00:00.000Z' };
    await write('a', { type: 'upsert', table: 'video_metadata', values: base });
    await write('a', { type: 'upsert', table: 'video_metadata', values: { ...base, saved: true, notes: 'good one' } });
    const { body } = await pull('a');
    expect(body.videoMetadata).toEqual([
      { video_id: 'v1', seen: true, saved: true, deleted: false, notes: 'good one', custom_title: null, last_updated: '2026-12-07T10:00:00.000Z' },
    ]);
  });

  it('saves, edits and removes saved items (tags array, note, updated_at)', async () => {
    const id = crypto.randomUUID();
    const row = { id, source_type: 'youtube', url: 'https://youtube.com/watch?v=v1', normalized_url: 'https://youtube.com/watch?v=v1', video_id: 'v1', tags: [], tags_status: 'pending' };
    expect((await write('a', { type: 'upsert', table: 'saved_items', values: row })).status).toBe(200);
    await write('a', { type: 'update', table: 'saved_items', values: { note: 'watch later', tags: ['AI', 'Science'] }, match: { id } });
    let saved = (await pull('a')).body.savedItems;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id, note: 'watch later', tags: ['AI', 'Science'], user_id: USERS.a.id });

    await write('a', { type: 'delete', table: 'saved_items', match: { video_id: 'v1', user_id: USERS.a.id } });
    saved = (await pull('a')).body.savedItems;
    expect(saved).toEqual([]);
  });

  it('backfills old saves: upsert many on (user_id, normalized_url), skipping duplicates, returning only new rows', async () => {
    const make = (n) => ({ id: crypto.randomUUID(), source_type: 'web', url: `https://x/${n}`, normalized_url: `https://x/${n}` });
    await write('a', { type: 'insert', table: 'saved_items', values: make(1) });
    const res = await write('a', { type: 'upsert', table: 'saved_items', values: [make(1), make(2), make(3)], onConflict: 'user_id,normalized_url', ignoreDuplicates: true });
    expect(res.body.rows.map((r) => r.url).sort()).toEqual(['https://x/2', 'https://x/3']);
  });

  it('409 for a duplicate link under a different id (the outbox drops it)', async () => {
    await write('a', { type: 'insert', table: 'saved_items', values: { source_type: 'web', url: 'https://x', normalized_url: 'https://x' } });
    const res = await write('a', { type: 'insert', table: 'saved_items', values: { source_type: 'web', url: 'https://x', normalized_url: 'https://x' } });
    expect(res.status).toBe(409);
  });

  it('400 for a value Postgres rejects (the outbox drops it, never retries)', async () => {
    const res = await write('a', { type: 'insert', table: 'saved_items', values: { source_type: 'podcast', url: 'u', normalized_url: 'u' } });
    expect(res.status).toBe(400);
  });

  it('creates and deletes categories; channels in a deleted category fall back to none', async () => {
    const { body } = await write('a', { type: 'insert', table: 'categories', values: { name: 'Science' } });
    const category = body.rows[0];
    expect(category).toMatchObject({ name: 'Science', user_id: USERS.a.id });
    await write('a', { type: 'update', table: 'channels', values: { category_id: category.id }, match: { id: 'UC1' } });
    await write('a', { type: 'update', table: 'channels', values: { category_id: null }, match: { category_id: category.id } });
    await write('a', { type: 'delete', table: 'categories', match: { id: category.id } });
    const res = (await pull('a')).body;
    expect(res.categories).toEqual([]);
    expect(res.channels[0].category_id).toBeNull();
  });

  it('stores the channel video cache as JSON', async () => {
    const videos = [{ id: 'v9', title: 'New', publishedAt: '2026-12-07T09:00:00Z' }];
    await write('a', { type: 'update', table: 'channels', values: { cached_videos: videos, last_synced_at: '2026-12-07T10:00:00.000Z' }, match: { id: 'UC1' } });
    expect((await pull('a')).body.channels[0].cached_videos).toEqual(videos);
  });

  it('share tokens: create, list (no hash), revoke, delete', async () => {
    const hash = sha256Hex(`bt_${'T'.repeat(43)}`);
    const created = await write('a', { type: 'insert', table: 'share_tokens', values: { token_hash: hash, label: 'iPhone' } });
    const token = created.body.rows[0];
    expect(token.token_hash).toBeUndefined();
    let list = await send('a', { method: 'GET', table: 'share_tokens' });
    expect(list.body.rows).toHaveLength(1);
    expect(list.body.rows[0].token_hash).toBeUndefined();
    expect((await send('b', { method: 'GET', table: 'share_tokens' })).body.rows).toEqual([]);

    await write('a', { type: 'update', table: 'share_tokens', values: { revoked_at: new Date().toISOString() }, match: { id: token.id } });
    list = await send('a', { method: 'GET', table: 'share_tokens' });
    expect(list.body.rows[0].revoked_at).toBeTruthy();
    await write('a', { type: 'delete', table: 'share_tokens', match: { id: token.id } });
    expect((await send('a', { method: 'GET', table: 'share_tokens' })).body.rows).toEqual([]);
  });
});
