// Offline-first write queue.
//
// Every change the app makes (mark watched, save, notes, remove...) is applied to
// local state right away and pushed here. The queue is persisted in localStorage
// and flushed to Supabase in order. If the network is down, the queue waits and
// retries when the browser comes back online. Errors that are not network errors
// (e.g. a constraint violation) drop the operation so the queue never gets stuck.

import { supabase } from './supabase';
import { readJSON, writeJSON } from './storage';
import { isNetworkError, shareLink } from './api';

function isSupabaseNetworkError(error) {
  if (!error) return false;
  return isNetworkError(error) || /failed to fetch|networkerror|load failed|fetch failed/i.test(error.message || '');
}

function applyMatch(query, match = {}) {
  let q = query;
  for (const [column, value] of Object.entries(match)) q = q.eq(column, value);
  return q;
}

async function execute(op) {
  switch (op.type) {
    case 'upsert': {
      const { error } = await supabase.from(op.table).upsert(op.values, {
        onConflict: op.onConflict,
        ignoreDuplicates: Boolean(op.ignoreDuplicates),
      });
      return { error };
    }
    case 'update': {
      const { error } = await applyMatch(supabase.from(op.table).update(op.values), op.match);
      return { error };
    }
    case 'delete': {
      const { error } = await applyMatch(supabase.from(op.table).delete(), op.match);
      return { error };
    }
    case 'share': {
      try {
        const result = await shareLink({ input: op.input, action: op.action, note: op.note });
        return { result };
      } catch (error) {
        return { error };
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
      const { error, result } = await execute(op);
      if (error && isSupabaseNetworkError(error)) return; // keep it, retry later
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
