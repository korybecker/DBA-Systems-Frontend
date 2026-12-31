/**
 * frontend/src/hooks/usePersonalCommitments.ts
 *
 * Personal canonical commitments list loader for My Work. Uses the Phase 5B
 * commitment projection extended for capability-only departmental deal/task
 * commitments, with scope/generation guards, AbortController cancellation and
 * partial-failure reporting.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiGetCommitments } from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { performanceScopeKey } from '../lib/performanceQueries';
import type {
  CommitmentItem,
  CommitmentSourceError,
} from '../lib/timeline';

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

export interface PersonalCommitmentsParams {
  status: string;
  type: string;
  page: number;
  perPage?: number;
  refreshSignal?: number;
}

export function usePersonalCommitments(params: PersonalCommitmentsParams) {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const scopeKey = profile
    ? `${token}:${performanceScopeKey(profile as never, { trainingContext: trainingContextActive.value })}`
    : '';

  const [items, setItems] = useState<CommitmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(params.page);
  const [timezone, setTimezone] = useState<string>('UTC');
  const [domains, setDomains] = useState<string[]>([]);
  const [includesDealCommitments, setIncludesDealCommitments] = useState(false);
  const [partialErrors, setPartialErrors] = useState<CommitmentSourceError[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const lastScopeRef = useRef('');
  const reqRef = useRef(0);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    const reqId = ++reqRef.current;
    if (!authenticated || !profile) {
      setItems([]);
      setTotal(0);
      setPages(0);
      setPage(params.page);
      setPartialErrors([]);
      setIsLoading(false);
      setError(null);
      lastScopeRef.current = '';
      return;
    }
    const controller = new AbortController();
    const scopeChanged = lastScopeRef.current !== scopeKey;
    lastScopeRef.current = scopeKey;
    if (scopeChanged) {
      setItems([]);
      setTotal(0);
      setPages(0);
      setTimezone('UTC');
      setDomains([]);
      setIncludesDealCommitments(false);
    }
    setIsLoading(true);
    setError(null);
    setPartialErrors([]);
    apiGetCommitments(
      {
        status: params.status || undefined,
        type: params.type || undefined,
        page: params.page,
        per_page: params.perPage ?? 25,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (reqRef.current !== reqId || controller.signal.aborted) return;
        setItems(Array.isArray(res.items) ? res.items : []);
        setTotal(Number(res.total ?? 0));
        setPages(Number(res.pages ?? 0));
        setPage(Number(res.page ?? params.page));
        setTimezone(res.timezone || 'UTC');
        setDomains(Array.isArray(res.domains) ? res.domains : []);
        setIncludesDealCommitments(Boolean(res.includes_deal_commitments));
        setPartialErrors(Array.isArray(res.errors) ? res.errors : []);
      })
      .catch((err) => {
        if (reqRef.current !== reqId || controller.signal.aborted || isAbortError(err)) {
          return;
        }
        setItems([]);
        setTotal(0);
        setPages(0);
        setError(err instanceof Error && err.message ? err.message : 'Commitments could not be loaded.');
      })
      .finally(() => {
        if (reqRef.current === reqId && !controller.signal.aborted) {
          setIsLoading(false);
        }
      });
    return () => controller.abort();
  }, [authenticated, profile, scopeKey, params.status, params.type, params.page, params.perPage, params.refreshSignal, reloadToken]);

  return {
    items,
    total,
    page,
    pages,
    timezone,
    domains,
    includesDealCommitments,
    partialErrors,
    isLoading,
    error,
    refresh,
  };
}
