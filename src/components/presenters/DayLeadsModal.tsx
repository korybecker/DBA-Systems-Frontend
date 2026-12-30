/**
 * frontend/src/components/presenters/DayLeadsModal.tsx
 *
 * Pure UI: DaisyUI modal side-panel listing events for selected day.
 * Supports polymorphic events — lead events (address/kanban_stage),
 * agent events (agent_name/agent_phone), and buyer follow-ups
 * (buyer_name/buyer_phone joined from the buyers table).
 *
 * Lifecycle display (DIAGRAMS.md 6c): Completed events stay visible with a
 * muted card + checkmark badge; Canceled events render with strikethrough;
 * Pending events offer Complete/Cancel actions. Events are never hidden or
 * auto-trashed for being in the past.
 *
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import { formatTime } from '../../lib/format';
import type { CalendarDayItem, EventStatus } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import { Badge, Button, Card, CardBody, CardTitle } from '../ui';

interface DayLeadsModalProps {
  date: string;
  leads: CalendarDayItem[];
  onClose: () => void;
  onReschedule: (lead: CalendarDayItem) => void;
  onDeleteEvent: (eventId: string) => void;
  onSetEventStatus: (eventId: string, status: EventStatus) => void;
  onCancelRecurring?: (recurrenceId: string) => void;
  onSendOffer?: (item: CalendarDayItem) => void;
  onAddEvent?: () => void;
  /** Open the lead/prospect detail page or the agent's details modal. */
  onViewDetails?: (item: CalendarDayItem) => void;
  /** Viewing operator (assignee flag shows "You" for their own appointments). */
  currentOperatorId?: string | null;
  /** Viewing operator's username (creator attribution: "Set by you"). */
  currentUsername?: string | null;
}

