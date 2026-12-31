/**
 * frontend/src/hooks/useWorkspaceRevalidation.ts
 *
 * Phase 5E.6/5E.7 bounded live-revalidation signal for deal surfaces. The
 * existing workspace context snapshot revalidation (lastSucceededAt, updated
 * only by an authoritative /api/workspaces/context success) is the single
 * bounded trigger; individual deal responsibility, collaboration, task
 * assignment and team membership changes are observed by refetching on each
 * new successful context snapshot without widening the scope key.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { workspaceContextScopeKey, workspaceContextState } from '../lib/workspaceContext';

export interface WorkspaceRevalidation {
  scopeKey: string | null;
  refreshSignal: number | undefined;
}

export function useWorkspaceRevalidationSignal(): WorkspaceRevalidation {
  const auth = authState.value;
  const profile = auth?.profile;
  const token = auth?.token;
  const training = trainingContextActive.value;
  const scopeKey = profile && token
    ? workspaceContextScopeKey(profile, token, training)
    : null;
  const state = workspaceContextState.value;
  const matches = Boolean(
    scopeKey
    && state.scopeKey === scopeKey
    && state.hasData
    && state.status === 'ready',
  );
  return {
    scopeKey,
    refreshSignal: matches ? state.lastSucceededAt ?? undefined : undefined,
  };
}

export function useWorkspaceRevalidationTick(): WorkspaceRevalidation & { tick: number } {
  const { scopeKey, refreshSignal } = useWorkspaceRevalidationSignal();
  const [tick, setTick] = useState(0);
  const lastScopeRef = useRef<string | null>(scopeKey);
  const lastSignalRef = useRef<number | undefined>(refreshSignal);

  useEffect(() => {
    if (lastScopeRef.current !== scopeKey) {
      lastScopeRef.current = scopeKey;
      lastSignalRef.current = refreshSignal;
      return;
    }
    if (refreshSignal === undefined) return;
    if (lastSignalRef.current === undefined) {
      lastSignalRef.current = refreshSignal;
      return;
    }
    if (lastSignalRef.current !== refreshSignal) {
      lastSignalRef.current = refreshSignal;
      setTick((value) => value + 1);
    }
  }, [scopeKey, refreshSignal]);

  return { scopeKey, refreshSignal, tick };
}
