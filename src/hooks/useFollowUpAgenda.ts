/**
 * frontend/src/hooks/useFollowUpAgenda.ts
 *
 * Day-agenda loading and 30-minute conflict detection for the
 * FollowUpModal. Fetches existing events for the selected date and
 * derives a human-readable conflict warning for the selected time.
 */

import { useState, useEffect } from 'preact/hooks';
import { apiGetEventsByDate, type EventRecord } from '../api/client';

export interface UseFollowUpAgendaResult {
  dayEvents: EventRecord[];
  conflictWarning: string | null;
  isLoadingAgenda: boolean;
}

export function useFollowUpAgenda(isOpen: boolean, date: string, time: string): UseFollowUpAgendaResult {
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

  // 2. Evaluate 30-minute proximity conflicts
  useEffect(() => {
    if (!time || dayEvents.length === 0) {
      setConflictWarning(null);
      return;
    }

    const [selectedHours, selectedMins] = time.split(':').map(Number);
    const selectedTotalMins = selectedHours * 60 + selectedMins;

    let conflict: EventRecord | null = null;

    for (const event of dayEvents) {
      // Parse ISO timestamp time portion (HH:MM)
      const eventTimeStr = event.event_time.split('T')[1];
      if (!eventTimeStr) continue;

      const [eHours, eMins] = eventTimeStr.split(':').map(Number);
      const eventTotalMins = eHours * 60 + eMins;

      // Check if within 30-minute buffer
      if (Math.abs(selectedTotalMins - eventTotalMins) < 30) {
        conflict = event;
        break;
      }
    }

    if (conflict) {
      const conflictTimeStr = conflict.event_time.split('T')[1]?.substring(0, 5) || '';
      setConflictWarning(
        `⚠️ Scheduling Conflict: An event ("${conflict.notes || 'Scheduled Call'}") is set for ${conflictTimeStr} (within 30 mins).`,
      );
    } else {
      setConflictWarning(null);
    }
  }, [time, dayEvents]);

  return { dayEvents, conflictWarning, isLoadingAgenda };
}
