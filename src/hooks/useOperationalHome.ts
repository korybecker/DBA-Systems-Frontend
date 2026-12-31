/**
 * frontend/src/hooks/useOperationalHome.ts
 *
 * Operational Home data loading for Phase 5E.3. Calendar and personal
 * seller-lead cards load independently and only when the canonical workspace
 * context grants those modules. Calendar's canonical commitments projection
 * (including transaction tasks/handoffs and commitments_error) is consumed from
 * the same Calendar response instead of issuing a redundant commitment-summary
 * request; appointment and commitment data stay distinct. Hidden or
 * inaccessible module data is never requested, and generation guards prevent
 * stale responses from applying after scope transitions or logout/login.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiGetCalendar,
  apiGetLeadsFiltered,
  type WorkspaceContextResponse,
} from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import {
  hasPersonalModule,
  workspaceContextScopeKey,
} from '../lib/workspaceContext';
import type {
  CalendarCommitment,
  CalendarDayItem,
  Lead,
} from '../lib/types';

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
  const leadsEnabled = Boolean(
    context?.enabled &&
      (hasPersonalModule(context, 'acquisitions.direct_to_seller') ||
        hasPersonalModule(context, 'personal.seller_work')),
  );

  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  const [todaysFollowUps, setTodaysFollowUps] = useState<CalendarDayItem[] | null>(null);
  const [calendarCommitments, setCalendarCommitments] = useState<CalendarCommitment[] | null>(null);
  const [commitmentsError, setCommitmentsError] = useState<string | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const calendarScopeRef = useRef<string | null>(null);
  const calendarReqRef = useRef(0);

  const [recentLeads, setRecentLeads] = useState<Lead[] | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const leadsScopeRef = useRef<string | null>(null);
  const leadsReqRef = useRef(0);

  useEffect(() => {
    const reqId = ++calendarReqRef.current;
    if (!scopeKey || !calendarEnabled) {
      setTodaysFollowUps(null);
      setCalendarCommitments(null);
      setCommitmentsError(null);
      setCalendarLoading(false);
      setCalendarError(null);
      calendarScopeRef.current = null;
      return;
    }
    const controller = new AbortController();
    if (calendarScopeRef.current !== scopeKey) {
      setTodaysFollowUps(null);
      setCalendarCommitments(null);
      setCommitmentsError(null);
      calendarScopeRef.current = scopeKey;
    }
    setCalendarLoading(true);
    setCalendarError(null);
    setCommitmentsError(null);
    const now = new Date();
    apiGetCalendar(now.getFullYear(), now.getMonth() + 1, { signal: controller.signal })
      .then((res) => {
        if (calendarReqRef.current !== reqId || controller.signal.aborted) return;
        setTodaysFollowUps(res.days?.[localDateKey(now)] ?? []);
        setCalendarCommitments(Array.isArray(res.commitments) ? res.commitments : []);
        setCommitmentsError(res.commitments_error ?? null);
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
        setCalendarCommitments([]);
        setCommitmentsError(null);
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
    calendarCommitments,
    commitmentsError,
    calendarLoading,
    calendarError,
    recentLeads,
    leadsLoading,
    leadsError,
    refresh,
  };
}
