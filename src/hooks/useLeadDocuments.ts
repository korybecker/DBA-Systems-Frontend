/**
 * frontend/src/hooks/useLeadDocuments.ts
 *
 * Hook for the per-lead document history section on the Lead Detail page.
 */

import { useCallback, useState } from 'preact/hooks';
import { apiGetLeadDocuments, type DocumentRecord, type DocumentEvent } from '../api/client';
import { useApiData } from './useApiData';

export function useLeadDocuments(leadId: string) {
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  const fetcher = useCallback(() => apiGetLeadDocuments(leadId), [leadId]);

  const { data, error, isLoading, refetch } = useApiData(fetcher, [leadId]);

  const items: DocumentRecord[] = data?.items ?? [];
  const timelines: Record<string, DocumentEvent[]> = data?.timelines ?? {};

  return {
    items,
    timelines,
    error,
    isLoading,
    refetch,
    expandedDocId,
    setExpandedDocId,
  };
}
