/**
 * frontend/src/components/presenters/FollowUpModal.tsx
 *
 * DaisyUI modal for scheduling a follow-up on a lead or agent.
 * Features real-time day agenda fetching and 30-minute conflict detection.
 */

import { useState, useEffect, useRef } from 'preact/hooks';
import { getToken } from '../../lib/auth';

export interface FollowUpModalProps {
  isOpen: boolean;
  leadId: string | null;
  agentId?: string | null;
  initialDate?: string;
  initialTime?: string;
  initialNotes?: string;
  onClose: () => void;
  onSchedule: (leadId: string | null, agentId: string | null, datetime: string, notes: string) => void;
}

interface ExistingEvent {
  id: string;
  event_time: string;
  notes: string;
}

export function FollowUpModal(props: FollowUpModalProps) {
  const { isOpen, leadId, agentId, initialDate = '', initialTime = '', initialNotes = '', onClose, onSchedule } = props;

  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [notes, setNotes] = useState(initialNotes);

  // Real-time conflict & agenda state
  const [dayEvents, setDayEvents] = useState<ExistingEvent[]>([]);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [isLoadingAgenda, setIsLoadingAgenda] = useState(false);

  const dateValRef = useRef(initialDate);
  const timeValRef = useRef(initialTime);
  const notesValRef = useRef(initialNotes);

  useEffect(() => {
    setDate(initialDate);
    setTime(initialTime);
    setNotes(initialNotes);
    dateValRef.current = initialDate;
    timeValRef.current = initialTime;
    notesValRef.current = initialNotes;
    setConflictWarning(null);
  }, [isOpen, initialDate, initialTime, initialNotes]);

  // 1. Fetch agenda for selected date
  useEffect(() => {
    if (!isOpen || !date) {
      setDayEvents([]);
      return;
    }

    const fetchDayAgenda = async () => {
      setIsLoadingAgenda(true);
      try {
        const token = getToken();
        const res = await fetch(`/api/events?date=${encodeURIComponent(date)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setDayEvents(data.items || []);
        }
      } catch (e) {
        console.error('Failed to fetch day agenda:', e);
      } finally {
        setIsLoadingAgenda(false);
      }
    };

    fetchDayAgenda();
  }, [isOpen, date]);

  // 2. Evaluate 30-minute proximity conflicts
  useEffect(() => {
    if (!time || dayEvents.length === 0) {
      setConflictWarning(null);
      return;
    }

    const [selectedHours, selectedMins] = time.split(':').map(Number);
    const selectedTotalMins = selectedHours * 60 + selectedMins;

    let conflict: ExistingEvent | null = null;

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
        `⚠️ Scheduling Conflict: An event ("${conflict.notes || 'Scheduled Call'}") is set for ${conflictTimeStr} (within 30 mins).`
      );
    } else {
      setConflictWarning(null);
    }
  }, [time, dayEvents]);

  if (!isOpen || (!leadId && !agentId)) {
    return null;
  }

  const handleConfirm = () => {
    const finalDate = dateValRef.current;
    const finalTime = timeValRef.current;
    const finalNotes = notesValRef.current;
    const followUpAt = finalDate && finalTime ? `${finalDate}T${finalTime}:00` : '';
    if (followUpAt) {
      onSchedule(leadId || null, agentId || null, followUpAt, finalNotes);
    }
  };

  return (
    <div class="modal modal-open" data-testid="follow-up-modal">
      <div class="modal-box max-w-2xl">
        <h3 class="font-bold text-lg mb-4">Schedule Follow-up</h3>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Left Column: Inputs */}
          <div>
            <div class="form-control mb-3">
              <label class="label">
                <span class="label-text font-semibold">Date</span>
              </label>
              <input
                type="date"
                class="input input-bordered w-full"
                data-testid="follow-up-date-input"
                value={date}
                onInput={(e: any) => {
                  dateValRef.current = e.currentTarget.value;
                  setDate(e.currentTarget.value);
                }}
              />
            </div>

            <div class="form-control mb-3">
              <label class="label">
                <span class="label-text font-semibold">Time</span>
              </label>
              <input
                type="time"
                class="input input-bordered w-full"
                data-testid="follow-up-time-input"
                value={time}
                onInput={(e: any) => {
                  timeValRef.current = e.currentTarget.value;
                  setTime(e.currentTarget.value);
                }}
              />
            </div>

            <div class="form-control mb-4">
              <label class="label">
                <span class="label-text font-semibold">Notes</span>
              </label>
              <textarea
                class="textarea textarea-bordered w-full"
                rows={3}
                data-testid="follow-up-notes-textarea"
                value={notes}
                onInput={(e: any) => {
                  notesValRef.current = e.currentTarget.value;
                  setNotes(e.currentTarget.value);
                }}
              />
            </div>
          </div>

          {/* Right Column: Day's Agenda Sidebar */}
          <div class="bg-base-200 p-3 rounded-lg flex flex-col justify-between min-h-[220px]">
            <div>
              <h4 class="font-bold text-sm mb-2 text-base-content/80">
                📅 Agenda for {date || 'Selected Date'}
              </h4>

              {isLoadingAgenda ? (
                <div class="flex justify-center py-6">
                  <span class="loading loading-spinner loading-sm"></span>
                </div>
              ) : dayEvents.length === 0 ? (
                <p class="text-xs text-base-content/50 py-4 text-center">
                  {date ? 'No existing events for this day.' : 'Select a date to view agenda.'}
                </p>
              ) : (
                <ul class="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {dayEvents.map((ev) => {
                    const timeOnly = ev.event_time.split('T')[1]?.substring(0, 5) || '';
                    return (
                      <li key={ev.id} class="bg-base-100 p-2 rounded border border-base-300 text-xs">
                        <span class="font-bold text-primary mr-2">{timeOnly}</span>
                        <span class="text-base-content/80">{ev.notes || 'Follow-up'}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Clear Slot Indicator */}
            {time && !conflictWarning && date && (
              <div class="mt-2 text-xs font-semibold text-success flex items-center gap-1 bg-success/10 p-2 rounded">
                <span>✅ Time slot is open.</span>
              </div>
            )}
          </div>
        </div>

        {/* Conflict Warning Banner */}
        {conflictWarning && (
          <div class="alert alert-warning text-xs mt-3 py-2 font-semibold">
            <span>{conflictWarning}</span>
          </div>
        )}

        <div class="modal-action mt-4">
          <button
            class="btn btn-ghost"
            data-testid="follow-up-cancel-btn"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            class="btn btn-primary"
            data-testid="follow-up-confirm-btn"
            onClick={handleConfirm}
          >
            Confirm & Schedule
          </button>
        </div>
      </div>
    </div>
  );
}