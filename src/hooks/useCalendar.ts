/**
 * frontend/src/hooks/useCalendar.ts
 *
 * All state, side effects, and API interactions for the Calendar page:
 * month navigation, day-modal selection, event creation/rescheduling/
 * deletion, and the send-offer modal flow.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'preact/hooks';
import {
  APIError,
  apiGetCalendar,
  apiUpdateEvent,
  apiDeleteEvent,
  apiCreateEvent,
  apiStopRecurringEvents,
} from '../api/client';
import type { CalendarResponse, CalendarDayItem, EventStatus } from '../lib/types';
import type { RecurrenceConfig } from '../lib/recurrence';
import { authState } from '../lib/auth';
import { useOrgOperators } from './useOrgOperators';
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

export interface CalendarViewOption {
  value: string;
  label: string;
}

interface CalendarAuthorizationScope {
  view: string;
  role: string;
  currentOperatorId: string | null;
  currentUsername: string | null;
  memberIds: Set<string>;
}

// Mirrors the server's assignee/scope predicate so open detail can be
// revalidated locally against the live reporting roster without waiting for a
// new response, and so stale pre-change data cannot display unauthorized rows.
function isCalendarItemAuthorized(item: CalendarDayItem, scope: CalendarAuthorizationScope): boolean {
  if (scope.view === 'mine') {
    const assigned = item.assigned_operator_id ?? null;
    if (assigned == null) return true;
    if (scope.currentOperatorId && assigned === scope.currentOperatorId) return true;
    if (item.operator_id && scope.currentUsername && item.operator_id === scope.currentUsername) {
      return true;
    }
    const handoffTo = (item as CalendarDayItem & { pending_handoff_to_operator_id?: string | null })
      .pending_handoff_to_operator_id ?? null;
    return handoffTo != null
      && scope.currentOperatorId != null
      && handoffTo === scope.currentOperatorId;
  }
  if (scope.view.startsWith('member:')) {
    const memberId = scope.view.slice('member:'.length);
    if (!scope.memberIds.has(memberId)) return false;
    const assigned = item.assigned_operator_id ?? null;
    return assigned == null || assigned === memberId;
  }
  if (scope.view === 'all') {
    if (scope.role === 'admin') return true;
    if (scope.role !== 'manager') return false;
    const assigned = item.assigned_operator_id ?? null;
    if (assigned == null) return true;
    if (scope.currentOperatorId && assigned === scope.currentOperatorId) return true;
    if (scope.memberIds.has(assigned)) return true;
    const handoffTo = (item as CalendarDayItem & { pending_handoff_to_operator_id?: string | null })
      .pending_handoff_to_operator_id ?? null;
    return handoffTo != null && (handoffTo === scope.currentOperatorId || scope.memberIds.has(handoffTo));
  }
  return false;
}

export function useCalendar() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);
  const { scopeKey: workspaceScopeKey, tick: workspaceRevalidationTick } = useWorkspaceRevalidationTick();
  const auth = authState.value;
  const profile = auth.profile;
  const token = auth.token;
  const currentOperatorId = profile?.id ?? null;
  const currentUsername = profile?.username ?? auth.username ?? null;
  const { operators: orgOperators } = useOrgOperators({ refreshSignal: workspaceRevalidationTick });
  const canFilterCalendar = profile?.role === 'admin' || profile?.role === 'manager';
  const sessionKey = workspaceScopeKey ?? JSON.stringify([
    token ?? '',
    profile?.id ?? '',
    profile?.role ?? '',
    profile?.manager_id ?? '',
  ]);
  const [viewValue, setViewValue] = useState<string>(() => {
    if (typeof window === 'undefined') return 'mine';
    const requested = new URLSearchParams(window.location.search).get('scope');
    if (requested === 'all' && canFilterCalendar) return 'all';
    return 'mine';
  });

  const calendarViewOptions = useMemo<CalendarViewOption[]>(() => {
    if (!canFilterCalendar) return [];
    const options: CalendarViewOption[] = [
      { value: 'mine', label: 'My appointments' },
      {
        value: 'all',
        label: profile?.role === 'admin' ? 'All appointments' : 'All team appointments',
      },
    ];
    const members = profile?.role === 'admin'
      ? orgOperators.filter((op) => op.id !== currentOperatorId)
      : orgOperators.filter((op) => !!currentOperatorId && op.manager_id === currentOperatorId);
    for (const member of members) {
      options.push({ value: `member:${member.id}`, label: member.display_name });
    }
    return options;
  }, [canFilterCalendar, orgOperators, currentOperatorId, profile?.role]);

  const isViewAuthorized = useCallback((value: string) => {
    if (value === 'mine') return true;
    if (value === 'all') return canFilterCalendar;
    if (value.startsWith('member:')) {
      return canFilterCalendar && calendarViewOptions.some((option) => option.value === value);
    }
    return false;
  }, [canFilterCalendar, calendarViewOptions]);
  const safeViewValue = isViewAuthorized(viewValue) ? viewValue : 'mine';

  // Live role/capability/reporting-scope normalization: demotion or a removed
  // direct report immediately falls back to an authorized selection.
  useEffect(() => {
    if (viewValue !== safeViewValue) setViewValue(safeViewValue);
  }, [viewValue, safeViewValue]);

  const reportingScopeKey = JSON.stringify([
    canFilterCalendar,
    profile?.role ?? '',
    currentOperatorId ?? '',
    profile?.manager_id ?? '',
    canFilterCalendar ? calendarViewOptions.map((option) => option.value) : [],
  ]);

  // ── Add Event modal state (create a new lead/agent/buyer event) ──
  const [addEventDate, setAddEventDate] = useState<string | null>(null);

  const [followUpEventId, setFollowUpEventId] = useState<string | null>(null);
  // Context generation captured when the reschedule detail opened; a matching
  // generation proves the open detail belongs to the current authorized context
  // even after A -> B -> A view/session/roster changes.
  const [followUpContextGeneration, setFollowUpContextGeneration] = useState<number | null>(null);
  // Agent/buyer owners of the event being rescheduled. Scheduling/rescheduling
  // a follow-up parks that owner in Nurture, matching profiles and dialer.
  const [followUpAgentId, setFollowUpAgentId] = useState<string | null>(null);
  const [followUpBuyerId, setFollowUpBuyerId] = useState<string | null>(null);
  const [followUpInitialDate, setFollowUpInitialDate] = useState('');
  const [followUpInitialTime, setFollowUpInitialTime] = useState('');
  const [followUpInitialNotes, setFollowUpInitialNotes] = useState('');
  const [followUpAssignedOperatorId, setFollowUpAssignedOperatorId] = useState<string | null>(null);
  const [followUpAssignedOperatorName, setFollowUpAssignedOperatorName] = useState<string | null>(null);

  // ── Offer modal state (send draft/official offer straight from a day event) ──
  const [offerTarget, setOfferTarget] = useState<CalendarDayItem | null>(null);
  const [offerSuccessMessage, setOfferSuccessMessage] = useState<string | null>(null);

  // Lightweight action-error toast. Previously a failed whole-series cancel
  // was swallowed by an empty catch, so the UI looked like the button did
  // nothing; surfacing it tells the operator to retry instead.
  const [actionError, setActionError] = useState<string | null>(null);

  // Page-level error surface (S-15): the calendar fetch and the create/
  // reschedule/delete/status mutations previously swallowed their failures.
  const [error, setError] = useState<string | null>(null);

  // Auto-dismiss the offer success toast
  useEffect(() => {
    if (!offerSuccessMessage) return;
    const t = window.setTimeout(() => setOfferSuccessMessage(null), 6000);
    return () => clearTimeout(t);
  }, [offerSuccessMessage]);

  useEffect(() => {
    if (!actionError) return;
    const t = window.setTimeout(() => setActionError(null), 6000);
    return () => clearTimeout(t);
  }, [actionError]);

  const requestSeqRef = useRef(0);
  const contextGenerationRef = useRef(0);
  const [contextGeneration, setContextGeneration] = useState(0);
  const bumpContextGeneration = useCallback(() => {
    const next = contextGenerationRef.current + 1;
    contextGenerationRef.current = next;
    setContextGeneration(next);
  }, []);
  // Per-event continuity tokens distinguish ordinary same-context refreshes
  // from an authoritative removal/re-addition of a specific event. Tokens stay
  // stable while an event remains continuously authorized and are replaced
  // when it disappears or the authorization context is reset.
  const eventEpochsRef = useRef<Map<string, number>>(new Map());
  const eventEpochCounterRef = useRef(0);
  const [eventEpochs, setEventEpochs] = useState<Map<string, number>>(() => new Map());
  const memberIds = useMemo(() => new Set(
    calendarViewOptions
      .filter((option) => option.value.startsWith('member:'))
      .map((option) => option.value.slice('member:'.length)),
  ), [calendarViewOptions]);
  const authorizationScope: CalendarAuthorizationScope = {
    view: safeViewValue,
    role: profile?.role ?? '',
    currentOperatorId,
    currentUsername,
    memberIds,
  };
  const authorizationScopeRef = useRef(authorizationScope);
  authorizationScopeRef.current = authorizationScope;
  const dataRef = useRef(data);
  dataRef.current = data;
  const yearRef = useRef(year);
  yearRef.current = year;
  const monthRef = useRef(month);
  monthRef.current = month;
  const safeViewValueRef = useRef(safeViewValue);
  safeViewValueRef.current = safeViewValue;
  const sessionKeyRef = useRef(sessionKey);
  sessionKeyRef.current = sessionKey;
  const reportingScopeKeyRef = useRef(reportingScopeKey);
  reportingScopeKeyRef.current = reportingScopeKey;
  const isViewAuthorizedRef = useRef(isViewAuthorized);
  isViewAuthorizedRef.current = isViewAuthorized;
  const selectedDayDateRef = useRef(selectedDayDate);
  selectedDayDateRef.current = selectedDayDate;
  const offerTargetRef = useRef(offerTarget);
  offerTargetRef.current = offerTarget;
  const followUpEventIdRef = useRef(followUpEventId);
  followUpEventIdRef.current = followUpEventId;

  const requestContextKey = `${sessionKey}|${safeViewValue}`;
  const requestIdentity = JSON.stringify([sessionKey, safeViewValue, year, month, reportingScopeKey]);
  const requestIdentityRef = useRef(requestIdentity);
  requestIdentityRef.current = requestIdentity;
  const scopeIdentity = JSON.stringify([requestContextKey, reportingScopeKey]);
  const scopeIdentityRef = useRef(scopeIdentity);
  scopeIdentityRef.current = scopeIdentity;
  const previousContextKeyRef = useRef({
    auth: requestContextKey,
    reporting: reportingScopeKey,
    memberIds: Array.from(memberIds),
  });

  const resetEventEpochs = useCallback(() => {
    eventEpochsRef.current = new Map();
    setEventEpochs(new Map());
  }, []);

  const syncEventEpochs = useCallback((res: CalendarResponse) => {
    const previous = eventEpochsRef.current;
    const next = new Map<string, number>();
    const seen = new Set<string>();
    for (const items of Object.values(res.days || {})) {
      for (const item of items || []) {
        if (!item?.id || seen.has(item.id)) continue;
        if (!isCalendarItemAuthorized(item, authorizationScopeRef.current)) continue;
        seen.add(item.id);
        let token = previous.get(item.id);
        if (token == null) {
          eventEpochCounterRef.current += 1;
          token = eventEpochCounterRef.current;
        }
        next.set(item.id, token);
      }
    }
    let changed = next.size !== previous.size;
    if (!changed) {
      for (const [id, token] of previous) {
        if (next.get(id) !== token) {
          changed = true;
          break;
        }
      }
    }
    eventEpochsRef.current = next;
    if (changed) setEventEpochs(next);
  }, []);

  const isEventContinuous = useCallback((eventId: string): boolean => {
    const captured = eventEpochs.get(eventId);
    return captured != null && eventEpochsRef.current.get(eventId) === captured;
  }, [eventEpochs]);

  const clearFollowUpDetail = useCallback(() => {
    setFollowUpEventId(null);
    setFollowUpContextGeneration(null);
    setFollowUpAgentId(null);
    setFollowUpBuyerId(null);
    setFollowUpInitialDate('');
    setFollowUpInitialTime('');
    setFollowUpInitialNotes('');
    setFollowUpAssignedOperatorId(null);
    setFollowUpAssignedOperatorName(null);
  }, []);

  const clearRestrictedDetail = useCallback(() => {
    setSelectedDayDate(null);
    setOfferTarget(null);
    clearFollowUpDetail();
  }, [clearFollowUpDetail]);

  // Session/view changes and reporting-roster revocations immediately discard
  // restricted calendar data and any open restricted detail before refetching.
  // Pure roster additions preserve authorized detail while the refetch runs.
  useEffect(() => {
    const previous = previousContextKeyRef.current;
    const authChanged = previous.auth !== requestContextKey;
    const reportingChanged = previous.reporting !== reportingScopeKey;
    const revokedMembers = previous.memberIds.some((id) => !memberIds.has(id));
    previousContextKeyRef.current = {
      auth: requestContextKey,
      reporting: reportingScopeKey,
      memberIds: Array.from(memberIds),
    };
    if (!authChanged && !(reportingChanged && revokedMembers)) return;
    requestSeqRef.current += 1;
    bumpContextGeneration();
    resetEventEpochs();
    setData(null);
    setError(null);
    clearRestrictedDetail();
  }, [requestContextKey, reportingScopeKey, memberIds, clearRestrictedDetail, bumpContextGeneration, resetEventEpochs]);

  const resolveCalendarRequest = useCallback(() => {
    const requestedView = safeViewValueRef.current;
    const authorizedView = isViewAuthorizedRef.current(requestedView) ? requestedView : 'mine';
    const reqYear = yearRef.current;
    const reqMonth = monthRef.current;
    const reqSession = sessionKeyRef.current;
    const reqReporting = reportingScopeKeyRef.current;
    return {
      year: reqYear,
      month: reqMonth,
      view: authorizedView,
      identity: JSON.stringify([reqSession, authorizedView, reqYear, reqMonth, reqReporting]),
    };
  }, []);

  const reconcileCalendarDetail = useCallback((res: CalendarResponse) => {
    const eventMap = new Map<string, CalendarDayItem>();
    for (const items of Object.values(res.days || {})) {
      for (const item of items || []) eventMap.set(item.id, item);
    }
    const authorized = (item: CalendarDayItem | null | undefined): boolean => (
      item ? isCalendarItemAuthorized(item, authorizationScopeRef.current) : false
    );
    const selectedDate = selectedDayDateRef.current;
    if (selectedDate) {
      const items = res.days?.[selectedDate] ?? [];
      if (!items.some(authorized)) setSelectedDayDate(null);
    }
    const offer = offerTargetRef.current;
    if (offer && !authorized(eventMap.get(offer.id))) setOfferTarget(null);
    const followUpId = followUpEventIdRef.current;
    if (followUpId && !authorized(eventMap.get(followUpId))) {
      clearFollowUpDetail();
    }
  }, [clearFollowUpDetail]);

  // Resolve a target against the current authoritative calendar data and live
  // authorization scope so retained callbacks cannot mutate stale/redacted rows.
  const findAuthorizedEvent = useCallback((eventId: string): CalendarDayItem | null => {
    const currentData = dataRef.current;
    if (!currentData || !eventId) return null;
    for (const items of Object.values(currentData.days || {})) {
      for (const item of items || []) {
        if (item.id === eventId) {
          return isCalendarItemAuthorized(item, authorizationScopeRef.current) ? item : null;
        }
      }
    }
    return null;
  }, []);

  // Fetch calendar data whenever year/month/visibility/scope changes or the
  // existing bounded workspace revalidation succeeds (role/reporting scope).
  // Request identity is resolved at execution time so mutation-completed
  // reloads always target the current month/scope/session.
  const loadCalendar = useCallback(() => {
    const request = resolveCalendarRequest();
    if (request.view !== safeViewValueRef.current) {
      setViewValue(request.view);
    }
    const seq = ++requestSeqRef.current;
    const fetchPromise = request.view === 'all'
      ? apiGetCalendar(request.year, request.month, { scope: 'all' })
      : request.view.startsWith('member:')
        ? apiGetCalendar(request.year, request.month, { assigneeId: request.view.slice('member:'.length) })
        : apiGetCalendar(request.year, request.month);
    return fetchPromise
      .then((res) => {
        if (seq !== requestSeqRef.current || request.identity !== requestIdentityRef.current) return;
        syncEventEpochs(res);
        setData(res);
        setError(null);
        reconcileCalendarDetail(res);
      })
      .catch((err) => {
        if (seq !== requestSeqRef.current || request.identity !== requestIdentityRef.current) return;
        if (err instanceof APIError && (err.status === 401 || err.status === 403)) {
          setData(null);
          clearRestrictedDetail();
          bumpContextGeneration();
          resetEventEpochs();
        }
        setError(err instanceof Error ? err.message : 'Failed to load the calendar');
      });
  }, [resolveCalendarRequest, reconcileCalendarDetail, clearRestrictedDetail, bumpContextGeneration, syncEventEpochs, resetEventEpochs]);

  const safeSetViewValue = useCallback((value: string) => {
    setViewValue(isViewAuthorized(value) ? value : 'mine');
  }, [isViewAuthorized]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar, year, month, safeViewValue, sessionKey, reportingScopeKey, workspaceRevalidationTick]);

  useEffect(() => () => {
    requestSeqRef.current += 1;
  }, []);

  const reloadCalendar = useCallback(async () => {
    await loadCalendar();
  }, [loadCalendar]);

  const refresh = reloadCalendar;

  const onPrevMonth = useCallback(() => {
    setMonth((prev) => {
      if (prev === 1) {
        setYear((y) => y - 1);
        return 12;
      }
      return prev - 1;
    });
  }, []);

  const onNextMonth = useCallback(() => {
    setMonth((prev) => {
      if (prev === 12) {
        setYear((y) => y + 1);
        return 1;
      }
      return prev + 1;
    });
  }, []);

  const onDayClick = useCallback(
    (day: number) => {
      if (!data) return;
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (data.day_counts[dateStr] && data.day_counts[dateStr] > 0) {
        setSelectedDayDate(dateStr);
      } else {
        // Empty day — jump straight into the Add Event modal.
        setAddEventDate(dateStr);
      }
    },
    [data, year, month],
  );

  const onCloseDayModal = useCallback(() => {
    setSelectedDayDate(null);
  }, []);

  const openDate = useCallback((dateStr: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
    if (!match) return;
    setYear(Number(match[1]));
    setMonth(Number(match[2]));
    setSelectedDayDate(`${match[1]}-${match[2]}-${match[3]}`);
  }, []);

  const handleOpenAddEvent = useCallback((dateStr: string) => {
    setAddEventDate(dateStr);
  }, []);

  const handleCloseAddEvent = useCallback(() => {
    setAddEventDate(null);
  }, []);

  // Phase 1: scheduling/creating/rescheduling a follow-up NEVER changes
  // relationship status, ownership, list membership or qualification. Those
  // remain explicit relationship actions.

  // Create a polymorphic event (lead follow-up, agent meeting, or buyer
  // follow-up) via the backend, then refresh the calendar so the new day
  // badge/event appears. With a recurrence config the backend materializes a
  // weekly series and the calendar simply refreshes to show its instances.
  // Returns success so the modal can surface a failure message.
  const handleAddEvent = useCallback(
    async (
      leadId: string | null,
      agentId: string | null,
      buyerId: string | null,
      eventTime: string,
      notes: string,
      recurrence: RecurrenceConfig | null = null,
      assignedOperatorId: string | null = null,
      purpose: 'follow_up' | 'appointment' | 'callback' = 'follow_up',
    ): Promise<boolean> => {
      try {
        await apiCreateEvent({
          lead_id: leadId,
          agent_id: agentId,
          buyer_id: buyerId,
          event_time: eventTime,
          notes,
          assigned_operator_id: assignedOperatorId,
          event_purpose: purpose,
          ...(recurrence
            ? {
                recurrence_weekdays: recurrence.weekdays,
                recurrence_times: recurrence.times,
                recurrence_until: recurrence.until,
              }
            : {}),
        });
        setAddEventDate(null);
        reloadCalendar();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add the event.');
        return false;
      }
    },
    [reloadCalendar],
  );

  // Stop a whole recurring follow-up series from a day-modal instance.
  // Confirms first (destructive action contract); every instance is removed
  // from the calendar (moved to trash) and no new ones are scheduled, so the
  // series no longer appears on any day/week/month.
  const handleCancelRecurring = useCallback(
    async (recurrenceId: string) => {
      if (
        !confirm(
          'Stop this recurring follow-up? All occurrences will be removed from the calendar and no new ones will be scheduled.',
        )
      ) {
        return;
      }
      try {
        await apiStopRecurringEvents(recurrenceId);
        reloadCalendar();
      } catch {
        setActionError('Failed to stop the recurring follow-up. Please try again.');
      }
    },
    [reloadCalendar],
  );

  const handleReschedule = useCallback((eventItem: any) => {
    if (contextGeneration !== contextGenerationRef.current) return;
    if (!eventItem || !eventItem.id) return;
    if (!isEventContinuous(String(eventItem.id))) return;
    const authoritative = findAuthorizedEvent(String(eventItem.id));
    if (!authoritative) return;
    // Local getters: event_time is a timezone-naive wall-clock string
    // ("YYYY-MM-DDTHH:MM:00") that the browser parses as local. Prefilling
    // with UTC getters would shift the hour (and sometimes the day) in the
    // reschedule form, then rewrite the event when saved.
    const dt = new Date(authoritative.event_time);
    const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

    setFollowUpInitialDate(dateStr);
    setFollowUpInitialTime(timeStr);
    setFollowUpInitialNotes(authoritative.lead_notes || ''); // Extract notes from the event!
    setFollowUpEventId(authoritative.id);
    setFollowUpContextGeneration(contextGenerationRef.current);
    setFollowUpAgentId(authoritative.agent_id ? String(authoritative.agent_id) : null);
    setFollowUpBuyerId(authoritative.buyer_id ? String(authoritative.buyer_id) : null);
    setFollowUpAssignedOperatorId(authoritative.assigned_operator_id ?? null);
    setFollowUpAssignedOperatorName(authoritative.assigned_operator_name ?? null);
  }, [contextGeneration, findAuthorizedEvent, isEventContinuous]);

  const handleFollowUpSchedule = useCallback(
    async (
      _leadId: string | null,
      _agentId: string | null,
      _buyerId: string | null,
      followUpAt: string,
      notes: string,
      _recurrence: RecurrenceConfig | null = null,
      _assignedOperatorId: string | null = null,
    ) => {
      const generationBefore = contextGenerationRef.current;
      if (contextGeneration !== generationBefore) return;
      const targetEventId = followUpEventId;
      if (
        targetEventId
        && (
          followUpContextGeneration !== generationBefore
          || followUpEventIdRef.current !== targetEventId
          || !isEventContinuous(targetEventId)
        )
      ) {
        return;
      }
      if (targetEventId && !findAuthorizedEvent(targetEventId)) {
        if (followUpEventIdRef.current === targetEventId) clearFollowUpDetail();
        return;
      }
      const scopeBefore = scopeIdentityRef.current;
      const eventTokenBefore = targetEventId ? eventEpochsRef.current.get(targetEventId) : null;
      const eventContinuityPreserved = () => !targetEventId
        || (
          eventTokenBefore != null
          && eventEpochsRef.current.get(targetEventId) === eventTokenBefore
        );
      try {
        if (targetEventId) {
          // Assignee is immutable after creation; rescheduling only moves the
          // time and notes.
          await apiUpdateEvent(targetEventId, { event_time: followUpAt, notes });
        }
      } catch (err) {
        if (
          scopeIdentityRef.current === scopeBefore
          && contextGenerationRef.current === generationBefore
          && eventContinuityPreserved()
        ) {
          setError(err instanceof Error ? err.message : 'Failed to reschedule the follow-up.');
        }
      }
      if (
        !targetEventId
        || (
          followUpEventIdRef.current === targetEventId
          && contextGenerationRef.current === generationBefore
          && eventContinuityPreserved()
        )
      ) {
        clearFollowUpDetail();
      }
      reloadCalendar();
    },
    [
      followUpEventId,
      followUpContextGeneration,
      contextGeneration,
      findAuthorizedEvent,
      isEventContinuous,
      reloadCalendar,
      clearFollowUpDetail,
    ]
  );

  const handleFollowUpClose = useCallback(() => {
    clearFollowUpDetail();
  }, [clearFollowUpDetail]);

  const handleDeleteEvent = useCallback(
    async (eventId: string) => {
      if (contextGeneration !== contextGenerationRef.current) return;
      if (!isEventContinuous(eventId)) return;
      if (!findAuthorizedEvent(eventId)) return;
      if (!confirm('Move this event to trash?')) return;
      try {
        await apiDeleteEvent(eventId);
        // Refresh calendar data
        reloadCalendar();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete the event.');
      }
    },
    [contextGeneration, findAuthorizedEvent, isEventContinuous, reloadCalendar],
  );

  // Explicit lifecycle transition (DIAGRAMS.md 6c): mark a finished meeting
  // 'Completed', a called-off one 'Canceled', or reopen back to 'Pending'.
  // The event stays on the calendar — only its status styling changes.
  const handleSetEventStatus = useCallback(
    async (eventId: string, status: EventStatus) => {
      if (contextGeneration !== contextGenerationRef.current) return;
      if (!isEventContinuous(eventId)) return;
      if (!findAuthorizedEvent(eventId)) return;
      try {
        await apiUpdateEvent(eventId, { status });
        reloadCalendar();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update the event status.');
      }
    },
    [contextGeneration, findAuthorizedEvent, isEventContinuous, reloadCalendar],
  );

  // Phase 4C: appointment completion/no-show requires a brief outcome note or
  // linked evidence and records the conducting employee separately from the
  // completion-recording employee. Returns null on success or an error string.
  const handleCompleteEvent = useCallback(
    async (
      eventId: string,
      status: 'Completed' | 'No Show',
      payload: {
        notes: string;
        conducted_by_operator_id?: string | null;
        completion_evidence_type?: string | null;
        completion_evidence_id?: string | null;
      },
    ): Promise<string | null> => {
      if (
        contextGeneration !== contextGenerationRef.current
        || !isEventContinuous(eventId)
      ) {
        return 'This appointment changed in a newer calendar context.';
      }
      if (!findAuthorizedEvent(eventId)) {
        return 'This appointment is no longer available in the current calendar view.';
      }
      try {
        await apiUpdateEvent(eventId, {
          status,
          notes: payload.notes,
          conducted_by_operator_id: payload.conducted_by_operator_id ?? null,
          completion_evidence_type: payload.completion_evidence_type ?? null,
          completion_evidence_id: payload.completion_evidence_id ?? null,
        });
        reloadCalendar();
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Failed to update the appointment.';
      }
    },
    [contextGeneration, findAuthorizedEvent, isEventContinuous, reloadCalendar],
  );

  const handleOfferSuccess = useCallback((message?: string) => {
    setOfferTarget(null);
    setOfferSuccessMessage(message || 'Offer sent!');
  }, []);

  // Derive the leads for the selected day, filtered against the current live
  // authorization scope as a defensive guard over stale pre-refresh data.
  let selectedDayLeads: CalendarDayItem[] = [];
  if (selectedDayDate && data?.days[selectedDayDate]) {
    selectedDayLeads = data.days[selectedDayDate]
      .filter((item) => isCalendarItemAuthorized(item, authorizationScope));
  }

  return {
    year,
    month,
    data,
    selectedDayDate,
    selectedDayLeads,
    addEventDate,
    followUpEventId,
    followUpAgentId,
    followUpBuyerId,
    followUpInitialDate,
    followUpInitialTime,
    followUpInitialNotes,
    followUpAssignedOperatorId,
    followUpAssignedOperatorName,
    orgOperators,
    currentOperatorId,
    currentUsername,
    viewValue: safeViewValue,
    setViewValue: safeSetViewValue,
    canFilterCalendar,
    calendarViewOptions,
    offerTarget,
    setOfferTarget,
    offerSuccessMessage,
    actionError,
    error,
    onPrevMonth,
    onNextMonth,
    onDayClick,
    onCloseDayModal,
    openDate,
    handleOpenAddEvent,
    handleCloseAddEvent,
    handleAddEvent,
    handleCancelRecurring,
    handleReschedule,
    handleFollowUpSchedule,
    handleFollowUpClose,
    handleDeleteEvent,
    handleSetEventStatus,
    handleCompleteEvent,
    handleOfferSuccess,
    refresh,
  };
}
