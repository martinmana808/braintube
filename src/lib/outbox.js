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

/** How many times an operation is retried after server trouble before it's dropped. */
export const MAX_SERVER_ATTEMPTS = 8;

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

export function createOutbox({ storageKey, onApplied, onDropped, disabled = false }) {
  let queue = disabled ? [] : readJSON(storageKey, []);
  let flushing = null;
  const listeners = new Set();

  const persist = () => {
    writeJSON(storageKey, queue);
    listeners.forEach((fn) => fn(queue.length));
  };

  async function drain() {
    while (queue.length) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const op = queue[0];
      const { error, result, status } = await execute(op);
      if (error && isSupabaseNetworkError(error)) return; // keep it, retry later
      if (error && isRetryableStatus(status) && (op.attempts || 0) + 1 < MAX_SERVER_ATTEMPTS) {
        queue = [{ ...op, attempts: (op.attempts || 0) + 1 }, ...queue.slice(1)];
        persist();
        return; // keep it (and everything after it, in order), retry later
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
  }

  function flush() {
    if (disabled) return Promise.resolve();
    if (!flushing) {
      flushing = drain().finally(() => {
        flushing = null;
      });
    }
    return flushing;
  }

  function enqueue(op) {
    if (disabled) return;
    queue = [...queue, { id: crypto.randomUUID(), at: Date.now(), ...op }];
    persist();
    flush();
  }

  return {
    enqueue,
    flush,
    size: () => queue.length,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
