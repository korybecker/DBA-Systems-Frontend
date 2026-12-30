/**
 * frontend/src/hooks/useCommitmentSummary.ts
 *
 * Independent Dashboard due-today/overdue commitment summary loader. Uses the
 * canonical Phase 5B commitment projection, resets/aborts on authorization
 * scope changes and never couples to analytics requests.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiGetCommitmentSummary } from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { performanceScopeKey } from '../lib/performanceQueries';
import type { CommitmentSummary } from '../lib/timeline';

export function useCommitmentSummary() {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const scopeKey = profile
    ? `${token}:${performanceScopeKey(profile as never, { trainingContext: trainingContextActive.value })}`
    : '';
  const [summary, setSummary] = useState<CommitmentSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const lastScopeRef = useRef<string>('');

  const refresh = useCallback(() => setRefreshToken((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const scopeChanged = lastScopeRef.current !== scopeKey;
    lastScopeRef.current = scopeKey;
    setError(null);
    if (!authenticated || !profile) {
      setSummary(null);
      setIsLoading(false);
      return () => {
        cancelled = true;
        controller.abort();
      };
    }
    if (scopeChanged) setSummary(null);
    setIsLoading(true);
    apiGetCommitmentSummary({ signal: controller.signal })
      .then((res) => {
        if (cancelled || controller.signal.aborted) return;
        setSummary(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled || controller.signal.aborted) return;
        const isAbort = typeof err === 'object' && err !== null && (err as any).name === 'AbortError';
        if (isAbort) return;
        setSummary(null);
        setError(err instanceof Error ? err.message : 'Commitments unavailable.');
      })
      .finally(() => {
        if (!cancelled && !controller.signal.aborted) setIsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [authenticated, profile, scopeKey, refreshToken]);

  return { summary, isLoading, error, refresh };
}
