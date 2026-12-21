/**
 * frontend/src/hooks/useTrashSection.ts
 *
 * Generic state management for a Trash page section (leads, prospects,
 * buyers, agents, events). Replaces near-identical copy-pasted implementations
 * in pages/Trash.tsx with a single parameterized hook:
 * paginated fetching, checkbox selection, and bulk restore/delete/empty.
 */

import { useState, useEffect, useCallback, useRef } from 'preact/hooks';

export interface TrashPage<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

export interface TrashSectionConfig<T extends { id: string }> {
  /** Fetch one page of trashed items. */
  fetchPage: (page: number, perPage: number) => Promise<TrashPage<T>>;
  /** Restore the selected ids. */
  bulkRestore: (ids: string[]) => Promise<unknown>;
  /** Permanently delete the selected ids. */
  bulkPermanentDelete: (ids: string[]) => Promise<unknown>;
  /** Permanently delete everything in this trash section. */
  emptyTrash: () => Promise<unknown>;
  /** Confirmation prompts (wording differs per entity type). */
  confirms: {
    deleteSelected: string;
    empty: string;
  };
  /** Rows per page (defaults to 50, matching the previous behavior). */
  perPage?: number;
}

export interface UseTrashSectionResult<T extends { id: string }> {
  items: T[];
  total: number;
  page: number;
  pages: number;
  selectedIds: Set<string>;
  loading: boolean;
  /** Last page-load failure, surfaced for the section's error state (S-15). */
  error: string | null;
  fetchPage: (page: number) => Promise<void>;
  toggleSelectAll: (checked: boolean) => void;
  toggleSelect: (id: string, checked: boolean) => void;
  handleBulkRestore: () => Promise<void>;
  handleBulkDelete: () => Promise<void>;
  handleEmptyTrash: () => Promise<void>;
}

export function useTrashSection<T extends { id: string }>(
  config: TrashSectionConfig<T>,
  deps: readonly unknown[] = [],
): UseTrashSectionResult<T> {
  // Always call the latest config — `deps` alone control refetching.
  const configRef = useRef(config);
  configRef.current = config;

  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(async (p: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await configRef.current.fetchPage(p, configRef.current.perPage ?? 50);
      setItems(data.items);
      setTotal(data.total);
      setPages(data.pages);
      setPage(data.page);
      setSelectedIds(new Set());
    } catch (err) {
      // Route the failure through the hook's error state instead of the
      // console (S-15) so the Trash section can render an Alert.
      setError(err instanceof Error ? err.message : 'Failed to load trashed items');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage, ...deps]);

  const toggleSelectAll = useCallback(
    (checked: boolean) => {
      setSelectedIds(checked ? new Set(items.map((i) => i.id)) : new Set());
    },
    [items],
  );

  const toggleSelect = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const handleBulkRestore = useCallback(async () => {
    await configRef.current.bulkRestore(Array.from(selectedIds));
    await fetchPage(page);
  }, [selectedIds, fetchPage, page]);

  const handleBulkDelete = useCallback(async () => {
    if (!confirm(configRef.current.confirms.deleteSelected)) return;
    await configRef.current.bulkPermanentDelete(Array.from(selectedIds));
    await fetchPage(page);
  }, [selectedIds, fetchPage, page]);

  const handleEmptyTrash = useCallback(async () => {
    if (!confirm(configRef.current.confirms.empty)) return;
    await configRef.current.emptyTrash();
    await fetchPage(1);
  }, [fetchPage]);

  return {
    items,
    total,
    page,
    pages,
    selectedIds,
    loading,
    error,
    fetchPage,
    toggleSelectAll,
    toggleSelect,
    handleBulkRestore,
    handleBulkDelete,
    handleEmptyTrash,
  };
}
