import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------- fakes
// A scripted data API: every mutate() records what it was asked and answers
// with the next scripted result ({ error, status }), default success. A
// network failure throws a TypeError like fetch does; a server answer throws
// an ApiError-like error carrying its status.
const calls = [];
const script = [];
const nextResult = () => script.shift() ?? { error: null, status: 200 };

const auth = { signedIn: true };
vi.mock('../src/lib/session.js', () => ({ hasCachedSession: () => auth.signedIn }));
vi.mock('../src/lib/data.js', () => ({
  mutate: async (op) => {
    calls.push({ kind: op.type, table: op.table, values: op.values, options: { onConflict: op.onConflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) }, match: op.match || {} });
    const { error, status } = nextResult();
    if (!error) return [];
    if (/failed to fetch/i.test(error.message)) throw new TypeError(error.message);
    throw Object.assign(new Error(error.message), { name: 'ApiError', status, code: error.code });
  },
}));

const shareLink = vi.fn();
vi.mock('../src/lib/api.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, shareLink: (...args) => shareLink(...args) };
});

const { createOutbox, MAX_SERVER_ATTEMPTS, MIN_RETRY_SPAN_MS, isRetryableStatus } = await import('../src/lib/outbox.js');
const { ApiError } = await import('../src/lib/api.js');

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

const KEY = 'bt:v2:user:outbox';
const stored = () => JSON.parse(localStorage.getItem(KEY) || '[]');
const networkDown = () => ({ error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 });

