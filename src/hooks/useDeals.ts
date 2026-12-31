/**
 * frontend/src/hooks/useDeals.ts
 *
 * Phase 4D/5E deals data hook: paginated deal list with cancellation,
 * request-sequence and live-scope guards, plus the shared deal-detail hook.
 * All requests go through api/client.ts.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiListDeals, type DealsListResponse } from '../api/client';
import { useDealDetail, type DealBuyerOption } from './useDealDetail';
import { useUrlFilters } from './useUrlFilters';
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

export type { DealBuyerOption };

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

export function useDeals() {
  const [list, setList] = useState<DealsListResponse | null>(null);
  const [page, setPage] = useState(1);
  const [urlFilters, setUrlFilters] = useUrlFilters({
    stage: '',
    scope: '',
    responsibility: '',
  });
  const stageFilter = urlFilters.stage;
  const scopeFilter = urlFilters.scope;
  const responsibilityFilter = urlFilters.responsibility;
  const setStageFilter = useCallback(
    (value: string) => setUrlFilters({ stage: value }),
    [setUrlFilters],
  );
  const setScopeFilter = useCallback(
    (value: string) => setUrlFilters({ scope: value }),
    [setUrlFilters],
  );
  const setResponsibilityFilter = useCallback(
    (value: string) => setUrlFilters({ responsibility: value }),
    [setUrlFilters],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const detailHook = useDealDetail({
    onChanged: () => loadListRef.current(),
  });
  const scopeKey = detailHook.scopeKey;
  const { tick: workspaceRevalidationTick } = useWorkspaceRevalidationTick();
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;

  const filterSignature = JSON.stringify([
    scopeKey,
    stageFilter,
    scopeFilter,
    responsibilityFilter,
  ]);
  const filterSignatureRef = useRef(filterSignature);
  filterSignatureRef.current = filterSignature;

  const listSeqRef = useRef(0);
  const listAbortRef = useRef<AbortController | null>(null);
  const loadListRef = useRef<() => Promise<void>>(async () => {});

  const loadList = useCallback(async (nextPage = page) => {
    const seq = ++listSeqRef.current;
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    const requestScope = scopeRef.current;
    const requestSignature = filterSignatureRef.current;
    setIsLoading(true);
    setListError(null);
    try {
      const res = await apiListDeals({
        page: nextPage,
        per_page: 25,
        stage: stageFilter || undefined,
        scope: scopeFilter || undefined,
        responsibility: responsibilityFilter || undefined,
      }, { signal: controller.signal });
      if (
        seq !== listSeqRef.current ||
        requestScope !== scopeRef.current ||
        requestSignature !== filterSignatureRef.current ||
        controller.signal.aborted
      ) return;
      setList(res);
    } catch (err) {
      if (isAbortError(err)) return;
      if (
        seq !== listSeqRef.current ||
        requestScope !== scopeRef.current ||
        requestSignature !== filterSignatureRef.current
      ) return;
      setListError(err instanceof Error ? err.message : 'Could not load deals.');
    } finally {
      if (
        seq === listSeqRef.current &&
        requestScope === scopeRef.current &&
        requestSignature === filterSignatureRef.current &&
        !controller.signal.aborted
      ) {
        setIsLoading(false);
      }
    }
  }, [page, stageFilter, scopeFilter, responsibilityFilter]);

  loadListRef.current = () => loadList(page);

  const previousScopeRef = useRef<string | null>(scopeKey);
  const previousFilterKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const filterKey = JSON.stringify([stageFilter, scopeFilter, responsibilityFilter]);
    const scopeChanged = previousScopeRef.current !== scopeKey;
    const filterKeyChanged = previousFilterKeyRef.current !== filterKey;
    previousScopeRef.current = scopeKey;
    previousFilterKeyRef.current = filterKey;
    if (scopeChanged) {
      setList(null);
      setListError(null);
    }
    // Reset to page 1 before fetching so a filter/scope change never issues a
    // stale request for the previous page/filter combination.
    if (filterKeyChanged && page !== 1) {
      setPage(1);
      return;
    }
    void loadList(page);
  }, [scopeKey, page, stageFilter, scopeFilter, responsibilityFilter, loadList, workspaceRevalidationTick]);

  useEffect(() => () => {
    listSeqRef.current += 1;
    listAbortRef.current?.abort();
  }, []);

  const loadDetail = useCallback(async (leadId: string) => {
    setListError(null);
    await detailHook.loadDetail(leadId);
  }, [detailHook.loadDetail]);

  const clearDetail = useCallback(() => {
    setListError(null);
    detailHook.clearDetail();
  }, [detailHook.clearDetail]);

  return {
    list,
    page,
    setPage,
    stageFilter,
    setStageFilter,
    scopeFilter,
    setScopeFilter,
    responsibilityFilter,
    setResponsibilityFilter,
    scopeKey,
    selectedLeadId: detailHook.selectedLeadId,
    detail: detailHook.detail,
    buyers: detailHook.buyers,
    operators: detailHook.operators,
    isLoading,
    detailLoading: detailHook.detailLoading,
    detailStatus: detailHook.detailStatus,
    saving: detailHook.saving,
    error: detailHook.error || listError,
    success: detailHook.success,
    loadList,
    loadDetail,
    clearDetail,
    saveDeal: detailHook.saveDeal,
    addEngagement: detailHook.addEngagement,
    updateEngagement: detailHook.updateEngagement,
    recordEmailReply: detailHook.recordEmailReply,
    createReceipt: detailHook.createReceipt,
    updateReceipt: detailHook.updateReceipt,
    voidReceipt: detailHook.voidReceipt,
  };
}
