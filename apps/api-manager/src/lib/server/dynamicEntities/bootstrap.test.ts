import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock('@obp/shared/utils', () => ({
  createLogger: () => ({ warn, info: vi.fn(), debug: vi.fn(), error: vi.fn() })
}));

import { bootstrapDynamicEntities } from './bootstrap';

describe('bootstrapDynamicEntities', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    warn.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries a failed entity until it succeeds, warning only once', async () => {
    const results = [false, false, true];
    const failing = vi.fn(async () => results.shift() ?? true);
    const working = vi.fn(async () => true);

    await bootstrapDynamicEntities(
      [
        { name: 'a', run: failing, warning: 'a missing' },
        { name: 'b', run: working, warning: 'b missing' }
      ],
      1000,
      4000
    );
    expect(failing).toHaveBeenCalledTimes(1);
    expect(working).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('a missing');

    await vi.advanceTimersByTimeAsync(1000);
    expect(failing).toHaveBeenCalledTimes(2);
    expect(working).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2000);
    expect(failing).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(failing).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('treats a task that throws as failed and tries it again', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(true);

    await bootstrapDynamicEntities([{ name: 'x', run, warning: 'x missing' }], 1000, 4000);
    expect(warn).toHaveBeenCalledWith('x missing');

    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('schedules nothing when every entity exists at startup', async () => {
    await bootstrapDynamicEntities([{ name: 'y', run: async () => true, warning: 'y missing' }]);
    expect(warn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