beforeEach(() => {
  auth.signedIn = true;
  calls.length = 0;
  script.length = 0;
  shareLink.mockReset();
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('navigator', { onLine: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- tests
describe('outbox', () => {
  it('sends operations to the server in the order they were made', async () => {
    const outbox = createOutbox({ storageKey: KEY });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a', seen: true } });
    outbox.enqueue({ type: 'update', table: 'saved_items', values: { note: 'hi' }, match: { id: 1, user_id: 'u' } });
    outbox.enqueue({ type: 'delete', table: 'channels', match: { id: 'c', user_id: 'u' } });
    await outbox.flush();

    expect(calls.map((c) => `${c.kind}:${c.table}`)).toEqual(['upsert:video_metadata', 'update:saved_items', 'delete:channels']);
    expect(calls[1].match).toEqual({ id: 1, user_id: 'u' });
    expect(calls[2].match).toEqual({ id: 'c', user_id: 'u' });
    expect(outbox.size()).toBe(0);
    expect(stored()).toEqual([]);
  });

  it('persists the queue so a reload picks it up', async () => {
    navigator.onLine = false;
    const first = createOutbox({ storageKey: KEY });
    first.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    expect(stored()).toHaveLength(1);

    navigator.onLine = true;
    const second = createOutbox({ storageKey: KEY });
    expect(second.size()).toBe(1);
    await second.flush();
    expect(calls).toHaveLength(1);
    expect(second.size()).toBe(0);
  });

  it('holds everything while the browser is offline', async () => {
    navigator.onLine = false;
    const outbox = createOutbox({ storageKey: KEY });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    await outbox.flush();
    expect(calls).toHaveLength(0);
    expect(outbox.size()).toBe(1);
  });

  it('keeps an operation that failed on the network and retries it later', async () => {
    script.push(networkDown());
    const outbox = createOutbox({ storageKey: KEY });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'b' } });
    await outbox.flush();
    expect(calls).toHaveLength(1); // stopped at the head, order kept
    expect(outbox.size()).toBe(2);

    await outbox.flush();
    expect(calls.map((c) => c.values.video_id)).toEqual(['a', 'a', 'b']);
    expect(outbox.size()).toBe(0);
  });

  it('drops an operation the server rejects for good, reports it, and carries on', async () => {
    script.push({ error: { message: 'violates check constraint', code: '23514' }, status: 400 });
    const onDropped = vi.fn();
    const onApplied = vi.fn();
    const outbox = createOutbox({ storageKey: KEY, onDropped, onApplied });
    outbox.enqueue({ type: 'upsert', table: 'saved_items', values: { id: 'bad' } });
    outbox.enqueue({ type: 'upsert', table: 'saved_items', values: { id: 'good' } });
    await outbox.flush();

    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(onDropped.mock.calls[0][0].values.id).toBe('bad');
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(outbox.size()).toBe(0);
  });

  it('sends queued shares through the share endpoint and hands back the result', async () => {
    shareLink.mockResolvedValue({ ok: true, item: { id: 'i1' }, message: 'Saved' });
    const onApplied = vi.fn();
    const outbox = createOutbox({ storageKey: KEY, onApplied });
    outbox.enqueue({ type: 'share', input: 'https://example.com', action: 'save_item', note: 'n' });
    await outbox.flush();

    expect(shareLink).toHaveBeenCalledWith({ input: 'https://example.com', action: 'save_item', note: 'n' });
    expect(onApplied.mock.calls[0][1]).toEqual({ ok: true, item: { id: 'i1' }, message: 'Saved' });
  });

  it('drops a share the server refuses (bad link)', async () => {
    shareLink.mockRejectedValue(new ApiError('That is not a link', 400));
    const onDropped = vi.fn();
    const outbox = createOutbox({ storageKey: KEY, onDropped });
    outbox.enqueue({ type: 'share', input: 'nonsense', action: 'save_item' });
    await outbox.flush();
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(outbox.size()).toBe(0);
  });

  it('keeps a change when the server has a hiccup (5xx) and sends it on the next try', async () => {
    script.push({ error: { message: 'upstream timeout', code: 'PGRST003' }, status: 503 });
    const onDropped = vi.fn();
    const outbox = createOutbox({ storageKey: KEY, onDropped });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'b' } });
    await outbox.flush();
    expect(onDropped).not.toHaveBeenCalled();
    expect(outbox.size()).toBe(2);
    expect(stored()[0].attempts).toBe(1);

    await outbox.flush();
    expect(calls.map((c) => c.values.video_id)).toEqual(['a', 'a', 'b']);
    expect(outbox.size()).toBe(0);
  });

  it('keeps a queued share when the share function fails with a 5xx (never lose an entry)', async () => {
    shareLink.mockRejectedValueOnce(new ApiError('Request failed (502)', 502));
    shareLink.mockResolvedValueOnce({ ok: true, item: { id: 'i1' } });
    const onDropped = vi.fn();
    const onApplied = vi.fn();
    const outbox = createOutbox({ storageKey: KEY, onDropped, onApplied });
    outbox.enqueue({ type: 'share', input: 'https://example.com/a', action: 'save_item' });
    await outbox.flush();
    expect(onDropped).not.toHaveBeenCalled();
    expect(outbox.size()).toBe(1);

    await outbox.flush();
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(outbox.size()).toBe(0);
  });

  it('keeps retrying through a short outage, however many flushes happen', async () => {
    for (let i = 0; i < 30; i += 1) script.push({ error: { message: 'busy' }, status: 503 });
    const onDropped = vi.fn();
    let clock = 0;
    const outbox = createOutbox({ storageKey: KEY, onDropped, now: () => clock });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    for (let i = 0; i < 25; i += 1) {
      clock += 60_000; // taps, tab switches and reloads over 25 minutes
      await outbox.flush();
    }
    expect(onDropped).not.toHaveBeenCalled();
    expect(outbox.size()).toBe(1);
  });

  it('gives up on a change only after many failures over a long time, so the queue never sticks', async () => {
    for (let i = 0; i < MAX_SERVER_ATTEMPTS + 1; i += 1) script.push({ error: { message: 'boom' }, status: 500 });
    const onDropped = vi.fn();
    let clock = 0;
    const outbox = createOutbox({ storageKey: KEY, onDropped, now: () => clock });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    for (let i = 0; i < MAX_SERVER_ATTEMPTS; i += 1) await outbox.flush();
    expect(onDropped).not.toHaveBeenCalled(); // many tries, but not for long enough
    clock = MIN_RETRY_SPAN_MS;
    await outbox.flush();
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(outbox.size()).toBe(0);
  });

  it('waits without a live session instead of writing as anon (and does not count it as a failure)', async () => {
    auth.signedIn = false;
    const outbox = createOutbox({ storageKey: KEY });
    outbox.enqueue({ type: 'delete', table: 'saved_items', match: { id: 'x', user_id: 'u' } });
    await outbox.flush();
    expect(calls).toHaveLength(0);
    expect(outbox.size()).toBe(1);
    expect(stored()[0].attempts).toBeUndefined();

    auth.signedIn = true;
    await outbox.flush();
    expect(calls).toHaveLength(1);
    expect(outbox.size()).toBe(0);
  });

  it('keeps a queued share when the session is missing, without counting it as a failure', async () => {
    shareLink.mockRejectedValueOnce(new ApiError('You are signed out. Sign in again.', 401, { code: 'NO_SESSION' }));
    shareLink.mockResolvedValueOnce({ ok: true, item: { id: 'i1' } });
    const outbox = createOutbox({ storageKey: KEY });
    outbox.enqueue({ type: 'share', input: 'https://example.com/a', action: 'save_item' });
    await outbox.flush();
    expect(outbox.size()).toBe(1);
    expect(stored()[0].attempts).toBeUndefined();
    await outbox.flush();
    expect(outbox.size()).toBe(0);
  });

  it('keeps a change while the session is gone (401) without counting it as a failure', async () => {
    script.push({ error: { message: 'You are signed out. Sign in again.', code: 'NO_SESSION' }, status: 401 });
    const onDropped = vi.fn();
    const outbox = createOutbox({ storageKey: KEY, onDropped });
    outbox.enqueue({ type: 'update', table: 'saved_items', values: { note: 'x' }, match: { id: 'i1' } });
    await outbox.flush();
    expect(outbox.size()).toBe(1);
    expect(stored()[0].attempts).toBeUndefined();
    expect(onDropped).not.toHaveBeenCalled();
    await outbox.flush();
    expect(outbox.size()).toBe(0);
  });

  it('stop() halts a flush in progress before the next operation; start() resumes', async () => {
    const outbox = createOutbox({ storageKey: KEY });
    navigator.onLine = false;
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'b' } });
    await outbox.flush();
    navigator.onLine = true;
    const running = outbox.flush();
    outbox.stop(); // the app unmounts (sign out) while the first request is in flight
    await running;
    expect(calls.length).toBeLessThanOrEqual(1);
    expect(outbox.size()).toBeGreaterThanOrEqual(1);
    await outbox.flush(); // stopped: does nothing
    expect(calls.length).toBeLessThanOrEqual(1);

    outbox.start();
    await outbox.flush();
    expect(outbox.size()).toBe(0);
  });

  it('treats session, timeout, rate-limit and 5xx answers as retryable, and nothing else', () => {
    for (const status of [401, 408, 429, 500, 502, 503, 504, 540]) expect(isRetryableStatus(status)).toBe(true);
    for (const status of [undefined, 0, 200, 400, 403, 404, 409, 422]) expect(isRetryableStatus(status)).toBe(false);
  });

  it('sends what was queued when a flush is asked for while the previous one is stopping', async () => {
    navigator.onLine = false;
    const outbox = createOutbox({ storageKey: KEY });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    navigator.onLine = true; // the connection comes back before that drain settles
    await outbox.flush();
    expect(calls).toHaveLength(1);
    expect(outbox.size()).toBe(0);
  });

  describe('retry timer', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('retries a failed send by itself, with a growing delay, while the browser is online', async () => {
      script.push(networkDown(), networkDown());
      const outbox = createOutbox({ storageKey: KEY, retryBaseMs: 1000, retryMaxMs: 10_000 });
      outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
      await outbox.flush();
      expect(calls).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(1000); // 1st retry after 1 s, fails again
      expect(calls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1999); // 2nd retry waits 2 s
      expect(calls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(3);
      expect(outbox.size()).toBe(0);

      await vi.advanceTimersByTimeAsync(60_000); // nothing left, nothing scheduled
      expect(calls).toHaveLength(3);
    });

    it('does not schedule retries while offline (the online event takes over)', async () => {
      navigator.onLine = false;
      const outbox = createOutbox({ storageKey: KEY, retryBaseMs: 1000 });
      outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
      await outbox.flush();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toHaveLength(0);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('stop() cancels a scheduled retry', async () => {
      script.push(networkDown());
      const outbox = createOutbox({ storageKey: KEY, retryBaseMs: 1000 });
      outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
      await outbox.flush();
      expect(vi.getTimerCount()).toBe(1);
      outbox.stop();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toHaveLength(1);
      expect(outbox.size()).toBe(1);
    });
  });

  it('notifies subscribers of the queue size', async () => {
    navigator.onLine = false;
    const outbox = createOutbox({ storageKey: KEY });
    const sizes = [];
    outbox.subscribe((n) => sizes.push(n));
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'b' } });
    await outbox.flush(); // settles while offline
    navigator.onLine = true;
    await outbox.flush();
    expect(sizes).toEqual([1, 2, 1, 0]);
  });

  it('counts every change queued, even after it has been sent', async () => {
    const outbox = createOutbox({ storageKey: KEY });
    expect(outbox.changeCount()).toBe(0);
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    await outbox.flush();
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'b' } });
    await outbox.flush();
    expect(outbox.size()).toBe(0);
    expect(outbox.changeCount()).toBe(2);
  });

  it('does nothing when disabled (demo)', async () => {
    const outbox = createOutbox({ storageKey: KEY, disabled: true });
    outbox.enqueue({ type: 'upsert', table: 'video_metadata', values: { video_id: 'a' } });
    await outbox.flush();
    expect(calls).toHaveLength(0);
    expect(outbox.size()).toBe(0);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
