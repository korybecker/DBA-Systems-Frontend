/**
 * frontend/src/hooks/useCachedQuery.test.tsx
 *
 * Deterministic tests for active-query expiration, focus revalidation,
 * global cache clearing with mounted subscribers, and authorization failures
 * clearing stale scope data.
 */

import { act, renderHook, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAnalyticsQueryCache,
  revalidateQuery,
} from '../lib/analyticsQueryCache';
import { useCachedQuery } from './useCachedQuery';

interface Value {
  v: number;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

describe('useCachedQuery hardening', () => {
  beforeEach(() => clearAnalyticsQueryCache());
  afterEach(() => {
    vi.useRealTimers();
    clearAnalyticsQueryCache();
  });

  it('expires and revalidates an already mounted query on TTL while keeping stale data visible', async () => {
    vi.useFakeTimers();
    const pending: Array<ReturnType<typeof deferred<Value>>> = [];
    const fetcher = vi.fn((_signal: AbortSignal) => {
      const d = deferred<Value>();
      pending.push(d);
      return d.promise;
    });
    const { result } = renderHook(() =>
      useCachedQuery<Value>('perf|scope|ttl', fetcher, { ttlMs: 1000 }),
    );
    await act(async () => { await flushMicrotasks(); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => { pending[0].resolve({ v: 1 }); await flushMicrotasks(); });
    expect(result.current.data).toEqual({ v: 1 });

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); await flushMicrotasks(); });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.current.isFetching).toBe(true);
    expect(result.current.data).toEqual({ v: 1 });
    await act(async () => { pending[1].resolve({ v: 2 }); await flushMicrotasks(); });
    expect(result.current.data).toEqual({ v: 2 });
  });

  it('revalidates the active mounted query on focus without polling inactive keys', async () => {
    const fetcher = vi.fn((_signal: AbortSignal): Promise<Value> => Promise.resolve({ v: 1 }));
    fetcher.mockResolvedValueOnce({ v: 1 }).mockResolvedValueOnce({ v: 2 });
    const { result } = renderHook(() =>
      useCachedQuery<Value>('perf|scope|focus', fetcher, { ttlMs: 60_000 }),
    );
    await waitFor(() => expect(result.current.data).toEqual({ v: 1 }));
    expect(fetcher).toHaveBeenCalledTimes(1);

    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.data).toEqual({ v: 2 }));
  });

  it('keeps mounted subscribers connected and revalidates after clearAnalyticsQueryCache', async () => {
    const pending: Array<ReturnType<typeof deferred<Value>>> = [];
    const fetcher = vi.fn((_signal: AbortSignal) => {
      const d = deferred<Value>();
      pending.push(d);
      return d.promise;
    });
    const { result } = renderHook(() =>
      useCachedQuery<Value>('perf|scope|clear', fetcher, { ttlMs: 60_000 }),
    );
    await act(async () => { await flushMicrotasks(); });
    await act(async () => { pending[0].resolve({ v: 1 }); await flushMicrotasks(); });
    expect(result.current.data).toEqual({ v: 1 });

    act(() => clearAnalyticsQueryCache());
    expect(result.current.data).toBeNull();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await act(async () => { pending[1].resolve({ v: 2 }); await flushMicrotasks(); });
    await waitFor(() => expect(result.current.data).toEqual({ v: 2 }));
  });

  it('clears stale cached data for the authorization scope on 403/401', async () => {
    let failA = false;
    const fetcherA = vi.fn((_signal: AbortSignal): Promise<Value> => {
      if (failA) return Promise.reject(Object.assign(new Error('Forbidden'), { status: 403 }));
      return Promise.resolve({ v: 1 });
    });
    const fetcherB = vi.fn().mockResolvedValue({ v: 2 });
    const a = renderHook(() => useCachedQuery<Value>('perf|scope-a|one', fetcherA, { ttlMs: 60_000 }));
    const b = renderHook(() => useCachedQuery<Value>('perf|scope-a|two', fetcherB, { ttlMs: 60_000 }));
    await waitFor(() => expect(a.result.current.data).toEqual({ v: 1 }));
    await waitFor(() => expect(b.result.current.data).toEqual({ v: 2 }));

    failA = true;
    act(() => revalidateQuery('perf|scope-a|one'));
    await waitFor(() => expect(a.result.current.data).toBeNull());
    // Other cached entries in the same authorization scope are also cleared.
    await waitFor(() => expect(b.result.current.data).toBeNull());
    expect(a.result.current.error).toContain('Forbidden');
  });
});