export function DayLeadsModal(props: DayLeadsModalProps) {
  const { date, leads, onClose, onReschedule, onDeleteEvent, onSetEventStatus, onCancelRecurring, onSendOffer, onAddEvent, onViewDetails, currentOperatorId = null, currentUsername = null } = props;

  if (!leads || leads.length === 0) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        class="fixed inset-0 bg-black/50 z-40"
        onClick={onClose}
        data-testid="day-leads-modal-backdrop"
      />

      {/* Side Panel */}
      <div
        class="fixed top-0 right-0 h-full w-full max-w-md bg-base-100 shadow-2xl z-50 overflow-y-auto"
        data-testid="day-leads-modal"
      >
        {/* Header */}
        <div class="flex items-center justify-between p-4 border-b border-base-300">
          <h3 class="text-lg font-semibold">
            {date}
          </h3>
          <Button
            variant="ghost"
            size="sm"
            className="btn-square"
            data-testid="day-leads-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
            </svg>
          </Button>
        </div>

        {/* Event Cards */}
        <div class="p-4 space-y-4">
          {onAddEvent && (
            <Button
              variant="primary"
              outline
              block
              size="sm"
              data-testid="day-leads-modal-add-event"
              onClick={onAddEvent}
              aria-label="Add Event"
            >
              + Add Event
            </Button>
          )}

          {leads.map((item) => {
            const isBuyerEvent = item.buyer_id != null;
            const isAgentEvent = !isBuyerEvent && item.agent_id != null;
            const title = isBuyerEvent
              ? (item.buyer_name || 'Buyer Follow-up')
              : isAgentEvent
                ? item.agent_name
                : item.address;
            const phone = isBuyerEvent
              ? item.buyer_phone
              : isAgentEvent
                ? item.agent_phone
                : item.owner_phone;
            const stage = isBuyerEvent || isAgentEvent ? null : item.kanban_stage;
            const ownerId = isBuyerEvent ? item.buyer_id : isAgentEvent ? item.agent_id : item.lead_id;
            const time = formatTime(item.event_time);

            // Lifecycle styling: defensive `?? 'Pending'` for older payloads
            // that predate the status field on the wire.
            const status = item.status ?? 'Pending';
            const isCompleted = status === 'Completed';
            const isCanceled = status === 'Canceled';
            const isNoShow = status === 'No Show';
            const purpose = item.event_purpose || 'follow_up';
            const isAppointment = purpose === 'appointment';
            const purposeLabel = isAppointment ? 'Appointment' : purpose === 'callback' ? 'Callback' : 'Follow-up';
            const isRecurring = item.recurrence_id != null;
            const isSeriesCanceled = isRecurring && item.recurrence_canceled_at != null;

            // Assignee flag (migration 086): every appointment identifies who
            // it is for; legacy rows have no assignee. "Set by you" separates
            // appointments an employee booked for someone else from their own.
            const isOwnAppointment =
              !!item.assigned_operator_id &&
              !!currentOperatorId &&
              item.assigned_operator_id === currentOperatorId;
            const assigneeName = item.assigned_operator_name
              ? (isOwnAppointment ? 'You' : item.assigned_operator_name)
              : (item.assigned_operator_id ? 'Assigned' : 'Unassigned');
            const isSetByMeForOther =
              !!currentUsername &&
              item.operator_id === currentUsername &&
              !!item.assigned_operator_id &&
              !isOwnAppointment;

            return (
              <Card
                key={item.id}
                class={`card-bordered shadow-sm ${
                  isCompleted ? 'bg-base-200/60' : ''
                } ${isCanceled ? 'opacity-70' : ''}`}
              >
                <CardBody class="p-4">
                  {/* Status Badge — completed checkmark / canceled marker */}
                  {isCompleted && (
                    <div class="mb-1">
                      <Badge variant="success" size="sm" testId={`event-completed-${item.id}`}>
                        ✓ Completed
                      </Badge>
                    </div>
                  )}
                  {isCanceled && (
                    <div class="mb-1">
                      <Badge variant="error" size="sm" testId={`event-canceled-${item.id}`}>
                        Canceled
                      </Badge>
                    </div>
                  )}
                  {isNoShow && (
                    <div class="mb-1">
                      <Badge variant="warning" size="sm" testId={`event-no-show-${item.id}`}>
                        No Show
                      </Badge>
                    </div>
                  )}

                  {/* Title — strikethrough when canceled, grayed when completed.
                      Clicking the prospect/agent opens its full details
                      (lead detail page or agent details modal). */}
                  <CardTitle size="base">
                    {ownerId && onViewDetails && (
                      <button
                        type="button"
                        class="group inline-flex items-center gap-1 w-full text-left cursor-pointer hover:text-primary transition-colors"
                        aria-label={`View ${isBuyerEvent ? 'buyer' : isAgentEvent ? 'agent' : 'prospect'} details`}
                        data-testid={`event-view-details-${item.id}`}
                        onClick={() => onViewDetails(item)}
                      >
                        <span
                          class={`${isCanceled ? 'line-through text-base-content/50' : ''} ${
                            isCompleted ? 'text-base-content/60' : ''
                          }`}
                        >
                          {title}
                        </span>
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0 opacity-60 group-hover:opacity-100" viewBox="0 0 20 20" fill="currentColor">
                          <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
                        </svg>
                      </button>
                    )}
                    {!(ownerId && onViewDetails) && (
                      <span
                        class={`${isCanceled ? 'line-through text-base-content/50' : ''} ${
                          isCompleted ? 'text-base-content/60' : ''
                        }`}
                      >
                        {title}
                      </span>
                    )}
                  </CardTitle>

                  {/* Scheduled Time */}
                  <p class={`text-sm text-base-content/70 ${isCanceled ? 'line-through' : ''}`}>
                    {time}
                  </p>

                  {/* Assignee flag — who the appointment is for */}
                  <div class="flex flex-wrap items-center gap-1">
                    <Badge
                      variant={isOwnAppointment ? 'primary' : 'outline'}
                      size="sm"
                      testId={`event-assignee-${item.id}`}
                    >
                      ⚑ {assigneeName}
                    </Badge>
                    {isSetByMeForOther && (
                      <Badge
                        variant="ghost"
                        size="sm"
                        testId={`event-set-by-you-${item.id}`}
                      >
                        Set by you
                      </Badge>
                    )}
                    {item.assigned_by_operator_name && (
                      <Badge
                        variant="ghost"
                        size="sm"
                        testId={`event-assigned-by-${item.id}`}
                      >
                        Assigned by {item.assigned_by_operator_name}
                      </Badge>
                    )}
                    {item.created_by_operator_name &&
                      item.created_by_operator_name !== item.assigned_by_operator_name && (
                        <span
                          class="text-[11px] text-base-content/50"
                          data-testid={`event-created-by-${item.id}`}
                        >
                          Created by {item.created_by_operator_name}
                        </span>
                      )}
                    {isCompleted && item.completed_by_operator_name && (
                      <Badge
                        variant="success"
                        size="sm"
                        testId={`event-completed-by-${item.id}`}
                      >
                        Completed by {item.completed_by_operator_name}
                      </Badge>
                    )}
                  </div>

                  {/* Activity category — appointments, follow-ups and callbacks
                      are explicitly distinct throughout Calendar. */}
                  <div>
                    <Badge
                      variant={isAppointment ? 'primary' : purpose === 'callback' ? 'warning' : 'outline'}
                      size="sm"
                      testId={`event-purpose-${item.id}`}
                    >
                      {purposeLabel}
                    </Badge>
                  </div>

                  {/* Phase 5C: linked pending handoff context. The appointment
                      remains a real commitment of its current responsible
                      employee; an incoming recipient sees it as proposed. */}
                  {item.pending_handoff_id && (
                    <div class="flex flex-wrap items-center gap-1" data-testid={`event-pending-handoff-${item.id}`}>
                      <Badge variant="warning" size="sm">
                        {item.incoming_pending_handoff
                          ? 'Incoming handoff pending acceptance'
                          : 'Handoff pending acceptance'}
                      </Badge>
                      {item.lead_id && (
                        <Link
                          href={`/leads/${encodeURIComponent(item.lead_id)}?handoff=${encodeURIComponent(item.pending_handoff_id)}`}
                          class="btn btn-warning btn-outline btn-xs"
                        >
                          Review Handoff
                        </Link>
                      )}
                    </div>
                  )}

                  {/* Linked callback obligation context (authorized by API). */}
                  {purpose === 'callback' && item.callback_obligation_id && (
                    <div class="flex flex-wrap items-center gap-1">
                      <Badge variant="warning" size="sm" testId={`event-callback-state-${item.id}`}>
                        Callback {String(item.callback_obligation_state || 'needs_callback').replace(/_/g, ' ')}
                      </Badge>
                      <Link
                        href={`/calls?obligation=${encodeURIComponent(item.callback_obligation_id)}`}
                        class="btn btn-warning btn-outline btn-xs"
                        data-testid={`event-resolve-callback-${item.id}`}
                      >
                        Resolve Callback
                      </Link>
                    </div>
                  )}

                  {/* Buyer-specific info */}
                  {isBuyerEvent && (
                    <div>
                      <Badge variant="secondary" size="sm" testId={`event-buyer-badge-${item.id}`}>
                        Buyer Follow-up
                      </Badge>
                    </div>
                  )}

                  {/* Agent-specific info */}
                  {isAgentEvent && (
                    <div>
                      <Badge variant="outline" size="sm">Agent Meeting</Badge>
                    </div>
                  )}

                  {/* Recurring-series badge — this occurrence is one instance
                      of a weekly series; Cancel All below stops the series. */}
                  {isRecurring && (
                    <div>
                      <Badge
                        variant="info"
                        size="sm"
                        testId={`event-recurring-${item.id}`}
                      >
                        {isSeriesCanceled ? '↻ Series canceled' : '↻ Recurring'}
                      </Badge>
                    </div>
                  )}

                  {/* Lead-specific info */}
                  {!isAgentEvent && !isBuyerEvent && stage && (
                    <div>
                      <Badge variant="outline" size="sm">
                        {stage}
                      </Badge>
                    </div>
                  )}

                  {/* Phone */}
                  {phone && (
                    <p class="text-sm">{phone}</p>
                  )}

                  {/* Notes (Fixed Key) */}
                  {(item as any).lead_notes && (
                    <div class="bg-base-200 p-3 rounded text-sm italic mb-3 border-l-4 border-primary">
                      "{(item as any).lead_notes}"
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div class="flex flex-wrap gap-2 mt-2">
                    {phone && !isCanceled && (
                      <CallButton
                        phoneNumber={phone}
                        label="Call Now"
                        size="sm"
                        className="w-full sm:flex-1"
                        metadata={
                          isBuyerEvent
                            ? { buyerId: item.buyer_id }
                            : isAgentEvent
                              ? { agentId: item.agent_id }
                              : { leadId: item.lead_id || item.id }
                        }
                      />
                    )}
                    {onSendOffer && !isCanceled && (item.lead_id || item.agent_id) && (
                      <Button
                        variant="success"
                        size="sm"
                        className="w-full sm:flex-1"
                        aria-label="Send Offer"
                        onClick={() => onSendOffer(item)}
                      >
                        ⚡ Send Offer
                      </Button>
                    )}
                    {/* Lifecycle actions — explicit status updates, never trashing */}
                    {!isCompleted && !isCanceled && !isNoShow && (
                      <>
                        <Button
                          variant="success"
                          outline
                          size="sm"
                          className="w-full sm:flex-1"
                          aria-label="Mark Completed"
                          data-testid={`event-complete-${item.id}`}
                          onClick={() => onSetEventStatus(item.id, 'Completed')}
                        >
                          ✓ Complete
                        </Button>
                        {isAppointment && (
                          <Button
                            variant="warning"
                            outline
                            size="sm"
                            className="w-full sm:flex-1"
                            aria-label="Mark No Show"
                            data-testid={`event-no-show-action-${item.id}`}
                            onClick={() => onSetEventStatus(item.id, 'No Show')}
                          >
                            No Show
                          </Button>
                        )}
                        <Button
                          variant="warning"
                          outline
                          size="sm"
                          className="w-full sm:flex-1"
                          aria-label="Cancel Event"
                          data-testid={`event-cancel-${item.id}`}
                          onClick={() => onSetEventStatus(item.id, 'Canceled')}
                        >
                          Cancel Event
                        </Button>
                      </>
                    )}
                    {/* Whole-series stop for recurring follow-ups: removes
                        the series from the calendar (every instance is moved
                        to trash) and stops future generation (single-instance
                        Cancel above affects this day only). */}
                    {isRecurring && !isSeriesCanceled && !isCompleted && onCancelRecurring && (
                      <Button
                        variant="error"
                        outline
                        size="sm"
                        className="w-full sm:flex-1"
                        aria-label="Stop recurring follow-up"
                        data-testid={`event-cancel-all-${item.id}`}
                        onClick={() => onCancelRecurring(item.recurrence_id!)}
                      >
                        Stop Recurring
                      </Button>
                    )}
                    {(isCanceled || isNoShow) && (
                      <Button
                        variant="info"
                        outline
                        size="sm"
                        className="w-full sm:flex-1"
                        aria-label="Restore to Pending"
                        data-testid={`event-restore-${item.id}`}
                        onClick={() => onSetEventStatus(item.id, 'Pending')}
                      >
                        Restore
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full sm:flex-1"
                      aria-label="Reschedule"
                      onClick={() => onReschedule(item)}
                    >
                      Reschedule
                    </Button>
                    <Button
                      variant="error"
                      size="sm"
                      aria-label="Delete Event"
                      onClick={() => onDeleteEvent(item.id)}
                    >
                      Trash
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      </div>
    </>
  );
}
