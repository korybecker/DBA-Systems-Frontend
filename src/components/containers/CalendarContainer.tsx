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
import { OfferModal } from '../presenters/OfferModal';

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
          onSendOffer={setOfferTarget}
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

      {/* Send Offer straight from a calendar event. Lead events resolve the
          lead directly (prospects flow); agent events pass the agent id and
          use the backend's agents flow (find-or-create lead from the agent
          record). Identity fields prefill from the event's joined data and
          remain manually editable in the modal. */}
      <OfferModal
        isOpen={offerTarget !== null}
        prospectOrLeadId={
          offerTarget
            ? (offerTarget.agent_id != null
                ? offerTarget.agent_id
                : offerTarget.lead_id || undefined)
            : undefined
        }
        dialerSource={offerTarget?.agent_id != null ? 'agents' : 'prospects'}
        defaultEmail={offerTarget?.owner_email || ''}
        defaultSellerName={offerTarget?.owner_name || ''}
        defaultAgentName={offerTarget?.agent_name || ''}
        defaultAgentEmail={offerTarget?.agent_email || ''}
        onClose={() => setOfferTarget(null)}
        onSuccess={(message) => {
          setOfferTarget(null);
          setOfferSuccessMessage(message || 'Offer sent!');
        }}
      />

      {/* Offer success toast */}
      {offerSuccessMessage && (
        <div class="toast toast-bottom toast-end z-50">
          <div class="alert alert-success shadow-lg">
            <span>{offerSuccessMessage}</span>
          </div>
        </div>
      )}
    </div>
  );
}
