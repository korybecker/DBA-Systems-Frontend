/**
 * frontend/src/hooks/useWorkspaceContext.ts
 *
 * Loads, caches, and revalidates the canonical Phase 5E workspace context for
 * the authenticated operator. The snapshot is shared across Layout, operational
 * Home, and workspace routes with in-flight deduplication and generation-guarded
 * responses. Scope covers identity, role, domain/capability flags, training
 * state, and the active isolated training context. Mandatory training-restricted
 * sessions never request it; isolated training exercises use an isolated
 * disabled snapshot instead of reusing production workspace state.
 */

import { useCallback, useEffect } from 'preact/hooks';
import { apiGetWorkspaceContext } from '../api/client';
import { authState, isTrainingRestricted } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import {
  workspaceContextScopeKey,
  workspaceContextState,
  EMPTY_WORKSPACE_CONTEXT,
  markWorkspaceContextLoading,
  nextWorkspaceContextRequestId,
  setWorkspaceContextData,
  setWorkspaceContextError,
  setWorkspaceContextIsolated,
} from '../lib/workspaceContext';

interface InflightContextRequest {
  scopeKey: string;
  requestId: number;
  promise: Promise<void>;
  controller: AbortController;
}

let inflight: InflightContextRequest | null = null;

// Bounded background revalidation: focus/visibility changes are throttled, and
// a slow interval catches changes made by another session while the tab stays
// open. Manual retry/refresh bypasses these minimums.
export const WORKSPACE_CONTEXT_REVALIDATE_INTERVAL_MS = 60_000;
export const WORKSPACE_CONTEXT_FOCUS_MIN_INTERVAL_MS = 15_000;

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

function abortInflight(): void {
  if (inflight) {
    inflight.controller.abort();
    inflight = null;
  }
}

export function loadWorkspaceContext(
  scopeKey: string,
  options?: { force?: boolean },
): Promise<void> {
  const current = workspaceContextState.value;
  if (
    !options?.force &&
    current.scopeKey === scopeKey &&
    current.hasData &&
    current.status === 'ready'
  ) {
    return Promise.resolve();
  }
  if (
    inflight &&
    inflight.scopeKey === scopeKey &&
    workspaceContextState.value.requestId === inflight.requestId
  ) {
    return inflight.promise;
  }
  if (inflight) {
    abortInflight();
  }

  const requestId = nextWorkspaceContextRequestId();
  const preserveExisting = Boolean(
    current.scopeKey === scopeKey && current.hasData && current.status === 'ready',
  );
  markWorkspaceContextLoading(scopeKey, requestId, preserveExisting);

  const controller = new AbortController();
  const promise = apiGetWorkspaceContext({ signal: controller.signal })
    .then((data) => {
      setWorkspaceContextData(scopeKey, requestId, data);
    })
    .catch((err: unknown) => {
      if (isAbortError(err)) return;
      const message = err instanceof Error && err.message
        ? err.message
        : 'Workspace navigation unavailable.';
      setWorkspaceContextError(scopeKey, requestId, message);
    })
    .finally(() => {
      if (inflight && inflight.requestId === requestId) {
        inflight = null;
      }
    });

  inflight = { scopeKey, requestId, promise, controller };
  return promise;
}

export function revalidateWorkspaceContext(
  scopeKey: string,
  options?: { force?: boolean; minIntervalMs?: number },
): Promise<void> {
  const current = workspaceContextState.value;
  if (current.scopeKey !== scopeKey) {
    return loadWorkspaceContext(scopeKey);
  }
  if (
    inflight &&
    inflight.scopeKey === scopeKey &&
    workspaceContextState.value.requestId === inflight.requestId
  ) {
    return inflight.promise;
  }
  if (!options?.force) {
    const minInterval = options?.minIntervalMs ?? WORKSPACE_CONTEXT_FOCUS_MIN_INTERVAL_MS;
    const lastAttempt = current.lastAttemptAt ?? current.lastSucceededAt ?? 0;
    if (lastAttempt > 0 && Date.now() - lastAttempt < minInterval) {
      return Promise.resolve();
    }
  }
  return loadWorkspaceContext(scopeKey, { force: true });
}

export function useWorkspaceContext(options?: { revalidate?: boolean }) {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const restricted = isTrainingRestricted.value;
  const trainingIsolated = authenticated && !restricted && trainingContextActive.value;
  const scopeKey = authenticated && !restricted
    ? workspaceContextScopeKey(profile, token, trainingIsolated)
    : null;
  const revalidate = options?.revalidate === true;

  useEffect(() => {
    if (!scopeKey) return;
    if (trainingIsolated) {
      abortInflight();
      const current = workspaceContextState.value;
      if (current.scopeKey !== scopeKey || current.status !== 'isolated') {
        setWorkspaceContextIsolated(scopeKey);
      }
      return;
    }
    void loadWorkspaceContext(scopeKey);
  }, [scopeKey, trainingIsolated]);

  useEffect(() => {
    if (!revalidate || !scopeKey || trainingIsolated) return;
    const tick = () => {
      void revalidateWorkspaceContext(scopeKey, {
        minIntervalMs: WORKSPACE_CONTEXT_FOCUS_MIN_INTERVAL_MS,
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(tick, WORKSPACE_CONTEXT_REVALIDATE_INTERVAL_MS);
    return () => {
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [revalidate, scopeKey, trainingIsolated]);

  const state = workspaceContextState.value;
  const matches = scopeKey !== null && state.scopeKey === scopeKey;
  const isolated = matches && state.status === 'isolated';
  const hasData = matches && state.hasData;
  const loaded = matches && state.loaded;
  const status = matches ? state.status : (scopeKey ? 'loading' : 'idle');

  const revalidateScope = useCallback(
    (opts?: { force?: boolean; minIntervalMs?: number }) => {
      if (!scopeKey || isolated) return Promise.resolve();
      return revalidateWorkspaceContext(scopeKey, opts);
    },
    [scopeKey, isolated],
  );
  const retry = useCallback(() => {
    if (!scopeKey || isolated) return Promise.resolve();
    return loadWorkspaceContext(scopeKey, { force: true });
  }, [scopeKey, isolated]);

  return {
    status,
    loaded,
    loading: matches
      ? state.loading
      : Boolean(scopeKey && !matches),
    hasData,
    isolated,
    data: hasData ? state.data : EMPTY_WORKSPACE_CONTEXT,
    error: matches ? state.error : null,
    lastSucceededAt: matches ? state.lastSucceededAt : null,
    scopeKey,
    revalidate: revalidateScope,
    retry,
  };
}
