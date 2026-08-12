/**
 * frontend/src/components/presenters/AddEventModal.tsx
 *
 * Pure UI: DaisyUI modal for creating a new calendar event from the
 * Calendar page. Events are polymorphic (exactly one owner — a lead
 * follow-up or an agent meeting), so the form offers an owner-type
 * toggle and a select of leads/agents to attach the event to.
 * Built on the unified ui/ design-system primitives.
 */

import { useState, useEffect } from 'preact/hooks';
import type { Lead, Agent } from '../../lib/types';
import { Alert, Button, ButtonGroup, FormField, Modal, SelectInput, Spinner, TextArea, TextInput } from '../ui';

export interface AddEventModalProps {
  isOpen: boolean;
  /** Initial YYYY-MM-DD date the modal was opened for. */
  date: string;
  leads: Lead[];
  agents: Agent[];
  isLoadingOptions: boolean;
  onClose: () => void;
  onSubmit: (
    leadId: string | null,
    agentId: string | null,
    eventTime: string,
    notes: string,
  ) => Promise<boolean>;
}

type EventOwnerType = 'lead' | 'agent';

export function AddEventModal(props: AddEventModalProps) {
  const { isOpen, date, leads, agents, isLoadingOptions, onClose, onSubmit } = props;

  const [ownerType, setOwnerType] = useState<EventOwnerType>('lead');
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [eventDate, setEventDate] = useState(date);
  const [eventTime, setEventTime] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset the form every time the modal opens for a (new) day.
  useEffect(() => {
    if (isOpen) {
      setOwnerType('lead');
      setSelectedLeadId('');
      setSelectedAgentId('');
      setEventDate(date);
      setEventTime('');
      setNotes('');
      setSubmitError(null);
    }
  }, [isOpen, date]);

  if (!isOpen) return null;

  const ownerMissing = ownerType === 'lead' ? !selectedLeadId : !selectedAgentId;

  const handleSubmit = async () => {
    setSubmitError(null);
    if (ownerMissing) {
      setSubmitError(ownerType === 'lead' ? 'Select a lead for the follow-up.' : 'Select an agent for the meeting.');
      return;
    }
    if (!eventDate || !eventTime) {
      setSubmitError('Enter both a date and a time for the event.');
      return;
    }

    setIsSubmitting(true);
    const ok = await onSubmit(
      ownerType === 'lead' ? selectedLeadId : null,
      ownerType === 'agent' ? selectedAgentId : null,
      `${eventDate}T${eventTime}:00`,
      notes,
    );
    setIsSubmitting(false);
    if (!ok) {
      setSubmitError('Failed to add the event. Please try again.');
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={`Add Event — ${date}`}
      maxWidth="md"
      testId="add-event-modal"
      lockClose={isSubmitting}
      actions={
        <>
          <Button
            variant="ghost"
            data-testid="add-event-cancel-btn"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            data-testid="add-event-submit-btn"
            onClick={handleSubmit}
            loading={isSubmitting}
          >
            Add Event
          </Button>
        </>
      }
    >
      <div class="space-y-4">
        <FormField label="Event Type">
          <ButtonGroup<EventOwnerType>
            options={[
              { value: 'lead', label: 'Lead Follow-up' },
              { value: 'agent', label: 'Agent Meeting' },
            ]}
            value={ownerType}
            onChange={setOwnerType}
            className="w-full"
          />
        </FormField>

        <FormField
          label={ownerType === 'lead' ? 'Lead' : 'Agent'}
          error={submitError !== null && ownerMissing ? submitError : undefined}
        >
          {isLoadingOptions ? (
            <div class="flex justify-center py-4">
              <Spinner size="sm" />
            </div>
          ) : ownerType === 'lead' ? (
            <SelectInput
              data-testid="add-event-lead-select"
              value={selectedLeadId}
              onInput={(e: any) => setSelectedLeadId(e.currentTarget.value)}
            >
              <option value="">Select a lead...</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.address}
                  {lead.owner_name ? ` — ${lead.owner_name}` : ''}
                </option>
              ))}
            </SelectInput>
          ) : (
            <SelectInput
              data-testid="add-event-agent-select"
              value={selectedAgentId}
              onInput={(e: any) => setSelectedAgentId(e.currentTarget.value)}
            >
              <option value="">Select an agent...</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.full_name}
                  {agent.phone ? ` — ${agent.phone}` : ''}
                </option>
              ))}
            </SelectInput>
          )}
        </FormField>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Date">
            <TextInput
              type="date"
              data-testid="add-event-date-input"
              value={eventDate}
              onInput={(e: any) => setEventDate(e.currentTarget.value)}
            />
          </FormField>

          <FormField label="Time">
            <TextInput
              type="time"
              data-testid="add-event-time-input"
              value={eventTime}
              onInput={(e: any) => setEventTime(e.currentTarget.value)}
            />
          </FormField>
        </div>

        <FormField label="Notes">
          <TextArea
            rows={3}
            data-testid="add-event-notes-textarea"
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
          />
        </FormField>

        {submitError && (
          <Alert variant="error" className="text-sm py-2">
            {submitError}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
