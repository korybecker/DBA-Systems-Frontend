/**
 * frontend/src/components/presenters/DayLeadsModal.tsx
 *
 * Pure UI: DaisyUI modal side-panel listing events for selected day.
 * Supports polymorphic events — lead events (address/kanban_stage)
 * and agent events (agent_name/agent_phone).
 * Built on the unified ui/ design-system primitives.
 */

import type { CalendarDayItem } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import { Badge, Button, Card, CardBody, CardTitle } from '../ui';

interface DayLeadsModalProps {
  date: string;
  leads: CalendarDayItem[];
  onClose: () => void;
  onReschedule: (lead: CalendarDayItem) => void;
  onDeleteEvent: (eventId: string) => void;
  onSendOffer?: (item: CalendarDayItem) => void;
}

/**
 * Format an ISO 8601 datetime string to a short time like "09:00".
 */
function formatTime(isoString: string): string {
  const d = new Date(isoString);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function DayLeadsModal(props: DayLeadsModalProps) {
  const { date, leads, onClose, onReschedule, onDeleteEvent, onSendOffer } = props;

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
          {leads.map((item) => {
            const isAgentEvent = item.agent_id != null;
            const title = isAgentEvent ? item.agent_name : item.address;
            const phone = isAgentEvent ? item.agent_phone : item.owner_phone;
            const stage = isAgentEvent ? null : item.kanban_stage;
            const time = formatTime(item.event_time);

            return (
              <Card
                key={item.id}
                class="card-bordered shadow-sm"
              >
                <CardBody class="p-4">
                  {/* Title */}
                  <CardTitle size="base">{title}</CardTitle>

                  {/* Scheduled Time */}
                  <p class="text-sm text-base-content/70">
                    {time}
                  </p>

                  {/* Agent-specific info */}
                  {isAgentEvent && (
                    <div>
                      <Badge variant="outline" size="sm">Agent Meeting</Badge>
                    </div>
                  )}

                  {/* Lead-specific info */}
                  {!isAgentEvent && stage && (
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
                    {phone && (
                      <CallButton
                        phoneNumber={phone}
                        label="Call Now"
                        size="sm"
                        className="flex-1"
                        metadata={isAgentEvent ? { agentId: item.agent_id } : { leadId: item.lead_id || item.id }}
                      />
                    )}
                    {onSendOffer && (item.lead_id || item.agent_id) && (
                      <Button
                        variant="success"
                        size="sm"
                        className="flex-1"
                        aria-label="Send Offer"
                        onClick={() => onSendOffer(item)}
                      >
                        ⚡ Send Offer
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="flex-1"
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
