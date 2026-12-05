// Offline-first write queue.
//
// Every change the app makes (mark watched, save, notes, remove...) is applied to
// local state right away and pushed here. The queue is persisted in localStorage
// and flushed to Supabase in order. If the network is down, the queue waits and
// retries when the browser comes back online. Server trouble (5xx, rate limits,
// timeouts, an expired session) keeps the operation and retries it a few times.
// Errors the server will never accept (e.g. a constraint violation) drop the
// operation so the queue never gets stuck.

import { supabase } from './supabase';
import { readJSON, writeJSON } from './storage';
import { isNetworkError, shareLink } from './api';

function isSupabaseNetworkError(error) {
  if (!error) return false;
  return isNetworkError(error) || /failed to fetch|networkerror|load failed|fetch failed/i.test(error.message || '');
}

/**
 * After server trouble an operation is kept and retried. It's only dropped once
 * it has failed MAX_SERVER_ATTEMPTS times AND kept failing for MIN_RETRY_SPAN_MS,
 * so a short outage (with many flushes from taps, tab switches and reloads)
 * never costs an entry, but one change the server keeps refusing can't hold
 * the queue forever.
 */
export const MAX_SERVER_ATTEMPTS = 8;
export const MIN_RETRY_SPAN_MS = 6 * 60 * 60_000;

const hasLiveSession = async () => {
  const { data } = await supabase.auth.getSession();
  return Boolean(data?.session);
};

/** Server answers worth retrying: an expired session, timeouts, rate limits and 5xx. */
export function isRetryableStatus(status) {
  return status === 401 || status === 408 || status === 429 || (status >= 500 && status < 600);
}

function applyMatch(query, match = {}) {
  let q = query;
  for (const [column, value] of Object.entries(match)) q = q.eq(column, value);
  return q;
}

async function execute(op) {
  switch (op.type) {
    case 'upsert':
      return supabase.from(op.table).upsert(op.values, {
        onConflict: op.onConflict,
        ignoreDuplicates: Boolean(op.ignoreDuplicates),
      });
    case 'update':
      return applyMatch(supabase.from(op.table).update(op.values), op.match);
    case 'delete':
      return applyMatch(supabase.from(op.table).delete(), op.match);
    case 'share': {
      try {
        const result = await shareLink({ input: op.input, action: op.action, note: op.note });
        return { result };
      } catch (error) {
        return { error, status: error.status };
      }
    }
    default:
      return { error: new Error(`Unknown outbox op: ${op.type}`) };
  }
}

export function createOutbox({
  storageKey,
  onApplied,
  onDropped,
  disabled = false,
  retryBaseMs = 15_000,
  retryMaxMs = 5 * 60_000,
  minRetrySpanMs = MIN_RETRY_SPAN_MS,
  hasSession = hasLiveSession,
  now = Date.now,
}) {
  let queue = disabled ? [] : readJSON(storageKey, []);
  let flushing = null;
  let flushAgain = false;
  let failures = 0;
  let retryTimer = null;
  let changes = 0; // every enqueue bumps this, so readers can tell if anything changed meanwhile
  let stopped = false; // set when the app unmounts (sign out, user switch)
  const listeners = new Set();

  const persist = () => {
    writeJSON(storageKey, queue);
    listeners.forEach((fn) => fn(queue.length));
  };

  const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

  /** Sends the queue in order. Returns 'done', 'offline', 'stopped' or 'failed' (head kept for a retry). */
  async function drain() {
    while (queue.length) {
      if (stopped) return 'stopped';
      if (isOffline()) return 'offline';
      // Without a live session, requests would go out with the anon key: updates
      // and deletes would match 0 rows and look "done". Wait instead.
      if (!(await hasSession())) return 'failed';
      if (stopped) return 'stopped';
      const op = queue[0];
      const { error, result, status } = await execute(op);
      if (error && isSupabaseNetworkError(error)) return 'failed'; // keep it, retry later
      if (error?.code === 'NO_SESSION') return 'failed'; // signed out mid-way: not the server's fault
      if (error && isRetryableStatus(status)) {
        const attempts = (op.attempts || 0) + 1;
        const firstFailedAt = op.firstFailedAt ?? now();
        if (attempts < MAX_SERVER_ATTEMPTS || now() - firstFailedAt < minRetrySpanMs) {
          queue = [{ ...op, attempts, firstFailedAt }, ...queue.slice(1)];
          persist();
          return 'failed'; // keep it (and everything after it, in order), retry later
        }
      }
      queue = queue.slice(1);
      persist();
      if (error) {
        console.error('[outbox] dropped operation', op, error);
        onDropped?.(op, error);
      } else {
        onApplied?.(op, result);
      }
    }
    return 'done';
  }

  function cancelRetry() {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  // While the browser thinks it's online, nothing else would wake the queue up
  // after a failed send (no 'online' event fires), so retry with a backoff.
  function scheduleRetry() {
    cancelRetry();
    failures += 1;
    const delay = Math.min(retryBaseMs * 2 ** (failures - 1), retryMaxMs);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      flush();
    }, delay);
  }

  async function run() {
    let outcome;
    do {
      flushAgain = false;
      outcome = await drain();
      // A flush asked for while this one was stopping (e.g. the connection just
      // came back) must not be swallowed.
    } while (flushAgain && outcome === 'offline' && !isOffline());
    if (outcome === 'done') {
      failures = 0;
      cancelRetry();
    } else if (outcome === 'failed' && !isOffline() && !stopped) {
      scheduleRetry();
    } else {
      cancelRetry(); // offline: the 'online' event triggers the next flush
    }
  }

  function flush() {
    if (disabled || stopped) return Promise.resolve();
    if (flushing) {
      flushAgain = true;
      return flushing;
    }
    flushing = run().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  function enqueue(op) {
    if (disabled) return;
    changes += 1;
    queue = [...queue, { id: crypto.randomUUID(), at: Date.now(), ...op }];
    persist();
    flush();
  }

  return {
    enqueue,
    flush,
    /** Stop sending (also mid-flush) and cancel a scheduled retry. Call when the app unmounts. */
    stop() {
      stopped = true;
      cancelRetry();
    },
    /** Undo stop() (React StrictMode mounts, unmounts and mounts again). */
    start() {
      stopped = false;
    },
    size: () => queue.length,
    /** Number of changes queued since the app started (only goes up). */
    changeCount: () => changes,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
