/**
 * frontend/src/hooks/useOperationalHome.ts
 *
 * Operational Home data loading for Phase 5E. Each daily card loads
 * independently and only when the canonical workspace context grants that
 * personal module (calendar always, commitments when available, recent seller
 * leads only for acquisition/seller work). Hidden or inaccessible module data
 * is never requested. No historical performance scorecard is loaded here.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiGetCalendar,
  apiGetCommitmentSummary,
  apiGetLeads,
  type WorkspaceContextResponse,
} from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import {
  hasPersonalModule,
  workspaceContextScopeKey,
} from '../lib/workspaceContext';
import type { CommitmentSummary } from '../lib/timeline';
import type { CalendarDayItem, Lead } from '../lib/types';

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

function loadErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function useOperationalHome(context: WorkspaceContextResponse | null) {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const scopeKey = authenticated
    ? `${workspaceContextScopeKey(profile, token)}:${trainingContextActive.value ? '1' : '0'}`
    : null;

  const calendarEnabled = Boolean(
    context?.enabled && hasPersonalModule(context, 'personal.calendar'),
  );
  const commitmentsEnabled = Boolean(
    context?.enabled && hasPersonalModule(context, 'personal.commitments'),
  );
  const leadsEnabled = Boolean(
    context?.enabled &&
      (hasPersonalModule(context, 'acquisitions.direct_to_seller') ||
        hasPersonalModule(context, 'personal.seller_work')),
  );

  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  const [todaysFollowUps, setTodaysFollowUps] = useState<CalendarDayItem[] | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const calendarScopeRef = useRef<string | null>(null);

  const [commitmentSummary, setCommitmentSummary] = useState<CommitmentSummary | null>(null);
  const [commitmentLoading, setCommitmentLoading] = useState(false);
  const [commitmentError, setCommitmentError] = useState<string | null>(null);
  const commitmentScopeRef = useRef<string | null>(null);

  const [recentLeads, setRecentLeads] = useState<Lead[] | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const leadsScopeRef = useRef<string | null>(null);

  useEffect(() => {
    if (!scopeKey || !calendarEnabled) {
      setTodaysFollowUps(null);
      setCalendarLoading(false);
      setCalendarError(null);
      calendarScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    if (calendarScopeRef.current !== scopeKey) {
      setTodaysFollowUps(null);
      calendarScopeRef.current = scopeKey;
    }
    setCalendarLoading(true);
    setCalendarError(null);
    const now = new Date();
    apiGetCalendar(now.getFullYear(), now.getMonth() + 1, { signal: controller.signal })
      .then((res) => {
        if (cancelled || controller.signal.aborted) return;
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setTodaysFollowUps(res.days?.[today] ?? []);
      })
      .catch((err) => {
        if (cancelled || controller.signal.aborted || isAbortError(err)) return;
        setTodaysFollowUps([]);
        setCalendarError(loadErrorMessage(err, 'Calendar unavailable.'));
      })
      .finally(() => {
        if (!cancelled && !controller.signal.aborted) setCalendarLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [scopeKey, calendarEnabled, reloadToken]);

  useEffect(() => {
    if (!scopeKey || !commitmentsEnabled) {
      setCommitmentSummary(null);
      setCommitmentLoading(false);
      setCommitmentError(null);
      commitmentScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    if (commitmentScopeRef.current !== scopeKey) {
      setCommitmentSummary(null);
      commitmentScopeRef.current = scopeKey;
    }
    setCommitmentLoading(true);
    setCommitmentError(null);
    apiGetCommitmentSummary({ signal: controller.signal })
      .then((res) => {
        if (cancelled || controller.signal.aborted) return;
        setCommitmentSummary(res);
      })
      .catch((err) => {
        if (cancelled || controller.signal.aborted || isAbortError(err)) return;
        setCommitmentSummary(null);
        setCommitmentError(loadErrorMessage(err, 'Commitments unavailable.'));
      })
      .finally(() => {
        if (!cancelled && !controller.signal.aborted) setCommitmentLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [scopeKey, commitmentsEnabled, reloadToken]);

  useEffect(() => {
    if (!scopeKey || !leadsEnabled) {
      setRecentLeads(null);
      setLeadsLoading(false);
      setLeadsError(null);
      leadsScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    if (leadsScopeRef.current !== scopeKey) {
      setRecentLeads(null);
      leadsScopeRef.current = scopeKey;
    }
    setLeadsLoading(true);
    setLeadsError(null);
    apiGetLeads(5, { signal: controller.signal })
      .then((res) => {
        if (cancelled || controller.signal.aborted) return;
        setRecentLeads(Array.isArray(res.items) ? res.items : []);
      })
      .catch((err) => {
        if (cancelled || controller.signal.aborted || isAbortError(err)) return;
        setRecentLeads([]);
        setLeadsError(loadErrorMessage(err, 'Recent leads unavailable.'));
      })
      .finally(() => {
        if (!cancelled && !controller.signal.aborted) setLeadsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [scopeKey, leadsEnabled, reloadToken]);

  return {
    todaysFollowUps,
    calendarLoading,
    calendarError,
    commitmentSummary,
    commitmentLoading,
    commitmentError,
    recentLeads,
    leadsLoading,
    leadsError,
    refresh,
  };
}
