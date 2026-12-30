/**
 * frontend/src/components/presenters/EventCompletionModal.tsx
 *
 * Phase 4C appointment outcome modal. Marking an appointment Completed or No
 * Show requires a brief outcome note or linked evidence. The conducting
 * employee is recorded separately from the completion-recording employee
 * (the signed-in caller); the backend enforces authorization and evidence.
 */

import { useEffect, useState } from 'preact/hooks';
import { Alert, Button, FormField, Modal, SelectInput, TextArea, TextInput } from '../ui';
import type { CalendarDayItem } from '../../lib/types';
import type { OrgOperator } from '../../api/client';

export interface EventCompletionModalProps {
  item: CalendarDayItem | null;
  status: 'Completed' | 'No Show';
  assignees: OrgOperator[];
  defaultConductorId?: string | null;
  saving: boolean;
  error: string | null;
  /** Phase 5C: offer contextual handoff initiation after a completed lead appointment. */
  allowHandoffAfterComplete?: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    notes: string;
    conducted_by_operator_id: string | null;
    completion_evidence_type: string | null;
    completion_evidence_id: string | null;
    open_handoff_after?: boolean;
  }) => void;
}

export function EventCompletionModal(props: EventCompletionModalProps) {
  const { item, status } = props;
  const [notes, setNotes] = useState('');
  const [conductorId, setConductorId] = useState('');
  const [evidenceType, setEvidenceType] = useState('');
  const [evidenceId, setEvidenceId] = useState('');
  const [openHandoffAfter, setOpenHandoffAfter] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setNotes('');
    setConductorId(item.conducted_by_operator_id || item.assigned_operator_id || props.defaultConductorId || '');
    setEvidenceType(item.completion_evidence_type || '');
    setEvidenceId(item.completion_evidence_id || '');
    setOpenHandoffAfter(false);
    setLocalError(null);
  }, [item?.id, status, props.defaultConductorId]);

  if (!item) return null;

  const submit = () => {
    setLocalError(null);
    const trimmedNote = notes.trim();
    const hasEvidence = Boolean(evidenceType.trim() && evidenceId.trim());
    if (!trimmedNote && !hasEvidence) {
      setLocalError('Add a brief outcome note or provide linked evidence before continuing.');
      return;
    }
    if (evidenceType.trim() && !evidenceId.trim()) {
      setLocalError('Enter the linked evidence reference or clear the evidence type.');
      return;
    }
    props.onConfirm({
      notes: trimmedNote,
      conducted_by_operator_id: conductorId || null,
      completion_evidence_type: evidenceType.trim() || null,
      completion_evidence_id: evidenceId.trim() || null,
      open_handoff_after: openHandoffAfter,
    });
  };

  return (
    <Modal
      open={Boolean(item)}
      onClose={props.onClose}
      title={status === 'Completed' ? 'Mark appointment completed' : 'Mark appointment no-show'}
      maxWidth="lg"
      testId="event-completion-modal"
      lockClose={props.saving}
      actions={
        <>
          <Button variant="ghost" onClick={props.onClose} disabled={props.saving}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={props.saving} data-testid="event-completion-confirm">
            {props.saving ? 'Saving…' : status === 'Completed' ? 'Complete appointment' : 'Record no-show'}
          </Button>
        </>
      }
    >
      <div class="space-y-3">
        <p class="text-sm text-base-content/70">
          {item.owner_name || item.buyer_name || item.agent_name || item.address || 'Appointment'} · {new Date(item.event_time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </p>
        <FormField label="Outcome note (or provide linked evidence)">
          <TextArea
            rows={3}
            data-testid="event-completion-notes"
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
            placeholder={status === 'Completed' ? 'Brief result of the appointment…' : 'Brief reason the appointment did not happen…'}
          />
        </FormField>
        <FormField label="Conducting employee" hint="Recorded separately from the employee recording this outcome.">
          <SelectInput
            data-testid="event-completion-conductor"
            value={conductorId}
            onChange={(e: any) => setConductorId(e.currentTarget.value)}
          >
            <option value="">Not recorded</option>
            {props.assignees.map((op) => <option key={op.id} value={op.id}>{op.display_name}</option>)}
          </SelectInput>
        </FormField>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Linked evidence type (optional)">
            <SelectInput value={evidenceType} onChange={(e: any) => setEvidenceType(e.currentTarget.value)}>
              <option value="">None</option>
              <option value="call_log">Call log</option>
              <option value="sms_message">SMS message</option>
              <option value="document">Document</option>
              <option value="note">Note</option>
            </SelectInput>
          </FormField>
          <FormField label="Evidence reference">
            <TextInput value={evidenceId} onInput={(e: any) => setEvidenceId(e.currentTarget.value)} placeholder="ID or reference" />
          </FormField>
        </div>
        {status === 'Completed' && props.allowHandoffAfterComplete && item.lead_id && (
          <label class="label cursor-pointer justify-start gap-2 text-sm">
            <input
              type="checkbox"
              class="checkbox checkbox-sm"
              checked={openHandoffAfter}
              data-testid="event-completion-open-handoff"
              onChange={(e: any) => setOpenHandoffAfter(e.currentTarget.checked)}
            />
            <span>After saving, open this property's opportunity handoff form</span>
          </label>
        )}
        {(localError || props.error) && <Alert variant="error">{localError || props.error}</Alert>}
      </div>
    </Modal>
  );
}
