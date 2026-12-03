import { describe, expect, it, vi } from 'vitest';
import { importWithReload } from '../src/lib/importWithReload.js';

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
}

describe('importWithReload', () => {
  it('passes a successful import straight through', async () => {
    const reload = vi.fn();
    const mod = await importWithReload(() => Promise.resolve({ Viewer: 'v' }), { storage: memoryStorage(), reload });
    expect(mod).toEqual({ Viewer: 'v' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads the page once when a lazy file is gone after a deploy', async () => {
    const reload = vi.fn();
    const storage = memoryStorage();
    const pending = importWithReload(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')), {
      storage,
      reload,
      now: () => 1_000_000,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem('bt:chunk-reload-at')).toBe('1000000');
    expect(await Promise.race([pending.then(() => 'settled'), Promise.resolve('waiting')])).toBe('waiting');
  });

  it('does not loop: a second failure right after a reload shows the error', async () => {
    const reload = vi.fn();
    const storage = memoryStorage();
    storage.setItem('bt:chunk-reload-at', '1000000');
    const error = new TypeError('Failed to fetch dynamically imported module');
    await expect(importWithReload(() => Promise.reject(error), { storage, reload, now: () => 1_005_000 })).rejects.toBe(error);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads again if the last automatic reload was a while ago', async () => {
    const reload = vi.fn();
    const storage = memoryStorage();
    storage.setItem('bt:chunk-reload-at', '1000000');
    importWithReload(() => Promise.reject(new Error('gone')), { storage, reload, now: () => 1_060_000 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
