/**
 * frontend/src/hooks/useOperationalHome.ts
 *
 * Operational Home data loading for Phase 5E.4. Calendar appointments,
 * canonical personal commitments, and personally scoped seller leads load
 * independently and only when the canonical workspace context grants those
 * modules. Home consumes the complete canonical commitment summary (all
 * permitted domains plus authorized capability-only deal/task commitments,
 * prior-month overdue obligations, immediate callbacks, organization-timezone
 * due-today/overdue classification and partial-failure reporting) rather than
 * Calendar's narrower monthly projection. Hidden or inaccessible module data is
 * never requested, and generation guards prevent stale responses from applying
 * after scope transitions or logout/login.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiGetCalendar,
  apiGetCommitmentSummary,
  apiGetLeadsFiltered,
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

function localDateKey(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function useOperationalHome(context: WorkspaceContextResponse | null) {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const scopeKey = authenticated
    ? workspaceContextScopeKey(profile, token, trainingContextActive.value)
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
  const calendarReqRef = useRef(0);

  const [commitmentSummary, setCommitmentSummary] = useState<CommitmentSummary | null>(null);
  const [commitmentSummaryLoading, setCommitmentSummaryLoading] = useState(false);
  const [commitmentSummaryError, setCommitmentSummaryError] = useState<string | null>(null);
  const commitmentScopeRef = useRef<string | null>(null);
  const commitmentReqRef = useRef(0);

  const [recentLeads, setRecentLeads] = useState<Lead[] | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const leadsScopeRef = useRef<string | null>(null);
  const leadsReqRef = useRef(0);

  useEffect(() => {
    const reqId = ++calendarReqRef.current;
    if (!scopeKey || !calendarEnabled) {
      setTodaysFollowUps(null);
      setCalendarLoading(false);
      setCalendarError(null);
      calendarScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    if (calendarScopeRef.current !== scopeKey) {
      setTodaysFollowUps(null);
      calendarScopeRef.current = scopeKey;
    }
    setCalendarLoading(true);
    setCalendarError(null);
    const now = new Date();
    apiGetCalendar(now.getFullYear(), now.getMonth() + 1, { signal: controller.signal })
      .then((res) => {
        if (calendarReqRef.current !== reqId || controller.signal.aborted) return;
        setTodaysFollowUps(res.days?.[localDateKey(now)] ?? []);
      })
      .catch((err) => {
        if (
          calendarReqRef.current !== reqId ||
          controller.signal.aborted ||
          isAbortError(err)
        ) {
          return;
        }
        setTodaysFollowUps([]);
        setCalendarError(loadErrorMessage(err, 'Calendar unavailable.'));
      })
      .finally(() => {
        if (calendarReqRef.current === reqId && !controller.signal.aborted) {
          setCalendarLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [scopeKey, calendarEnabled, reloadToken]);

  useEffect(() => {
    const reqId = ++commitmentReqRef.current;
    if (!scopeKey || !commitmentsEnabled) {
      setCommitmentSummary(null);
      setCommitmentSummaryLoading(false);
      setCommitmentSummaryError(null);
      commitmentScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    if (commitmentScopeRef.current !== scopeKey) {
      setCommitmentSummary(null);
      commitmentScopeRef.current = scopeKey;
    }
    setCommitmentSummaryLoading(true);
    setCommitmentSummaryError(null);
    apiGetCommitmentSummary({ signal: controller.signal })
      .then((res) => {
        if (commitmentReqRef.current !== reqId || controller.signal.aborted) return;
        setCommitmentSummary(res);
      })
      .catch((err) => {
        if (
          commitmentReqRef.current !== reqId ||
          controller.signal.aborted ||
          isAbortError(err)
        ) {
          return;
        }
        setCommitmentSummary(null);
        setCommitmentSummaryError(
          loadErrorMessage(err, 'Commitments could not be loaded.'),
        );
      })
      .finally(() => {
        if (commitmentReqRef.current === reqId && !controller.signal.aborted) {
          setCommitmentSummaryLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [scopeKey, commitmentsEnabled, reloadToken]);

  useEffect(() => {
    const reqId = ++leadsReqRef.current;
    if (!scopeKey || !leadsEnabled) {
      setRecentLeads(null);
      setLeadsLoading(false);
      setLeadsError(null);
      leadsScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    if (leadsScopeRef.current !== scopeKey) {
      setRecentLeads(null);
      leadsScopeRef.current = scopeKey;
    }
    setLeadsLoading(true);
    setLeadsError(null);
    apiGetLeadsFiltered(
      {
        personal_seller: true,
        sort_by: 'created_at',
        sort_dir: 'desc',
        per_page: 5,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (leadsReqRef.current !== reqId || controller.signal.aborted) return;
        setRecentLeads(Array.isArray(res.items) ? res.items : []);
      })
      .catch((err) => {
        if (
          leadsReqRef.current !== reqId ||
          controller.signal.aborted ||
          isAbortError(err)
        ) {
          return;
        }
        setRecentLeads([]);
        setLeadsError(loadErrorMessage(err, 'Recent seller leads unavailable.'));
      })
      .finally(() => {
        if (leadsReqRef.current === reqId && !controller.signal.aborted) {
          setLeadsLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [scopeKey, leadsEnabled, reloadToken]);

  return {
    todaysFollowUps,
    calendarLoading,
    calendarError,
    commitmentSummary,
    commitmentSummaryLoading,
    commitmentSummaryError,
    recentLeads,
    leadsLoading,
    leadsError,
    refresh,
  };
}
