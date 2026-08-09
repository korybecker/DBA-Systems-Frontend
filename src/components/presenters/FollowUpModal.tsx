/**
 * frontend/src/components/presenters/FollowUpModal.tsx
 *
 * DaisyUI modal for scheduling a follow-up on a lead or agent.
 * Real-time day agenda fetching and 30-minute conflict detection live in
 * hooks/useFollowUpAgenda.ts — this component owns only the form inputs.
 * Built on the unified ui/ design-system primitives.
 */

import { useState, useEffect, useRef } from 'preact/hooks';
import { useFollowUpAgenda } from '../../hooks/useFollowUpAgenda';
import { Alert, Button, FormField, Modal, Spinner, TextArea, TextInput } from '../ui';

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

export function FollowUpModal(props: FollowUpModalProps) {
  const { isOpen, leadId, agentId, initialDate = '', initialTime = '', initialNotes = '', onClose, onSchedule } = props;

  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [notes, setNotes] = useState(initialNotes);

  // Real-time conflict & agenda state (fetch + derivation in the hook)
  const { dayEvents, conflictWarning, isLoadingAgenda } = useFollowUpAgenda(isOpen, date, time);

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
  }, [isOpen, initialDate, initialTime, initialNotes]);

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
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Schedule Follow-up"
      maxWidth="2xl"
      testId="follow-up-modal"
      actionsClassName="mt-4"
      actions={
        <>
          <Button
            variant="ghost"
            data-testid="follow-up-cancel-btn"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            data-testid="follow-up-confirm-btn"
            onClick={handleConfirm}
          >
            Confirm & Schedule
          </Button>
        </>
      }
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Column: Inputs */}
        <div>
          <FormField label="Date" className="mb-3">
            <TextInput
              type="date"
              data-testid="follow-up-date-input"
              value={date}
              onInput={(e: any) => {
                dateValRef.current = e.currentTarget.value;
                setDate(e.currentTarget.value);
              }}
            />
          </FormField>

          <FormField label="Time" className="mb-3">
            <TextInput
              type="time"
              data-testid="follow-up-time-input"
              value={time}
              onInput={(e: any) => {
                timeValRef.current = e.currentTarget.value;
                setTime(e.currentTarget.value);
              }}
            />
          </FormField>

          <FormField label="Notes" className="mb-4">
            <TextArea
              rows={3}
              data-testid="follow-up-notes-textarea"
              value={notes}
              onInput={(e: any) => {
                notesValRef.current = e.currentTarget.value;
                setNotes(e.currentTarget.value);
              }}
            />
          </FormField>
        </div>

        {/* Right Column: Day's Agenda Sidebar */}
        <div class="bg-base-200 p-3 rounded-lg flex flex-col justify-between min-h-[220px]">
          <div>
            <h4 class="font-bold text-sm mb-2 text-base-content/80">
              📅 Agenda for {date || 'Selected Date'}
            </h4>

            {isLoadingAgenda ? (
              <div class="flex justify-center py-6">
                <Spinner size="sm" />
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
        <Alert variant="warning" icon={false} className="text-xs mt-3 py-2 font-semibold">
          {conflictWarning}
        </Alert>
      )}
    </Modal>
  );
}
