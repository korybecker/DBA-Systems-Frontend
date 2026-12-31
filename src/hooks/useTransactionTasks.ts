/**
 * frontend/src/hooks/useTransactionTasks.ts
 *
 * Personal transaction task list loader for universal My Work. Always requests
 * scope=mine (personal commitments, distinct from team/company oversight) and
 * uses scope/generation guards with AbortController cancellation.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiGetDealWorkflowTasks,
  type DealWorkflowTask,
  type DealWorkflowTaskListResponse,
} from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { performanceScopeKey } from '../lib/performanceQueries';

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

export interface TransactionTasksParams {
  status: string;
  department: string;
  page: number;
  refreshSignal?: number;
}

export function useTransactionTasks(params: TransactionTasksParams) {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const scopeKey = profile
    ? `${token}:${performanceScopeKey(profile as never, { trainingContext: trainingContextActive.value })}`
    : '';

  const [tasks, setTasks] = useState<DealWorkflowTask[]>([]);
  const [counts, setCounts] = useState<DealWorkflowTaskListResponse['counts'] | null>(null);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(params.page);
  const [timezone, setTimezone] = useState('UTC');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const lastScopeRef = useRef('');
  const reqRef = useRef(0);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    const reqId = ++reqRef.current;
    if (!authenticated || !profile) {
      setTasks([]);
      setCounts(null);
      setTotal(0);
      setPages(0);
      setPage(params.page);
      setIsLoading(false);
      setError(null);
      lastScopeRef.current = '';
      return;
    }
    const controller = new AbortController();
    const scopeChanged = lastScopeRef.current !== scopeKey;
    lastScopeRef.current = scopeKey;
    if (scopeChanged) {
      setTasks([]);
      setCounts(null);
      setTotal(0);
      setPages(0);
      setTimezone('UTC');
    }
    setIsLoading(true);
    setError(null);
    apiGetDealWorkflowTasks(
      {
        status: params.status || 'open',
        department: params.department || null,
        scope: 'mine',
        page: params.page,
        per_page: 25,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (reqRef.current !== reqId || controller.signal.aborted) return;
        setTasks(Array.isArray(res.tasks) ? res.tasks : []);
        setCounts(res.counts || null);
        setTotal(Number(res.total ?? 0));
        setPages(Number(res.pages ?? 0));
        setPage(Number(res.page ?? params.page));
        setTimezone(res.organization_timezone || 'UTC');
      })
      .catch((err) => {
        if (reqRef.current !== reqId || controller.signal.aborted || isAbortError(err)) {
          return;
        }
        setTasks([]);
        setCounts(null);
        setTotal(0);
        setPages(0);
        setError(err instanceof Error && err.message ? err.message : 'Transaction tasks could not be loaded.');
      })
      .finally(() => {
        if (reqRef.current === reqId && !controller.signal.aborted) {
          setIsLoading(false);
        }
      });
    return () => controller.abort();
  }, [authenticated, profile, scopeKey, params.status, params.department, params.page, params.refreshSignal, reloadToken]);

  return {
    tasks,
    counts,
    total,
    page,
    pages,
    timezone,
    isLoading,
    error,
    refresh,
  };
}
