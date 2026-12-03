import { writeJSON } from './storage';

/**
 * Debounced localStorage writes that can also be flushed right away. The app
 * flushes on `pagehide` / tab hidden, so a change made just before closing the
 * tab is still in the local cache next time (for example when opening offline).
 */
export function createDebouncedWriter({ write = writeJSON, delay = 400 } = {}) {
  const pending = new Map(); // key -> latest value
  let timer = null;

  function flush() {
    clearTimeout(timer);
    timer = null;
    for (const [key, value] of pending) write(key, value);
    pending.clear();
  }

  function schedule(key, value) {
    pending.set(key, value);
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  return { schedule, flush, pendingCount: () => pending.size };
}
