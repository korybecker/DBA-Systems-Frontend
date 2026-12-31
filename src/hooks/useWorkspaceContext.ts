/**
 * frontend/src/hooks/useWorkspaceContext.ts
 *
 * Loads and reuses the canonical Phase 5E workspace context for the
 * authenticated operator. The snapshot is shared across Layout, operational
 * Home, and workspace routes; concurrent mounts share one in-flight request
 * and scope changes (identity, role, domain/capability flags, training state)
 * trigger a fresh fetch. Training-restricted sessions never request it.
 */

import { useEffect } from 'preact/hooks';
import { apiGetWorkspaceContext } from '../api/client';
import { authState, isTrainingRestricted } from '../lib/auth';
import {
  workspaceContextScopeKey,
  workspaceContextState,
  EMPTY_WORKSPACE_CONTEXT,
  markWorkspaceContextLoading,
  setWorkspaceContextData,
  setWorkspaceContextError,
} from '../lib/workspaceContext';

interface InflightContextRequest {
  scopeKey: string;
  promise: Promise<void>;
}

let inflight: InflightContextRequest | null = null;

export function loadWorkspaceContext(scopeKey: string): Promise<void> {
  const current = workspaceContextState.value;
  if (current.scopeKey === scopeKey && current.loaded) return Promise.resolve();
  if (inflight && inflight.scopeKey === scopeKey) return inflight.promise;

  markWorkspaceContextLoading(scopeKey);
  const promise = apiGetWorkspaceContext()
    .then((data) => {
      setWorkspaceContextData(scopeKey, data);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Workspace navigation unavailable.';
      setWorkspaceContextError(scopeKey, message);
    })
    .finally(() => {
      if (inflight && inflight.scopeKey === scopeKey && inflight.promise === promise) {
        inflight = null;
      }
    });

  inflight = { scopeKey, promise };
  return promise;
}

export function useWorkspaceContext() {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const restricted = isTrainingRestricted.value;
  const scopeKey = authenticated && !restricted ? workspaceContextScopeKey(profile, token) : null;

  useEffect(() => {
    if (!scopeKey) return;
    void loadWorkspaceContext(scopeKey);
  }, [scopeKey]);

  const state = workspaceContextState.value;
  const matches = scopeKey !== null && state.scopeKey === scopeKey && state.loaded;
  return {
    loaded: matches,
    loading: matches ? state.loading : Boolean(scopeKey && state.loading && state.scopeKey === scopeKey),
    data: matches ? state.data : EMPTY_WORKSPACE_CONTEXT,
    error: matches ? state.error : null,
    scopeKey,
  };
}
