/**
 * frontend/src/lib/analyticsQueryCache.test.ts
 *
 * Shared in-flight query deduplication and safe cancellation when multiple
 * consumers subscribe to the same scoped cache entry.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  analyticsCacheSize,
  clearAnalyticsQueryCache,
  markQueryStale,
  peekQueryData,
  subscribeQuery,
} from './analyticsQueryCache';

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('analyticsQueryCache', () => {
  beforeEach(() => clearAnalyticsQueryCache());

  it('dedupes shared in-flight requests and only aborts when the last subscriber leaves', async () => {
    let resolveRequest!: (value: { count: number }) => void;
    const fetcher = vi.fn((_signal: AbortSignal) => new Promise<{ count: number }>((resolve) => {
      resolveRequest = resolve;
    }));
    const listenerA = vi.fn();
    const listenerB = vi.fn();
    const unsubscribeA = subscribeQuery('scope|shared', fetcher, listenerA);
    const unsubscribeB = subscribeQuery('scope|shared', fetcher, listenerB);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const signal = fetcher.mock.calls[0][0];

    unsubscribeA();
    expect(signal.aborted).toBe(false);
    resolveRequest({ count: 1 });
    await flush();
    expect(peekQueryData<{ count: number }>('scope|shared')?.data).toEqual({ count: 1 });
    unsubscribeB();
    // Data remains cached under the same scope for a later consumer.
    expect(peekQueryData<{ count: number }>('scope|shared')?.data).toEqual({ count: 1 });
    const listenerC = vi.fn();
    const unsubscribeC = subscribeQuery('scope|shared', fetcher, listenerC);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    unsubscribeC();
  });

  it('aborts an in-flight request when its final subscriber unsubscribes', async () => {
    const fetcher = vi.fn((_signal: AbortSignal) => new Promise<{ count: number }>(() => {}));
    const unsubscribe = subscribeQuery('scope|solo', fetcher, vi.fn());
    await flush();
    const signal = fetcher.mock.calls[0][0];
    expect(signal.aborted).toBe(false);
    unsubscribe();
    expect(signal.aborted).toBe(true);
    expect(analyticsCacheSize()).toBe(0);
  });

  it('marks a single entry stale without discarding its cached data', async () => {
    const fetcher = vi.fn().mockResolvedValue({ count: 2 });
    const unsubscribe = subscribeQuery('scope|refresh', fetcher, vi.fn());
    await flush();
    unsubscribe();
    markQueryStale('scope|refresh');
    const second = vi.fn().mockResolvedValue({ count: 3 });
    const unsub2 = subscribeQuery('scope|refresh', second, vi.fn());
    await flush();
    expect(second).toHaveBeenCalledTimes(1);
    expect(peekQueryData<{ count: number }>('scope|refresh')?.data).toEqual({ count: 3 });
    unsub2();
  });
});
