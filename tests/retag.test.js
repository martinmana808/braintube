import { describe, expect, it, vi } from 'vitest';
import { createRetagHandler } from '../server/handlers/retag.js';
import { SESSION_A, TOKEN_A, USER_A, USER_B, call, createDeps } from './fakes.js';

const seed = (deps) => {
  deps.db.state.saved.push(
    { id: 'p1', user_id: USER_A, title: 'Rockets', source_type: 'web', tags: [], tags_status: 'pending' },
    { id: 'p2', user_id: USER_A, title: 'Neural nets', source_type: 'youtube', tags: [], tags_status: 'pending' },
    { id: 'f1', user_id: USER_A, title: 'Old failure', source_type: 'web', tags: [], tags_status: 'failed' },
    { id: 'd1', user_id: USER_A, title: 'Done', source_type: 'web', tags: ['AI'], tags_status: 'done' },
    { id: 'b1', user_id: USER_B, title: 'Someone else', source_type: 'web', tags: [], tags_status: 'pending' },
  );
};

describe('retag', () => {
  it('only accepts the web app session, not share tokens', async () => {
    const deps = createDeps();
    const res = await call(createRetagHandler(deps), { token: TOKEN_A, body: {} });
    expect(res.status).toBe(401);
  });

  it('tags the user\'s pending items only', async () => {
    const deps = createDeps();
    seed(deps);
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: {} });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 2, remaining: 0 });
    expect(res.body.items.map((i) => i.id).sort()).toEqual(['p1', 'p2']);
    expect(deps.db.state.saved.find((r) => r.id === 'b1').tags_status).toBe('pending');
    expect(deps.db.state.saved.find((r) => r.id === 'f1').tags_status).toBe('failed');
  });

  it('includeFailed also retries failed items', async () => {
    const deps = createDeps();
    seed(deps);
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: { includeFailed: true } });
    expect(res.body.processed).toBe(3);
    expect(deps.db.state.saved.find((r) => r.id === 'f1').tags_status).toBe('done');
  });

  it('skips an item the user deleted while tagging ran, and still answers with the rest', async () => {
    const deps = createDeps();
    seed(deps);
    deps.tagger = vi.fn(async (item) => {
      if (item.title === 'Rockets') deps.db.state.saved = deps.db.state.saved.filter((r) => r.id !== 'p1');
      return { tags: ['Science'], status: 'done' };
    });
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: {} });
    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => i.id)).toEqual(['p2']);
    expect(res.body.processed).toBe(1);
  });

  it('still fails loudly when the database itself is failing', async () => {
    const deps = createDeps();
    seed(deps);
    deps.db.updateSavedItem = vi.fn(async () => {
      throw new Error('Database error: connection refused');
    });
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: {} });
    expect(res.status).toBe(500);
  });

  it('respects the limit', async () => {
    const deps = createDeps();
    seed(deps);
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: { limit: 1 } });
    expect(res.body).toMatchObject({ processed: 1, remaining: 1 });
  });

  it('503 when Groq is not configured', async () => {
    const deps = createDeps({ tagger: vi.fn(async () => ({ tags: [], status: 'pending', code: 'NO_KEY' })) });
    seed(deps);
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: {} });
    expect(res.status).toBe(503);
  });

  it('stops early on a Groq rate limit and keeps items pending', async () => {
    const tagger = vi
      .fn()
      .mockResolvedValueOnce({ tags: ['Science'], status: 'done' })
      .mockResolvedValueOnce({ tags: [], status: 'pending', code: 'RATE_LIMIT' });
    const deps = createDeps({ tagger });
    seed(deps);
    const res = await call(createRetagHandler(deps), { token: SESSION_A, body: {} });
    expect(res.body).toMatchObject({ ok: true, processed: 1, remaining: 1 });
    expect(res.body.message).toMatch(/rate limited/);
  });
});
