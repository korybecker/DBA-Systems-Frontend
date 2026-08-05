/**
 * frontend/src/components/presenters/FollowUpModal.tsx
 *
 * DaisyUI modal for scheduling a follow-up on a lead.
 * Contains date, time, and notes inputs with Confirm/Cancel actions.
 */

import { useState, useEffect, useRef } from 'preact/hooks';

export interface FollowUpModalProps {
  isOpen: boolean;
  leadId: string | null;
  agentId?: string | null;
  initialDate?: string;
  initialTime?: string;
  initialNotes?: string; // NEW
  onClose: () => void;
  onSchedule: (leadId: string | null, agentId: string | null, datetime: string, notes: string) => void;
}

export function FollowUpModal(props: FollowUpModalProps) {
  const { isOpen, leadId, agentId, initialDate = '', initialTime = '', initialNotes = '', onClose, onSchedule } = props;

  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [notes, setNotes] = useState(initialNotes);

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

  // Reset form fields when modal opens/closes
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

  const handleCancel = () => {
    onClose();
  };

  return (
    <div class="modal modal-open" data-testid="follow-up-modal">
      <div class="modal-box">
        <h3 class="font-bold text-lg mb-4">Schedule Follow-up</h3>

        <div class="form-control mb-3">
          <label class="label">
            <span class="label-text">Date</span>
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
            <span class="label-text">Time</span>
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

        <div class="form-control mb-6">
          <label class="label">
            <span class="label-text">Notes</span>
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

        <div class="modal-action">
          <button
            class="btn btn-ghost"
            data-testid="follow-up-cancel-btn"
            onClick={handleCancel}
          >
            Cancel
          </button>
          <button
            class="btn btn-primary"
            data-testid="follow-up-confirm-btn"
            onClick={handleConfirm}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}
