import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncedWriter } from '../src/lib/debouncedWriter.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('debounced cache writer', () => {
  it('writes only the latest value per key once things go quiet', () => {
    const write = vi.fn();
    const writer = createDebouncedWriter({ write, delay: 400 });
    writer.schedule('a', 1);
    writer.schedule('a', 2);
    writer.schedule('b', 'x');
    vi.advanceTimersByTime(399);
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(write.mock.calls).toEqual([
      ['a', 2],
      ['b', 'x'],
    ]);
    expect(writer.pendingCount()).toBe(0);
  });

  it('flush() writes pending values right away (page hidden or closed) and only once', () => {
    const write = vi.fn();
    const writer = createDebouncedWriter({ write, delay: 400 });
    writer.schedule('videoStates', { v1: { seen: true } });
    writer.flush();
    expect(write).toHaveBeenCalledWith('videoStates', { v1: { seen: true } });
    vi.advanceTimersByTime(1000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('flush() with nothing pending writes nothing', () => {
    const write = vi.fn();
    createDebouncedWriter({ write }).flush();
    expect(write).not.toHaveBeenCalled();
  });
});
