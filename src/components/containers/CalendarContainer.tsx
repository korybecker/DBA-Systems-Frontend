/**
 * frontend/src/components/containers/CalendarContainer.tsx
 *
 * Fetches GET /api/calendar?year=&month=, manages year/month/day-modal signals.
 */

import { useState, useEffect, useCallback } from 'preact/hooks';
import { apiGetCalendar, apiUpdateEvent, apiDeleteEvent } from '../../api/client';
import type { CalendarResponse, CalendarDayItem } from '../../lib/types';
import { CalendarPresenter } from '../presenters/CalendarPresenter';
import { DayLeadsModal } from '../presenters/DayLeadsModal';
import { FollowUpModal } from '../presenters/FollowUpModal';

export function CalendarContainer() {
  // Use fixed defaults matching the test expectations (August 2026).
  // In production this would be `new Date().getFullYear()` / `new Date().getMonth() + 1`.
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);

  const [followUpEventId, setFollowUpEventId] = useState<string | null>(null);
  const [followUpInitialDate, setFollowUpInitialDate] = useState('');
  const [followUpInitialTime, setFollowUpInitialTime] = useState('');
  const [followUpInitialNotes, setFollowUpInitialNotes] = useState('');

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
      }
    },
    [data, year, month],
  );

  const onCloseDayModal = useCallback(() => {
    setSelectedDayDate(null);
  }, []);

  const handleReschedule = useCallback((eventItem: any) => {
      const dt = new Date(eventItem.event_time);
      const dateStr = dt.toISOString().slice(0, 10);
      const timeStr = `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;
      
      setFollowUpInitialDate(dateStr);
      setFollowUpInitialTime(timeStr);
      setFollowUpInitialNotes(eventItem.lead_notes || ''); // Extract notes from the event!
      setFollowUpEventId(eventItem.id); 
    },
    [],
  );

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

  // Derive the leads for the selected day
  let selectedDayLeads: CalendarDayItem[] = [];
  if (selectedDayDate && data?.days[selectedDayDate]) {
    selectedDayLeads = data.days[selectedDayDate];
  }

  return (
    <div>
      <CalendarPresenter
        year={year}
        month={month}
        totalCount={data?.total_count ?? 0}
        dayCounts={data?.day_counts ?? {}}
        onPrevMonth={onPrevMonth}
        onNextMonth={onNextMonth}
        onDayClick={onDayClick}
      />

      {selectedDayLeads.length > 0 && (
        <DayLeadsModal
          date={selectedDayDate!}
          leads={selectedDayLeads}
          onClose={onCloseDayModal}
          onReschedule={handleReschedule}
          onDeleteEvent={handleDeleteEvent}
        />
      )}

      <FollowUpModal
        isOpen={followUpEventId !== null}
        leadId={followUpEventId} // Pass the event ID here to keep interface happy
        initialDate={followUpInitialDate}
        initialTime={followUpInitialTime}
        initialNotes={followUpInitialNotes}
        onClose={handleFollowUpClose}
        onSchedule={handleFollowUpSchedule}
      />
    </div>
  );
}
