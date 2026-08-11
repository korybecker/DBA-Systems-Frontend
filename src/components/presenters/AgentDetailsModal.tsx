/**
 * frontend/src/components/presenters/AgentDetailsModal.tsx
 *
 * Pure UI DaisyUI modal component that acts as the primary agent profile view.
 * Displays full agent metadata, Edit/Delete action buttons, and a list/grid
 * of the agent's Agent Listing properties with "Promote to Lead" action.
 * Built on the unified ui/ design-system primitives (theme-safe colors only).
 */

import type { Lead } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import { CallHistory } from '../common/CallHistory';
import { Alert, Button, FormField, Modal, TextArea, TextInput } from '../ui';

import { useState, useEffect } from 'preact/hooks';

interface Agent {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  state_licensed: boolean;
  license_number: string | null;
  connection_status: string;
  description?: string | null; // NEW
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface AgentDetailsModalProps {
  isOpen: boolean;
  agent: Agent | null;
  properties: Lead[];
  event?: any | null; // <-- NEW PROP
  onClose: () => void;
  onEdit: (agent: Agent) => void;
  onDelete: (agentId: string) => void;
  onPromoteToLead: (leadId: string) => void;
  onPromoteToActiveDeals: (agentId: string) => void; // <-- NEW PROP
  onScheduleMeeting: (agentId: string) => void;
  onSaveAgent?: (agentId: string, updates: any) => void;
  /**
   * Manual pocket-listing entry (mirrors the Power Dialer's "+ Add Pocket
   * Listing" flow). Optional so existing consumers without the handler keep
   * the read-only listings view. Reject/throw to keep the form open.
   */
  onAddPocketListing?: (address: string) => void | Promise<void>;
}

/**
 * Format a date string using UTC components to avoid JSDOM locale/timezone artifacts.
 */
function formatUTCDate(dateString: string): string {
  const date = new Date(dateString);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export function AgentDetailsModal({
  isOpen, agent, properties, event, onClose, onDelete, onPromoteToLead, onPromoteToActiveDeals, onScheduleMeeting, onSaveAgent, onAddPocketListing
}: AgentDetailsModalProps) {

  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');

  // ── Manual pocket-listing entry state ─────────────────────
  const [isAddingListing, setIsAddingListing] = useState(false);
  const [newListingAddress, setNewListingAddress] = useState('');
  const [isSavingListing, setIsSavingListing] = useState(false);
  const [addListingError, setAddListingError] = useState<string | null>(null);

  useEffect(() => {
    if (agent) setNotesDraft(agent.description || '');
    setIsEditingNotes(false);
    // Reset the add-listing form whenever a different agent is opened.
    setIsAddingListing(false);
    setNewListingAddress('');
    setAddListingError(null);
  }, [agent]);

  if (!isOpen || !agent) return null;

  const handleSaveNotes = () => {
    if (onSaveAgent) {
      onSaveAgent(agent.id, { description: notesDraft });
    }
    // Optimistically update local state visually
    agent.description = notesDraft;
    setIsEditingNotes(false);
  };

  // Await the handler so a failed create keeps the form open with the
  // typed address intact (same UX as the Power Dialer's add flow).
  const handleAddListing = async () => {
    const address = newListingAddress.trim();
    if (!address || !onAddPocketListing || isSavingListing) return;
    setIsSavingListing(true);
    setAddListingError(null);
    try {
      await onAddPocketListing(address);
      setNewListingAddress('');
      setIsAddingListing(false);
    } catch (err) {
      setAddListingError(err instanceof Error ? err.message : 'Failed to add pocket listing');
    } finally {
      setIsSavingListing(false);
    }
  };

  return (
    <Modal open={isOpen} onClose={onClose} maxWidth="2xl">
      {/* ============================================ */}
      {/* Top Section — Profile / Agent Metadata       */}
      {/* Only shows fields removed from the table:    */}
      {/* Licensed, License #, Last Contacted, Created  */}
      {/* ============================================ */}
      <div class="mb-6">
        <h2 class="font-bold text-xl mb-4">Agent Profile</h2>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Licensed</span>
            <p class="font-medium">{agent.state_licensed ? 'Yes' : 'No'}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">License #</span>
            <p class="font-medium">{agent.license_number || '-'}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Last Contacted</span>
            <p class="font-medium">
              {agent.last_contacted_at ? formatUTCDate(agent.last_contacted_at) : '-'}
            </p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Created At</span>
            <p class="font-medium">{formatUTCDate(agent.created_at)}</p>
          </div>
        </div>
      </div>

      {/* ============================================ */}
      {/* NEW: Inline Notes / Description Editor       */}
      {/* ============================================ */}
      <div class="mb-6 bg-base-200 p-4 rounded-lg">
        <div class="flex justify-between items-center mb-2">
          <h3 class="font-bold text-lg">Agent Notes</h3>
          {!isEditingNotes ? (
            <Button variant="neutral" outline size="xs" onClick={() => setIsEditingNotes(true)}>
              Edit Notes
            </Button>
          ) : (
            <div class="flex gap-2">
              <Button variant="ghost" size="xs" onClick={() => setIsEditingNotes(false)}>
                Cancel
              </Button>
              <Button variant="success" size="xs" onClick={handleSaveNotes}>
                Save
              </Button>
            </div>
          )}
        </div>

        {isEditingNotes ? (
          <TextArea
            className="bg-base-100"
            rows={4}
            value={notesDraft}
            onInput={(e: any) => setNotesDraft(e.target.value)}
            placeholder="Add details, market context, or background about this agent..."
          />
        ) : (
          <p class="text-sm whitespace-pre-wrap">
            {agent.description || <span class="text-base-content/50 italic">No notes added yet.</span>}
          </p>
        )}
      </div>

      {/* ============================================ */}
      {/* NEW: Upcoming Meeting Display                */}
      {/* ============================================ */}
      {event && (
        <Alert variant="info" icon={false} className="mb-6 flex-col items-start gap-1">
          <h3 class="font-bold text-lg flex items-center gap-2">
            📅 Upcoming Meeting
          </h3>
          <p class="font-medium">
            {new Date(event.event_time).toLocaleString(undefined, {
              weekday: 'short', month: 'short', day: 'numeric',
              hour: 'numeric', minute: '2-digit'
            })}
          </p>
          <p class="text-sm bg-base-100/50 p-2 rounded whitespace-pre-wrap mt-1 w-full">
            {event.notes || <span class="italic opacity-60">No notes provided for this meeting.</span>}
          </p>
        </Alert>
      )}

      {/* ============================================ */}
      {/* Action Buttons — Call, Text, Schedule, Trash */}
      {/* ============================================ */}
      <div class="flex flex-wrap gap-2 mb-6">
        <CallButton
          phoneNumber={agent.phone}
          label="Call"
          size="sm"
          metadata={{ agentId: agent.id }}
        />
        <a href={`sms:${agent.phone}`} class="btn btn-primary btn-sm">
          Text
        </a>
        <Button
          variant="neutral"
          outline
          size="sm"
          onClick={() => onScheduleMeeting(agent.id)}
        >
          {event ? 'Reschedule Meeting' : 'Schedule Meeting'}
        </Button>

        {/* NEW: Promote to Active Deals (Nurture Only) */}
        {agent.connection_status === 'Nurture' && (
          <Button
            variant="success"
            size="sm"
            onClick={() => onPromoteToActiveDeals(agent.id)}
          >
            Promote to Active Deals
          </Button>
        )}

        <Button
          variant="error"
          size="sm"
          className="ml-auto"
          onClick={() => {
            onClose();
            onDelete(agent.id);
          }}
        >
          Trash Agent
        </Button>
      </div>

      <div class="mb-6">
        <h3 class="font-bold text-lg mb-2">Call History</h3>
        <CallHistory agentId={agent.id} />
      </div>

      {/* ============================================ */}
      {/* Bottom Section — Agent Listing Properties     */}
      {/* ============================================ */}
      <div class="flex justify-between items-center mb-2">
        <h3 class="font-bold text-lg">Agent Listings</h3>
        {onAddPocketListing && !isAddingListing && (
          <Button variant="primary" outline size="xs" onClick={() => setIsAddingListing(true)}>
            + Add Pocket Listing
          </Button>
        )}
      </div>

      {/* Manual pocket-listing entry — creates an 'Agent Listing' lead */}
      {onAddPocketListing && isAddingListing && (
        <div class="card card-bordered bg-base-200 p-4 mb-3">
          <FormField label="Property Address">
            <TextInput
              type="text"
              placeholder="123 Main St, Nashville, TN"
              value={newListingAddress}
              onInput={(e: any) => setNewListingAddress(e.target.value)}
              onKeyDown={(e: any) => {
                if (e.key === 'Enter') handleAddListing();
              }}
              autoFocus
            />
          </FormField>
          {addListingError && (
            <Alert variant="error" className="mt-2">{addListingError}</Alert>
          )}
          <div class="flex justify-end gap-2 mt-3">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setIsAddingListing(false);
                setNewListingAddress('');
                setAddListingError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="xs"
              loading={isSavingListing}
              disabled={!newListingAddress.trim()}
              onClick={handleAddListing}
            >
              Add Listing
            </Button>
          </div>
        </div>
      )}

      {properties.length === 0 && !isAddingListing && (
        <div class="text-center py-6 text-base-content/50">
          No Agent Listing properties found for this agent.
        </div>
      )}

      <div class="space-y-3">
        {properties.map((prop) => (
          <div
            key={prop.id}
            class="card card-bordered bg-base-200 p-4"
          >
            <div class="flex justify-between items-center">
              <div>
                <p class="font-semibold">{prop.address}</p>
                {prop.listed_price != null && (
                  <p class="text-sm text-base-content/60">
                    ${prop.listed_price.toLocaleString()}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => onPromoteToLead(prop.id)}
              >
                Promote to Lead
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
