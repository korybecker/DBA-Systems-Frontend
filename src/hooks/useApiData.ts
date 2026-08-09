/**
 * frontend/src/hooks/useApiData.ts
 *
 * Standardized data-fetching hook. Replaces the dozens of ad-hoc
 * useEffect + useState(loading/error/data) blocks across the app.
 *
 * - Runs the fetcher whenever `deps` change (with stale-response cancellation).
 * - `isLoading` is true only until the first response settles; manual
 *   `refetch()` calls do not re-trigger the loading spinner.
 * - Errors are normalized to human-readable strings.
 */

import { useState, useEffect, useCallback, useRef } from 'preact/hooks';

export interface UseApiDataResult<T> {
  data: T | null;
  error: string | null;
  isLoading: boolean;
  refetch: () => Promise<T | null>;
  setData: (value: T | null | ((prev: T | null) => T | null)) => void;
}

export function useApiData<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[] = [],
): UseApiDataResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Always invoke the latest fetcher — deps alone control re-execution.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const execute = useCallback(async (): Promise<T | null> => {
    try {
      const result = await fetcherRef.current();
      setData(result);
      setError(null);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetcherRef
      .current()
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'An error occurred');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, isLoading, refetch: execute, setData };
}
