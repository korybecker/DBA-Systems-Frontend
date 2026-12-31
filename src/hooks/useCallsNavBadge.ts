/**
 * frontend/src/hooks/useCallsNavBadge.ts
 *
 * Calls navigation badge: work requiring immediate attention only
 * (needs-callback assigned/unassigned eligible + overdue scheduled, excluding
 * future scheduled, terminal, historical, and restricted obligations). Polls
 * the summary endpoint + focus sync + immediate custom-event refresh after
 * callback mutations. Mirrors useSmsNavBadge; unread bell notifications remain
 * an independent surface.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiGetCallbackSummary } from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import type { CallbackSummary } from '../lib/calls';
import { useWindowFocusSync } from './useWindowFocusSync';

export const CALLBACK_NAV_POLL_MS = 30_000;

const EMPTY_SUMMARY: CallbackSummary = {
  badge: 0,
  personal: 0,
  unassigned: 0,
  scheduled: 0,
  overdue: 0,
  restricted: 0,
  needs_callback: 0,
  actionable: 0,
  open_total: 0,
};

function callsBadgeScopeKey(enabled: boolean): string {
  const state = authState.value;
  return JSON.stringify([
    enabled,
    state.token ?? '',
    state.profile?.id ?? '',
    state.profile?.username ?? '',
    state.profile?.role ?? '',
    state.profile?.organization?.id ?? '',
    state.profile?.prospect_dialer_access === true,
    state.profile?.agent_dialer_access === true,
    state.profile?.buyer_dialer_access === true,
    state.profile?.receives_inbound_calls === true,
    trainingContextActive.value,
  ]);
}

export function useCallsNavBadge(enabled = true): CallbackSummary {
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const enabledRef = useRef(enabled);
  const requestSeqRef = useRef(0);
  const scopeKey = callsBadgeScopeKey(enabled);
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;

  const load = useCallback(async () => {
    enabledRef.current = enabled;
    const seq = ++requestSeqRef.current;
    const requestScope = scopeRef.current;
    if (!enabled) {
      setSummary(EMPTY_SUMMARY);
      return;
    }
    try {
      const next = await apiGetCallbackSummary();
      if (
        !enabledRef.current ||
        requestSeqRef.current !== seq ||
        scopeRef.current !== requestScope
      ) {
        return;
      }
      setSummary({ ...EMPTY_SUMMARY, ...next });
    } catch {
      // Badge is cosmetic; 401 handling lives in the API client.
    }
  }, [enabled]);

  useEffect(() => {
    enabledRef.current = enabled;
    requestSeqRef.current += 1;
    if (!enabled) {
      setSummary(EMPTY_SUMMARY);
      return;
    }
    load();
    const interval = window.setInterval(load, CALLBACK_NAV_POLL_MS);
    const onChanged = () => load();
    window.addEventListener('callbacks-changed', onChanged);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('callbacks-changed', onChanged);
      requestSeqRef.current += 1;
    };
  }, [load, enabled, scopeKey]);

  useWindowFocusSync(load);

  return summary;
}
