/**
 * frontend/src/hooks/useCalendar.ts
 *
 * All state, side effects, and API interactions for the Calendar page:
 * month navigation, day-modal selection, event creation/rescheduling/
 * deletion, and the send-offer modal flow.
 */

import { useState, useEffect, useCallback, useMemo } from 'preact/hooks';
import {
  apiGetAgent,
  apiGetBuyer,
  apiGetCalendar,
  apiUpdateEvent,
  apiDeleteEvent,
  apiCreateEvent,
  apiStopRecurringEvents,
  apiUpdateAgent,
  apiMoveBuyer,
  BUYER_NURTURE_LIST_ID,
} from '../api/client';
import type { CalendarResponse, CalendarDayItem, EventStatus } from '../lib/types';
import type { RecurrenceConfig } from '../lib/recurrence';
import { isAgentInActiveDeals, isBuyerInActiveDeals } from '../lib/campaignLists';
import { authState } from '../lib/auth';
import { useOrgOperators } from './useOrgOperators';

export interface CalendarViewOption {
  value: string;
  label: string;
}

export function useCalendar() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);

  // ── Appointment visibility filter (admin/manager) ───────────────
  // Default view is always the caller's own appointments (server-side:
  // assigned to me or created by me, plus legacy unassigned rows). Admins may
  // select any org operator or toggle All appointments; managers may select a
  // direct report or toggle All team appointments. The backend enforces scope.
  const profile = authState.value.profile;
  const currentOperatorId = profile?.id ?? null;
  const currentUsername = profile?.username ?? authState.value.username ?? null;
  const { operators: orgOperators } = useOrgOperators();
  const [viewValue, setViewValue] = useState<string>('mine');
  const canFilterCalendar = profile?.role === 'admin' || profile?.role === 'manager';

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

  // If a selected member disappears from the directory, fall back to own view.
  useEffect(() => {
    if (
      viewValue !== 'mine' &&
      viewValue !== 'all' &&
      !calendarViewOptions.some((option) => option.value === viewValue)
    ) {
      setViewValue('mine');
    }
  }, [calendarViewOptions, viewValue]);

  // ── Add Event modal state (create a new lead/agent/buyer event) ──
  const [addEventDate, setAddEventDate] = useState<string | null>(null);

  const [followUpEventId, setFollowUpEventId] = useState<string | null>(null);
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

  // Fetch calendar data whenever year/month/visibility filter changes
  const fetchCalendar = useCallback(() => {
    if (viewValue === 'all') return apiGetCalendar(year, month, { scope: 'all' });
    if (viewValue.startsWith('member:')) {
      return apiGetCalendar(year, month, { assigneeId: viewValue.slice('member:'.length) });
    }
    return apiGetCalendar(year, month);
  }, [year, month, viewValue]);

  useEffect(() => {
    let cancelled = false;
    fetchCalendar()
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load the calendar');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchCalendar]);

  const reloadCalendar = useCallback(() => {
    fetchCalendar()
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to refresh the calendar'),
      );
  }, [fetchCalendar]);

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

  const handleOpenAddEvent = useCallback((dateStr: string) => {
    setAddEventDate(dateStr);
  }, []);

  const handleCloseAddEvent = useCallback(() => {
    setAddEventDate(null);
  }, []);

  // Scheduling an agent follow-up means the partner owns the next touch, so
  // the agent belongs in Nurture. Best-effort: the event itself is the primary
  // action and a status-move failure must not report the event as unscheduled.
  const parkAgentInNurture = useCallback(async (agentId: string) => {
    try {
      // Global Active Deals rule: scheduling a follow-up must not demote an
      // agent that is already in Active Deals. Fetch the current placement
      // because calendar events only carry the agent id.
      const agent = await apiGetAgent(agentId);
      if (isAgentInActiveDeals(agent)) return;
      await apiUpdateAgent(agentId, {
        connection_status: 'Nurture',
        list_id: 'agent-nurture-list',
        last_contacted_at: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Failed to move agent to Nurture after scheduling a follow-up:', err);
    }
  }, []);

  // Buyer follow-up equivalent of parkAgentInNurture: the buyer belongs in
  // Nurture unless already in Active Deals. Best-effort for the same reason.
  const parkBuyerInNurture = useCallback(async (buyerId: string) => {
    try {
      const buyer = await apiGetBuyer(buyerId);
      if (isBuyerInActiveDeals(buyer)) return;
      await apiMoveBuyer(buyerId, BUYER_NURTURE_LIST_ID);
    } catch (err) {
      console.error('Failed to move buyer to Nurture after scheduling a follow-up:', err);
    }
  }, []);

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
    ): Promise<boolean> => {
      try {
        await apiCreateEvent({
          lead_id: leadId,
          agent_id: agentId,
          buyer_id: buyerId,
          event_time: eventTime,
          notes,
          assigned_operator_id: assignedOperatorId,
          ...(recurrence
            ? {
                recurrence_weekdays: recurrence.weekdays,
                recurrence_times: recurrence.times,
                recurrence_until: recurrence.until,
              }
            : {}),
        });
        if (agentId) await parkAgentInNurture(agentId);
        if (buyerId) await parkBuyerInNurture(buyerId);
        setAddEventDate(null);
        reloadCalendar();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add the event.');
        return false;
      }
    },
    [parkAgentInNurture, parkBuyerInNurture, reloadCalendar],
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
    // Local getters: event_time is a timezone-naive wall-clock string
    // ("YYYY-MM-DDTHH:MM:00") that the browser parses as local. Prefilling
    // with UTC getters would shift the hour (and sometimes the day) in the
    // reschedule form, then rewrite the event when saved.
    const dt = new Date(eventItem.event_time);
    const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

    setFollowUpInitialDate(dateStr);
    setFollowUpInitialTime(timeStr);
    setFollowUpInitialNotes(eventItem.lead_notes || ''); // Extract notes from the event!
    setFollowUpEventId(eventItem.id);
    setFollowUpAgentId(eventItem.agent_id ? String(eventItem.agent_id) : null);
    setFollowUpBuyerId(eventItem.buyer_id ? String(eventItem.buyer_id) : null);
    setFollowUpAssignedOperatorId(eventItem.assigned_operator_id ?? null);
    setFollowUpAssignedOperatorName(eventItem.assigned_operator_name ?? null);
  }, []);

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
      try {
        if (followUpEventId) {
          // Assignee is immutable after creation; rescheduling only moves the
          // time and notes.
          await apiUpdateEvent(followUpEventId, { event_time: followUpAt, notes });
          // Rescheduling is still a partner-owned follow-up; make sure the
          // owner is in Nurture even if the original event predates the move.
          if (followUpAgentId) await parkAgentInNurture(followUpAgentId);
          if (followUpBuyerId) await parkBuyerInNurture(followUpBuyerId);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reschedule the follow-up.');
      }
      setFollowUpEventId(null);
      setFollowUpAgentId(null);
      setFollowUpBuyerId(null);
      setFollowUpAssignedOperatorId(null);
      setFollowUpAssignedOperatorName(null);
      reloadCalendar();
    },
    [followUpEventId, followUpAgentId, followUpBuyerId, parkAgentInNurture, parkBuyerInNurture, reloadCalendar],
  );

  const handleFollowUpClose = useCallback(() => {
    setFollowUpEventId(null);
    setFollowUpAgentId(null);
    setFollowUpBuyerId(null);
    setFollowUpAssignedOperatorId(null);
    setFollowUpAssignedOperatorName(null);
  }, []);

  const handleDeleteEvent = useCallback(
    async (eventId: string) => {
      if (!confirm('Move this event to trash?')) return;
      try {
        await apiDeleteEvent(eventId);
        // Refresh calendar data
        reloadCalendar();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete the event.');
      }
    },
    [reloadCalendar],
  );

  // Explicit lifecycle transition (DIAGRAMS.md 6c): mark a finished meeting
  // 'Completed', a called-off one 'Canceled', or reopen back to 'Pending'.
  // The event stays on the calendar — only its status styling changes.
  const handleSetEventStatus = useCallback(
    async (eventId: string, status: EventStatus) => {
      try {
        await apiUpdateEvent(eventId, { status });
        reloadCalendar();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update the event status.');
      }
    },
    [reloadCalendar],
  );

  const handleOfferSuccess = useCallback((message?: string) => {
    setOfferTarget(null);
    setOfferSuccessMessage(message || 'Offer sent!');
  }, []);

  // Derive the leads for the selected day
  let selectedDayLeads: CalendarDayItem[] = [];
  if (selectedDayDate && data?.days[selectedDayDate]) {
    selectedDayLeads = data.days[selectedDayDate];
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
    viewValue,
    setViewValue,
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
    handleOpenAddEvent,
    handleCloseAddEvent,
    handleAddEvent,
    handleCancelRecurring,
    handleReschedule,
    handleFollowUpSchedule,
    handleFollowUpClose,
    handleDeleteEvent,
    handleSetEventStatus,
    handleOfferSuccess,
    refresh,
  };
}
