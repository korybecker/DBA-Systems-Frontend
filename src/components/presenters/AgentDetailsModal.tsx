/**
 * frontend/src/components/presenters/AgentDetailsModal.tsx
 *
 * Pure UI DaisyUI modal component that acts as the primary agent profile view.
 * Displays full agent metadata, Edit/Delete action buttons, and a list/grid
 * of the agent's Agent Listing properties with "Promote to Lead" action.
 */

import type { Lead } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import { CallHistory } from '../common/CallHistory';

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
  isOpen, agent, properties, event, onClose, onDelete, onPromoteToLead, onPromoteToActiveDeals, onScheduleMeeting, onSaveAgent
}: AgentDetailsModalProps) {

  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');

  useEffect(() => {
    if (agent) setNotesDraft(agent.description || '');
    setIsEditingNotes(false);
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

  return (
    <div className={`modal modal-open`} role={`dialog`} aria-modal={`true`}>
      <div className={`modal-box max-w-2xl`}>
        {/* Close button */}
        <button
          type={`button`}
          className={`btn btn-sm btn-circle btn-ghost absolute right-2 top-2`}
          onClick={onClose}
          aria-label={`Close`}
        >
          ✕
        </button>

        {/* ============================================ */}
        {/* Top Section — Profile / Agent Metadata       */}
        {/* Only shows fields removed from the table:    */}
        {/* Licensed, License #, Last Contacted, Created  */}
        {/* ============================================ */}
        <div className={`mb-6`}>
          <h2 className={`font-bold text-xl mb-4`}>Agent Profile</h2>

          <div className={`grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3`}>
            <div>
              <span className={`text-xs text-gray-500 uppercase tracking-wider`}>Licensed</span>
              <p className={`font-medium`}>{agent.state_licensed ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <span className={`text-xs text-gray-500 uppercase tracking-wider`}>License #</span>
              <p className={`font-medium`}>{agent.license_number || '-'}</p>
            </div>
            <div>
              <span className={`text-xs text-gray-500 uppercase tracking-wider`}>Last Contacted</span>
              <p className={`font-medium`}>
                {agent.last_contacted_at ? formatUTCDate(agent.last_contacted_at) : '-'}
              </p>
            </div>
            <div>
              <span className={`text-xs text-gray-500 uppercase tracking-wider`}>Created At</span>
              <p className={`font-medium`}>{formatUTCDate(agent.created_at)}</p>
            </div>
          </div>
        </div>

        {/* ============================================ */}
        {/* NEW: Inline Notes / Description Editor       */}
        {/* ============================================ */}
        <div className={`mb-6 bg-base-200 p-4 rounded-lg`}>
          <div className={`flex justify-between items-center mb-2`}>
            <h3 className={`font-bold text-lg`}>Agent Notes</h3>
            {!isEditingNotes ? (
               <button type="button" className={`btn btn-xs btn-outline`} onClick={() => setIsEditingNotes(true)}>
                 Edit Notes
               </button>
            ) : (
               <div className={`flex gap-2`}>
                 <button type="button" className={`btn btn-xs btn-ghost`} onClick={() => setIsEditingNotes(false)}>
                   Cancel
                 </button>
                 <button type="button" className={`btn btn-xs btn-success`} onClick={handleSaveNotes}>
                   Save
                 </button>
               </div>
            )}
          </div>
          
          {isEditingNotes ? (
            <textarea 
              className={`textarea textarea-bordered w-full bg-base-100`}
              rows={4}
              value={notesDraft}
              onInput={(e: any) => setNotesDraft(e.target.value)}
              placeholder="Add details, market context, or background about this agent..."
            />
          ) : (
            <p className={`text-sm whitespace-pre-wrap`}>
              {agent.description || <span className={`text-base-content/50 italic`}>No notes added yet.</span>}
            </p>
          )}
        </div>

        {/* ============================================ */}
        {/* NEW: Upcoming Meeting Display                */}
        {/* ============================================ */}
        {event && (
          <div className={`mb-6 bg-blue-50 border border-blue-200 p-4 rounded-lg text-blue-900`}>
            <h3 className={`font-bold text-lg mb-2 flex items-center gap-2`}>
              📅 Upcoming Meeting
            </h3>
            <p className={`font-medium mb-1`}>
              {new Date(event.event_time).toLocaleString(undefined, {
                weekday: 'short', month: 'short', day: 'numeric',
                hour: 'numeric', minute: '2-digit'
              })}
            </p>
            <p className={`text-sm bg-white/50 p-2 rounded whitespace-pre-wrap mt-2`}>
              {event.notes || <span className={`italic text-blue-900/50`}>No notes provided for this meeting.</span>}
            </p>
          </div>
        )}

        {/* ============================================ */}
        {/* Action Buttons — Call, Text, Schedule, Trash */}
        {/* ============================================ */}
        <div className={`flex flex-wrap gap-2 mb-6`}>
          <CallButton
            phoneNumber={agent.phone}
            label="Call"
            size="sm"
            metadata={{ agentId: agent.id }}
          />
          <a href={`sms:${agent.phone}`} className={`btn btn-primary btn-sm`}>
            Text
          </a>
          <button
            type={`button`}
            className={`btn btn-sm btn-outline`}
            onClick={() => onScheduleMeeting(agent.id)}
          >
            {event ? 'Reschedule Meeting' : 'Schedule Meeting'}
          </button>

          {/* NEW: Promote to Active Deals (Nurture Only) */}
          {agent.connection_status === 'Nurture' && (
            <button
              type={`button`}
              className={`btn btn-sm btn-success`}
              onClick={() => onPromoteToActiveDeals(agent.id)}
            >
              Promote to Active Deals
            </button>
          )}
          
          <button
            type={`button`}
            className={`btn btn-sm btn-error ml-auto`}
            onClick={() => {
              onClose();
              onDelete(agent.id);
            }}
          >
            Trash Agent
          </button>
        </div>

        <div class="mb-6">
          <h3 class="font-bold text-lg mb-2">Call History</h3>
          <CallHistory agentId={agent.id} />
        </div>

        {/* ============================================ */}
        {/* Bottom Section — Agent Listing Properties     */}
        {/* ============================================ */}
        <h3 className={`font-bold text-lg mb-2`}>Agent Listings</h3>

        {properties.length === 0 && (
          <div className={`text-center py-6 text-gray-500`}>
            No Agent Listing properties found for this agent.
          </div>
        )}

        <div className={`space-y-3`}>
          {properties.map((prop) => (
            <div
              key={prop.id}
              className={`card card-bordered bg-base-200 p-4`}
            >
              <div className={`flex justify-between items-center`}>
                <div>
                  <p className={`font-semibold`}>{prop.address}</p>
                  {prop.listed_price != null && (
                    <p className={`text-sm text-gray-500`}>
                      ${prop.listed_price.toLocaleString()}
                    </p>
                  )}
                </div>
                <button
                  type={`button`}
                  className={`btn btn-primary btn-sm`}
                  onClick={() => onPromoteToLead(prop.id)}
                >
                  Promote to Lead
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className={`modal-backdrop`} onClick={onClose}></div>
    </div>
  );
}
