/**
 * frontend/src/hooks/useRecentDocuments.ts
 *
 * Hook for the dashboard's Recent Documents widget (Phase 1).
 */

import { useCallback } from 'preact/hooks';
import { apiGetRecentDocuments } from '../api/client';
import { useApiData } from './useApiData';

export function useRecentDocuments(limit = 5) {
  const fetcher = useCallback(() => apiGetRecentDocuments(limit), [limit]);

  const { data, error, isLoading, refetch } = useApiData(fetcher, [limit]);

  return {
    items: data?.items ?? [],
    total: data?.total ?? 0,
    error,
    isLoading,
    refetch,
  };
}
