/**
 * frontend/src/components/common/PostCallForm.tsx
 *
 * Shared Phase 2D unified post-call outcome form used by Power Dialer (inline),
 * the global direct/inbound host, and Calls detail backfill. State and API
 * submission live in hooks/usePostCallForm; this component is presentational
 * and uses only DaisyUI semantic tokens + ui/ primitives.
 */

import type { OrgOperator } from '../../api/client';
import type { PostCallContext, PostCallOutcomeResponse } from '../../lib/postCall';
import { POST_CALL_BRIEF_GUIDANCE, POST_CALL_PRODUCTIVE_GUIDANCE } from '../../lib/postCall';
import { usePostCallForm, type PostCallSurface } from '../../hooks/usePostCallForm';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';

interface PostCallFormProps {
  context: PostCallContext;
  surface: PostCallSurface;
  operators: OrgOperator[];
  initialNote?: string;
  onNoteChange?: (note: string) => void;
  onSubmitted: (result: PostCallOutcomeResponse, options: { moveToCallAgain: boolean }) => void;
  onCancel?: () => void;
  allowCallAgainQueue?: boolean;
  compact?: boolean;
}

export function PostCallForm({
  context,
  surface,
  operators,
  initialNote,
  onNoteChange,
  onSubmitted,
  onCancel,
  allowCallAgainQueue = false,
  compact = false,
}: PostCallFormProps) {
  const form = usePostCallForm({
    context,
    surface,
    operators,
    initialNote,
    onNoteChange,
    onSubmitted,
    onCancel,
    allowCallAgainQueue,
  });

  const saveLabel =
    surface === 'dialer'
      ? form.submitting
        ? 'Saving…'
        : 'Save & Next'
      : form.submitting
        ? 'Saving…'
        : 'Save';

  return (
    <Card className="border border-base-300" testId="post-call-form">
      <CardBody className={compact ? 'p-3 gap-3' : 'p-4 gap-4'}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-base">
              Post-call outcome — {context.contact_name}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-base-content/70">
              {context.contact_phone && <span>{context.contact_phone}</span>}
              <Badge variant="ghost" size="sm">
                {context.is_unknown
                  ? 'Unknown caller'
                  : context.contact_type === 'lead'
                    ? 'Seller prospect'
                    : context.contact_type === 'agent'
                      ? 'Agent'
                      : 'Buyer'}
              </Badge>
              {context.relationship_status && (
                <Badge variant="info" size="sm">
                  {context.relationship_status}
                </Badge>
              )}
              {context.relationship_owner_name && (
                <span>Owner: {context.relationship_owner_name}</span>
              )}
              {context.lead_kanban_stage && <span>Stage: {context.lead_kanban_stage}</span>}
            </div>
          </div>
          {onCancel && (
            <Button variant="ghost" size="xs" onClick={onCancel} data-testid="post-call-minimize">
              Minimize
            </Button>
          )}
        </div>

        {context.open_obligation && (
          <Alert variant="info" className="text-xs py-2" testId="post-call-open-callback">
            Outstanding callback obligation — choose how to resolve it with this outcome.
          </Alert>
        )}

        <div className="rounded-lg bg-base-200/60 p-2 text-xs text-base-content/70 space-y-1">
          <p>{form.guidance?.brief_contact || POST_CALL_BRIEF_GUIDANCE}</p>
          <p>{form.guidance?.productive_conversation || POST_CALL_PRODUCTIVE_GUIDANCE}</p>
        </div>

        {/* Primary outcome buttons */}
        <div role="group" aria-label="Call outcome" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {form.options.map((option) => {
            const active = form.selectedOutcome === option.id;
            return (
              <Button
                key={option.id}
                type="button"
                size="sm"
                variant={active ? 'primary' : option.kind === 'technical' ? 'ghost' : 'neutral'}
                outline={!active && option.kind !== 'technical'}
                className={`justify-center text-xs min-h-9 ${active ? '' : 'border-base-300'}`}
                onClick={() => form.chooseOutcome(option.id)}
                data-testid={`outcome-btn-${option.id}`}
                aria-pressed={active}
              >
                {option.label}
              </Button>
            );
          })}
        </div>

        {form.selectedOutcome === 'productive_conversation' && (
          <Alert variant="success" className="text-xs py-2" testId="meaningful-auto-note">
            Productive Conversation is recorded automatically as a meaningful interaction.
          </Alert>
        )}

        {form.needsMeaningfulConfirmation && (
          <label className="label cursor-pointer justify-start gap-2 py-1">
            <input
              type="checkbox"
              className="checkbox checkbox-sm checkbox-primary"
              checked={form.meaningfulConfirmed}
              onChange={(e: any) => form.setMeaningfulConfirmed(!!e.target.checked)}
              data-testid="meaningful-confirm"
            />
            <span className="label-text text-sm">
              This was a substantive conversation (record a meaningful interaction)
            </span>
          </label>
        )}

        {/* Notes — preserved during drafting and across failed submissions */}
        <FormField label="Post-call note (optional)" className="text-left">
          <TextArea
            className="bg-base-200 text-sm min-h-16 w-full"
            rows={2}
            placeholder="What happened on this call? Notes are stored with this call."
            value={form.note}
            onInput={(e: any) => form.handleNoteChange(e.target.value)}
            data-testid="post-call-note"
          />
        </FormField>

        {/* Progressive secondary actions */}
        <div className="collapse collapse-arrow bg-base-200/50 rounded-lg">
          <input type="checkbox" data-testid="post-call-details-toggle" />
          <div className="collapse-title text-sm font-medium py-2 min-h-0">
            Add follow-up, relationship update, callback resolution, or DNC
          </div>
          <div className="collapse-content text-left space-y-3">
            {/* Schedule follow-up / appointment */}
            <div className="space-y-2 border-t border-base-300 pt-2">
              <label className="label cursor-pointer justify-start gap-2 py-1">
                <input
                  type="checkbox"
                  className="checkbox checkbox-sm"
                  checked={form.scheduleOpen}
                  onChange={(e: any) => form.setScheduleOpen(!!e.target.checked)}
                  data-testid="schedule-toggle"
                />
                <span className="label-text text-sm font-medium">Schedule follow-up or appointment</span>
              </label>
              {form.scheduleOpen && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6">
                  <FormField label="Type">
                    <SelectInput
                      value={form.schedulePurpose}
                      onChange={(e: any) =>
                        form.setSchedulePurpose(e.target.value === 'appointment' ? 'appointment' : 'follow_up')
                      }
                      data-testid="schedule-purpose"
                    >
                      <option value="follow_up">Follow-up</option>
                      <option value="appointment">Appointment</option>
                    </SelectInput>
                  </FormField>
                  <FormField label="Date & time">
                    <TextInput
                      type="datetime-local"
                      value={form.scheduleTime}
                      onInput={(e: any) => form.setScheduleTime(e.target.value)}
                      data-testid="schedule-time"
                    />
                  </FormField>
                  <FormField label="Assigned to">
                    <SelectInput
                      value={form.scheduleAssignee}
                      onChange={(e: any) => form.setScheduleAssignee(e.target.value)}
                      data-testid="schedule-assignee"
                    >
                      <option value="">Unassigned</option>
                      {form.operators.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.display_name || op.username}
                          {op.id === form.currentUserId ? ' (me)' : ''}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                  <FormField label="Event note">
                    <TextInput
                      type="text"
                      value={form.scheduleNotes}
                      onInput={(e: any) => form.setScheduleNotes(e.target.value)}
                      data-testid="schedule-notes"
                    />
                  </FormField>
                </div>
              )}
            </div>

            {/* Relationship update */}
            {form.canRelationship && (
              <div className="space-y-2 border-t border-base-300 pt-2">
                <label className="label cursor-pointer justify-start gap-2 py-1">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm"
                    checked={form.relationshipOpen}
                    onChange={(e: any) => form.setRelationshipOpen(!!e.target.checked)}
                    data-testid="relationship-toggle"
                  />
                  <span className="label-text text-sm font-medium">
                    Update relationship status (explicit — never automatic)
                  </span>
                </label>
                {form.relationshipOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6">
                    <FormField label="Status">
                      <SelectInput
                        value={form.relationshipStatus}
                        onChange={(e: any) => {
                          form.setRelationshipStatus(e.target.value);
                          form.setRelationshipReason('');
                        }}
                        data-testid="relationship-status"
                      >
                        <option value="Active">Active</option>
                        <option value="Nurture">Nurture</option>
                        <option value="Dormant">Dormant</option>
                        <option value="Disqualified">Disqualified</option>
                        <option value="Cold">Cold</option>
                      </SelectInput>
                    </FormField>
                    {form.relationshipReasons.length > 0 && (
                      <FormField
                        label={form.relationshipReasonRequired ? 'Reason (required)' : 'Reason'}
                      >
                        <SelectInput
                          value={form.relationshipReason}
                          onChange={(e: any) => form.setRelationshipReason(e.target.value)}
                          data-testid="relationship-reason"
                        >
                          <option value="">Select reason…</option>
                          {form.relationshipReasons.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </SelectInput>
                      </FormField>
                    )}
                    {form.relationshipStatus === 'Dormant' && (
                      <p className="text-xs text-base-content/70 sm:col-span-2">
                        Dormant requires an already established relationship.
                      </p>
                    )}
                    <FormField label="Relationship note (optional)" className="sm:col-span-2">
                      <TextInput
                        type="text"
                        value={form.relationshipNotes}
                        onInput={(e: any) => form.setRelationshipNotes(e.target.value)}
                        data-testid="relationship-notes"
                      />
                    </FormField>
                  </div>
                )}
              </div>
            )}

            {/* Lead assignment */}
            {form.canLeadAssign && (
              <div className="space-y-2 border-t border-base-300 pt-2">
                <label className="label cursor-pointer justify-start gap-2 py-1">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm"
                    checked={form.leadAssignOpen}
                    onChange={(e: any) => form.setLeadAssignOpen(!!e.target.checked)}
                    data-testid="lead-assign-toggle"
                  />
                  <span className="label-text text-sm font-medium">Assign seller prospect representative</span>
                </label>
                {form.leadAssignOpen && (
                  <div className="pl-6">
                    <FormField label="Representative">
                      <SelectInput
                        value={form.leadAssignee || context.lead_assigned_representative_id || ''}
                        onChange={(e: any) => form.setLeadAssignee(e.target.value)}
                        data-testid="lead-assignee"
                      >
                        <option value="">Select representative…</option>
                        {form.operators.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.display_name || op.username}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                  </div>
                )}
              </div>
            )}

            {/* Callback resolution for outstanding obligation */}
            {form.showCallbackResolution && (
              <div className="space-y-2 border-t border-base-300 pt-2" data-testid="callback-resolution-section">
                <p className="text-sm font-medium">Callback resolution (required)</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['resolve', 'Resolve'],
                      ['keep_outstanding', 'Keep Outstanding'],
                      ['schedule_next', 'Schedule Next'],
                      ['dismiss', 'Dismiss'],
                    ] as const
                  ).map(([value, label]) => (
                    <Button
                      key={value}
                      type="button"
                      size="xs"
                      variant={form.callbackResolution === value ? 'primary' : 'neutral'}
                      outline={form.callbackResolution !== value}
                      onClick={() => form.setCallbackResolution(value)}
                      data-testid={`callback-resolution-${value}`}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {form.callbackResolution === 'schedule_next' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <FormField label="Next callback date & time">
                      <TextInput
                        type="datetime-local"
                        value={form.callbackTime}
                        onInput={(e: any) => form.setCallbackTime(e.target.value)}
                        data-testid="callback-next-time"
                      />
                    </FormField>
                    <FormField label="Assigned to">
                      <SelectInput
                        value={form.callbackAssignee}
                        onChange={(e: any) => form.setCallbackAssignee(e.target.value)}
                        data-testid="callback-next-assignee"
                      >
                        <option value="">Keep current assignment</option>
                        {form.operators.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.display_name || op.username}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                  </div>
                )}
                {form.callbackResolution === 'dismiss' && (
                  <FormField label="Dismissal reason">
                    <SelectInput
                      value={form.callbackDismissReason}
                      onChange={(e: any) => form.setCallbackDismissReason(e.target.value)}
                      data-testid="callback-dismiss-reason"
                    >
                      <option value="already_handled">Already handled</option>
                      <option value="duplicate">Duplicate</option>
                      <option value="wrong_number">Wrong number</option>
                      <option value="spam">Spam</option>
                      <option value="vendor">Vendor</option>
                      <option value="no_action_required">No action required</option>
                      <option value="other">Other</option>
                    </SelectInput>
                  </FormField>
                )}
                <FormField label="Callback note (optional)">
                  <TextInput
                    type="text"
                    value={form.callbackNotes}
                    onInput={(e: any) => form.setCallbackNotes(e.target.value)}
                    data-testid="callback-resolution-notes"
                  />
                </FormField>
              </div>
            )}

            {/* Requested callback schedule for a new obligation */}
            {form.showRequestedCallbackSchedule && (
              <div className="space-y-2 border-t border-base-300 pt-2" data-testid="requested-callback-section">
                <p className="text-sm font-medium">Requested callback</p>
                <p className="text-xs text-base-content/70">
                  Leave the date empty to create an unscheduled outstanding callback.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <FormField label="Callback date & time (optional)">
                    <TextInput
                      type="datetime-local"
                      value={form.requestedCallbackTime}
                      onInput={(e: any) => form.setRequestedCallbackTime(e.target.value)}
                      data-testid="requested-callback-time"
                    />
                  </FormField>
                  <FormField label="Assigned to">
                    <SelectInput
                      value={form.requestedCallbackAssignee}
                      onChange={(e: any) => form.setRequestedCallbackAssignee(e.target.value)}
                      data-testid="requested-callback-assignee"
                    >
                      <option value="">Relationship owner / me</option>
                      {form.operators.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.display_name || op.username}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                </div>
              </div>
            )}

            {/* Unknown caller association / creation / classification */}
            {form.isUnknown && form.selectedOutcome !== 'do_not_contact' && (
              <div className="space-y-2 border-t border-base-300 pt-2" data-testid="unknown-caller-section">
                <p className="text-sm font-medium">Unknown caller</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['none', 'Leave unassociated'],
                      ['associate', 'Associate existing'],
                      ['create', 'Create seller prospect'],
                    ] as const
                  ).map(([value, label]) => (
                    <Button
                      key={value}
                      type="button"
                      size="xs"
                      variant={form.contactAction === value ? 'primary' : 'neutral'}
                      outline={form.contactAction !== value}
                      onClick={() => form.setContactAction(value)}
                      data-testid={`unknown-contact-${value}`}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {form.contactAction === 'associate' && (
                  <FormField label="Matching contact">
                    <SelectInput
                      value={form.candidateKey}
                      onChange={(e: any) => form.setCandidateKey(e.target.value)}
                      data-testid="unknown-candidate"
                    >
                      <option value="">Select contact…</option>
                      {(context.candidates || []).map((c) => (
                        <option
                          key={`${c.entity_type}:${c.entity_id}`}
                          value={`${c.entity_type}:${c.entity_id}`}
                        >
                          {c.name || c.phone || c.entity_id} ({c.entity_type})
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                )}
                {form.contactAction === 'create' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <FormField label="Name (optional)">
                      <TextInput
                        type="text"
                        value={form.newContactName}
                        onInput={(e: any) => form.setNewContactName(e.target.value)}
                        data-testid="unknown-create-name"
                      />
                    </FormField>
                    <FormField label="Property address (required to create)">
                      <TextInput
                        type="text"
                        value={form.newContactAddress}
                        onInput={(e: any) => form.setNewContactAddress(e.target.value)}
                        data-testid="unknown-create-address"
                      />
                    </FormField>
                  </div>
                )}
                <FormField label="Phone classification (optional)">
                  <SelectInput
                    value={form.classification}
                    onChange={(e: any) => form.setClassification(e.target.value)}
                    data-testid="unknown-classification"
                  >
                    <option value="">No classification</option>
                    <option value="wrong_number">Wrong number for associated contact</option>
                    <option value="unrelated">Unrelated number</option>
                    <option value="spam">Spam (manager/admin)</option>
                    <option value="vendor">Vendor (manager/admin)</option>
                  </SelectInput>
                </FormField>
              </div>
            )}

            {/* DNC explicit confirmation */}
            {form.showDncConfirmation && (
              <div className="space-y-2 border-t border-error/40 pt-2" data-testid="dnc-confirmation">
                <Alert variant="error" className="text-xs">
                  Do Not Contact suppresses this phone number organization-wide across all
                  communication channels, sets this contact's Do Not Contact flag,
                  dismisses applicable outstanding callbacks, and can only be revoked by
                  an administrator. Relationship and communication history are preserved.
                </Alert>
                <FormField label="Reason (optional)">
                  <TextInput
                    type="text"
                    value={form.dncReason}
                    onInput={(e: any) => form.setDncReason(e.target.value)}
                    placeholder="Contact asked not to be contacted again"
                    data-testid="dnc-reason"
                  />
                </FormField>
                <label className="label cursor-pointer justify-start gap-2 py-1">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm checkbox-error"
                    checked={form.dncConfirmed}
                    onChange={(e: any) => form.setDncConfirmed(!!e.target.checked)}
                    data-testid="dnc-confirm-checkbox"
                  />
                  <span className="label-text text-sm font-medium">
                    I confirm I want to apply Do Not Contact with these consequences
                  </span>
                </label>
              </div>
            )}

            {allowCallAgainQueue && (
              <div className="border-t border-base-300 pt-2">
                <label className="label cursor-pointer justify-start gap-2 py-1">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm"
                    checked={form.callAgain}
                    onChange={(e: any) => form.setCallAgain(!!e.target.checked)}
                    data-testid="call-again-queue-checkbox"
                  />
                  <span className="label-text text-sm">
                    Move contact to Call Again queue after saving
                  </span>
                </label>
              </div>
            )}
          </div>
        </div>

        {form.error && (
          <Alert variant="error" className="text-sm" testId="post-call-error">
            {form.error}
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {onCancel && surface !== 'dialer' && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Later
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={!form.canSubmit}
            loading={form.submitting}
            onClick={form.submit}
            data-testid="post-call-submit"
          >
            {saveLabel}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export type { PostCallContext };
