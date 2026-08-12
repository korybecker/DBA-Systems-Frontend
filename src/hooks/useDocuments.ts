/**
 * frontend/src/hooks/useDocuments.ts
 *
 * Hook for the global Documents page (/documents): paginated list with
 * kind/status/template/operator/date/search filters and standard
 * pagination + window-focus resync.
 */

import { useCallback, useState } from 'preact/hooks';
import { apiGetDocumentPdfUrl, apiGetDocuments, type DocumentRecord } from '../api/client';
import { useApiData } from './useApiData';
import { useWindowFocusSync } from './useWindowFocusSync';

export type DocumentsFilter = {
  kind: string;
  status: string;
  template_key: string;
  created_by: string;
  date_from: string;
  date_to: string;
  search: string;
};

const EMPTY_FILTER: DocumentsFilter = {
  kind: '',
  status: '',
  template_key: '',
  created_by: '',
  date_from: '',
  date_to: '',
  search: '',
};

export function useDocuments() {
  const [filter, setFilter] = useState<DocumentsFilter>(EMPTY_FILTER);
  const [page, setPage] = useState(1);
  const perPage = 50;

  const fetcher = useCallback(() => {
    return apiGetDocuments({
      kind: filter.kind || undefined,
      status: filter.status || undefined,
      template_key: filter.template_key || undefined,
      created_by: filter.created_by || undefined,
      date_from: filter.date_from || undefined,
      date_to: filter.date_to || undefined,
      search: filter.search || undefined,
      page,
      per_page: perPage,
    });
  }, [filter, page]);

  const { data, error, isLoading, refetch } = useApiData(fetcher, [
    filter.kind,
    filter.status,
    filter.template_key,
    filter.created_by,
    filter.date_from,
    filter.date_to,
    filter.search,
    page,
  ]);

  useWindowFocusSync(refetch);

  const items: DocumentRecord[] = data?.items ?? [];
  const total: number = data?.total ?? 0;
  const pages: number = data?.pages ?? 1;
  const currentPage: number = data?.page ?? page;

  const setFilterField = useCallback((key: keyof DocumentsFilter, value: string) => {
    setFilter((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }, []);

  const clearFilters = useCallback(() => {
    setFilter(EMPTY_FILTER);
    setPage(1);
  }, []);

  const hasActiveFilters = Object.values(filter).some((v) => v !== '');

  // ── Gatekeeper contract viewing ──────────────────────────────────────────
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  /**
   * Fetch the signed PDF through the API and open it in a new tab. The tab is
   * opened synchronously (user gesture) so popup blockers cannot cancel the
   * navigation; the blob URL is assigned once the authenticated fetch settles.
   */
  const viewContract = useCallback(async (docId: string) => {
    const win = window.open('', '_blank');
    setDownloadingDocId(docId);
    setDownloadError(null);
    try {
      const url = await apiGetDocumentPdfUrl(docId);
      if (!url) {
        win?.close();
        setDownloadError('Signed contract is not available yet.');
        return;
      }
      if (win) {
        win.location.href = url;
      } else {
        window.location.href = url;
      }
      // The PDF viewer keeps the blob alive once loaded; revoke our URL
      // reference after a generous window to avoid a per-view leak.
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (err) {
      win?.close();
      setDownloadError(err instanceof Error ? err.message : 'Failed to load the contract.');
    } finally {
      setDownloadingDocId(null);
    }
  }, []);

  return {
    items,
    total,
    pages,
    currentPage,
    filter,
    setFilter,
    setFilterField,
    clearFilters,
    hasActiveFilters,
    page,
    setPage,
    perPage,
    error,
    isLoading,
    refetch,
    viewContract,
    downloadingDocId,
    downloadError,
  };
}
