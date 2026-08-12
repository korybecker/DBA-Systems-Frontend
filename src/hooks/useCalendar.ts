/**
 * frontend/src/hooks/useCalendar.ts
 *
 * All state, side effects, and API interactions for the Calendar page:
 * month navigation, day-modal selection, event creation/rescheduling/
 * deletion, and the send-offer modal flow.
 */

import { useState, useEffect, useCallback } from 'preact/hooks';
import {
  apiGetCalendar,
  apiUpdateEvent,
  apiDeleteEvent,
  apiCreateEvent,
  apiGetLeads,
  apiGetAgents,
} from '../api/client';
import type { CalendarResponse, CalendarDayItem, EventStatus, Lead, Agent } from '../lib/types';

export function useCalendar() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);

  // ── Add Event modal state (create a new lead/agent event from the page) ──
  const [addEventDate, setAddEventDate] = useState<string | null>(null);
  const [leadOptions, setLeadOptions] = useState<Lead[]>([]);
  const [agentOptions, setAgentOptions] = useState<Agent[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);

  const [followUpEventId, setFollowUpEventId] = useState<string | null>(null);
  const [followUpInitialDate, setFollowUpInitialDate] = useState('');
  const [followUpInitialTime, setFollowUpInitialTime] = useState('');
  const [followUpInitialNotes, setFollowUpInitialNotes] = useState('');

  // ── Offer modal state (send draft/official offer straight from a day event) ──
  const [offerTarget, setOfferTarget] = useState<CalendarDayItem | null>(null);
  const [offerSuccessMessage, setOfferSuccessMessage] = useState<string | null>(null);

  // Auto-dismiss the offer success toast
  useEffect(() => {
    if (!offerSuccessMessage) return;
    const t = window.setTimeout(() => setOfferSuccessMessage(null), 6000);
    return () => clearTimeout(t);
  }, [offerSuccessMessage]);

  // Fetch calendar data whenever year/month changes
  useEffect(() => {
    let cancelled = false;
    apiGetCalendar(year, month)
      .then((res) => {
        if (!cancelled) {
          setData(res);
        }
      })
      .catch(() => {
        // Silently handle fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [year, month]);

  // Load lead/agent owner options each time the Add Event modal opens
  // (events are polymorphic — exactly one owner is required).
  useEffect(() => {
    if (!addEventDate) return;
    let cancelled = false;
    setIsLoadingOptions(true);
    Promise.all([
      apiGetLeads(100).then((r) => r.items ?? []).catch(() => []),
      apiGetAgents({ per_page: 100 }).then((r) => r.items ?? []).catch(() => []),
    ]).then(([leads, agents]) => {
      if (!cancelled) {
        setLeadOptions(leads);
        setAgentOptions(agents);
        setIsLoadingOptions(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [addEventDate]);

  const refresh = useCallback(() => {
    apiGetCalendar(year, month).then(setData).catch(() => {});
  }, [year, month]);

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

  // Create a polymorphic event (lead follow-up or agent meeting) via the
  // backend, then refresh the calendar so the new day badge/event appears.
  // Returns success so the modal can surface a failure message.
  const handleAddEvent = useCallback(
    async (leadId: string | null, agentId: string | null, eventTime: string, notes: string): Promise<boolean> => {
      try {
        await apiCreateEvent({ lead_id: leadId, agent_id: agentId, event_time: eventTime, notes });
        setAddEventDate(null);
        apiGetCalendar(year, month).then(setData);
        return true;
      } catch {
        return false;
      }
    },
    [year, month],
  );

  const handleReschedule = useCallback((eventItem: any) => {
    const dt = new Date(eventItem.event_time);
    const dateStr = dt.toISOString().slice(0, 10);
    const timeStr = `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;

    setFollowUpInitialDate(dateStr);
    setFollowUpInitialTime(timeStr);
    setFollowUpInitialNotes(eventItem.lead_notes || ''); // Extract notes from the event!
    setFollowUpEventId(eventItem.id);
  }, []);

  const handleFollowUpSchedule = useCallback(
    async (_leadId: string | null, _agentId: string | null, followUpAt: string, notes: string) => {
      try {
        if (followUpEventId) {
          // Send PATCH request to update the event time AND notes
          await apiUpdateEvent(followUpEventId, { event_time: followUpAt, notes });
        }
      } catch {
        // Handle error silently
      }
      setFollowUpEventId(null);
      apiGetCalendar(year, month).then(setData);
    },
    [year, month, followUpEventId],
  );

  const handleFollowUpClose = useCallback(() => {
    setFollowUpEventId(null);
  }, []);

  const handleDeleteEvent = useCallback(
    async (eventId: string) => {
      if (!confirm('Move this event to trash?')) return;
      try {
        await apiDeleteEvent(eventId);
        // Refresh calendar data
        apiGetCalendar(year, month).then(setData);
      } catch {
        // Handle silent
      }
    },
    [year, month],
  );

  // Explicit lifecycle transition (DIAGRAMS.md 6c): mark a finished meeting
  // 'Completed', a called-off one 'Canceled', or reopen back to 'Pending'.
  // The event stays on the calendar — only its status styling changes.
  const handleSetEventStatus = useCallback(
    async (eventId: string, status: EventStatus) => {
      try {
        await apiUpdateEvent(eventId, { status });
        apiGetCalendar(year, month).then(setData);
      } catch {
        // Handle silent
      }
    },
    [year, month],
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
    leadOptions,
    agentOptions,
    isLoadingOptions,
    followUpEventId,
    followUpInitialDate,
    followUpInitialTime,
    followUpInitialNotes,
    offerTarget,
    setOfferTarget,
    offerSuccessMessage,
    onPrevMonth,
    onNextMonth,
    onDayClick,
    onCloseDayModal,
    handleOpenAddEvent,
    handleCloseAddEvent,
    handleAddEvent,
    handleReschedule,
    handleFollowUpSchedule,
    handleFollowUpClose,
    handleDeleteEvent,
    handleSetEventStatus,
    handleOfferSuccess,
    refresh,
  };
}
