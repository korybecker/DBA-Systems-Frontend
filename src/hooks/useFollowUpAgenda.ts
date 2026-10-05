/**
 * frontend/src/hooks/useFollowUpAgenda.ts
 *
 * Day-agenda loading and 30-minute conflict detection for the
 * FollowUpModal. Fetches existing events for the selected date and
 * derives a human-readable conflict warning for the selected time.
 */

import { useState, useEffect } from 'preact/hooks';
import { apiGetEventsByDate, type EventRecord } from '../api/client';
import { formatTime } from '../lib/format';

export interface UseFollowUpAgendaResult {
  dayEvents: EventRecord[];
  conflictWarning: string | null;
  isLoadingAgenda: boolean;
}

/** Minutes-from-midnight for a timezone-naive or ISO event_time, in local tz. */
function eventMinutesLocal(iso: string): number | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.getHours() * 60 + dt.getMinutes();
}

export function useFollowUpAgenda(
  isOpen: boolean,
  date: string,
  time: string,
  excludeEventId: string | null = null,
): UseFollowUpAgendaResult {
  const [dayEvents, setDayEvents] = useState<EventRecord[]>([]);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [isLoadingAgenda, setIsLoadingAgenda] = useState(false);

  // 1. Fetch agenda for selected date
  useEffect(() => {
    if (!isOpen || !date) {
      setDayEvents([]);
      return;
    }

    let cancelled = false;

    const fetchDayAgenda = async () => {
      setIsLoadingAgenda(true);
      try {
        const data = await apiGetEventsByDate(date);
        if (!cancelled) setDayEvents(data.items || []);
      } catch (e) {
        console.error('Failed to fetch day agenda:', e);
      } finally {
        if (!cancelled) setIsLoadingAgenda(false);
      }
    };

    fetchDayAgenda();
    return () => {
      cancelled = true;
    };
  }, [isOpen, date]);

  // 2. Evaluate 30-minute proximity conflicts (local wall-clock minutes)
  useEffect(() => {
    if (!time || dayEvents.length === 0) {
      setConflictWarning(null);
      return;
    }

    const [selectedHours, selectedMins] = time.split(':').map(Number);
    const selectedTotalMins = selectedHours * 60 + selectedMins;

    let conflict: EventRecord | null = null;

    for (const event of dayEvents) {
      // Rescheduling an existing event must not flag that same event as a
      // conflict with itself (its current time is still on the agenda).
      if (excludeEventId && event.id === excludeEventId) continue;

      const eventTotalMins = eventMinutesLocal(event.event_time);
      if (eventTotalMins === null) continue;

      // Check if within 30-minute buffer
      if (Math.abs(selectedTotalMins - eventTotalMins) < 30) {
        conflict = event;
        break;
      }
    }

    if (conflict) {
      setConflictWarning(
        `⚠️ Scheduling Conflict: An event ("${conflict.notes || 'Scheduled Call'}") is set for ${formatTime(conflict.event_time)} (within 30 mins).`,
      );
    } else {
      setConflictWarning(null);
    }
  }, [time, dayEvents, excludeEventId]);

  return { dayEvents, conflictWarning, isLoadingAgenda };
}
