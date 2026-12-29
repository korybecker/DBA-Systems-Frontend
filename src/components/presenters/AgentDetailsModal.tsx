/**
 * frontend/src/components/presenters/AgentDetailsModal.tsx
 *
 * Pure UI DaisyUI modal component that acts as the primary agent profile view.
 * Displays full agent metadata (editable inline name, phone, brokerage, email,
 * licensed flag, license number, and licensed-in location via a single Edit
 * button), inline notes, upcoming-meeting alert, action buttons
 * (Call/Text/Schedule/Nurture/Call Again/Submit Offer/Trash), call history, and
 * the agent's Agent Listing properties with a Zillow source link (same pattern
 * as the Power Dialer). Agent status changes via a select: moving an agent to
 * Cold / Nurture / Active Deals is the modal's pipeline action. The explicit
 * Nurture button is disabled when a follow-up is already scheduled, and Call
 * Again is the cold caller's list-only re-dial queue (no calendar event).
 * 'No Answer' is NOT selectable here — only the power dialer may move an agent
 * onto the No-Answer list (it alone increments the bounded no_answer_count).
 * Submit Offer hands off to the page-level OfferModal (which replaces this
 * modal). "Promote to Lead" listing actions remain the dialer's.
 * Built on the unified ui/ design-system primitives (theme-safe colors only).
 */

import type { AgentEmailStatus, AgentStatusAction, Lead } from '../../lib/types';
import type { ComponentChildren } from 'preact';
import type { CampaignList } from '../../api/client';
import { formatDateTimeShort, formatPrice } from '../../lib/format';
import {
  AGENT_EMAIL_STATUS_LABELS,
  resolveAgentEmailStatus,
  usableAgentEmail,
  validateAgentEmailInput,
} from '../../lib/email';
import { Link } from 'wouter-preact';
import { CallButton } from '../common/CallButton';
import { CallHistory } from '../common/CallHistory';
import { AGENT_CALL_AGAIN_LIST_ID } from '../../api/client';
import { CampaignListPicker } from '../common/CampaignListPicker';
import { customAgentLists } from '../../lib/campaignLists';
import {
  acquisitionMethodLabel,
  describeMaintenance,
  formatDateTime,
  normalizeRelationshipStatus,
} from '../../lib/relationships';
import { Alert, Badge, Button, FormField, Modal, SelectInput, TextArea, TextInput, Toggle, type BadgeVariant } from '../ui';

import { useState, useEffect } from 'preact/hooks';

interface Agent {
  id: string;
  full_name: string;
  phone: string;
  phone_secondary?: string | null;
  phone_type?: string | null;
  brokerage?: string | null;
  email: string | null;
  email_status?: AgentEmailStatus | null;
  state_licensed: boolean;
  license_number: string | null;
  licensed_city?: string | null;
  licensed_state?: string | null;
  connection_status: string;
  list_id?: string | null;
  description?: string | null;
  owner_operator_id?: string | null;
  owner_name?: string | null;
  notes_updated_by_operator_id?: string | null;
  notes_updated_by_name?: string | null;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
  relationship_status?: string | null;
  relationship_established_at?: string | null;
  relationship_status_changed_at?: string | null;
  relationship_status_reason?: string | null;
  relationship_status_notes?: string | null;
  last_meaningful_interaction_at?: string | null;
  next_check_in_at?: string | null;
  maintenance_interval_days?: number | null;
  maintenance_due_at?: string | null;
  maintenance_overdue?: boolean;
  next_commitment_at?: string | null;
  commitment_pending?: boolean;
  commitment_overdue?: boolean;
  pending_commitments?: import('../../lib/types').PendingCommitment[];
  meaningful_interactions?: import('../../lib/types').MeaningfulInteractionRecord[];
  acquisition_method?: string | null;
  acquisition_source?: string | null;
  acquired_by_name?: string | null;
  acquired_at?: string | null;
  referring_external?: string | null;
  campaign_memberships?: import('../../lib/types').CampaignMembership[];
}

interface AgentDetailsModalProps {
  isOpen: boolean;
  agent: Agent | null;
  properties: Lead[];
  event?: any | null;
  onClose: () => void;
  onDelete: (agentId: string) => void;
  onChangeStatus: (
    agentId: string,
    status: AgentStatusAction,
    reason?: string,
    notes?: string,
  ) => void | Promise<void>;
  durableCampaigns?: CampaignList[];
  onUpdateCheckIn?: (nextCheckInAt: string | null) => void | Promise<void>;
  onRecordMeaningfulInteraction?: () => void | Promise<void>;
  onAddMembership?: (campaignListId: string) => void | Promise<void>;
  onRemoveMembership?: (campaignListId: string) => void | Promise<void>;
  /**
   * Campaign-list picker (custom lists only). Optional so the modal keeps
   * working on surfaces that do not supply the list data.
   */
  campaignLists?: CampaignList[];
  onAssignCampaignList?: (agentId: string, listId: string) => void | Promise<void>;
  onCreateCampaignList?: (name: string) => Promise<CampaignList>;
  onScheduleMeeting: (agentId: string) => void;
  /**
   * Cold-caller re-dial queue (Agent: Call Again). Kept separate from the
   * calendar follow-up: no event is created. Optional so read-only consumers
   * can omit the action.
   */
  onSendToCallAgain?: (agentId: string) => void | Promise<void>;
  /**
   * Hand off to the page-level Offer modal. The parent closes this details
   * modal first so the offer replaces it rather than stacking on top.
   */
  onSubmitOffer?: (agentId: string) => void;
  /**
   * Persist agent field updates (profile fields, description) via PATCH.
   * Async handlers are awaited — throw/reject to keep the inline editor open
   * with the draft intact and surface the failure.
   */
  onSaveAgent?: (agentId: string, updates: any) => void | Promise<void>;
  /**
   * Manual pocket-listing entry (mirrors the Power Dialer's "+ Add Pocket
   * Listing" flow). Optional so existing consumers without the handler keep
   * the read-only listings view. Reject/throw to keep the form open.
   */
  onAddPocketListing?: (address: string) => void | Promise<void>;
  /**
   * Call-history handlers injected by the owning page (PR 4 §8.5). The widget
   * no longer calls the API itself; when both are supplied the call-history
   * section renders.
   */
  loadCallLogs?: (params: { leadId?: string | null; agentId?: string | null }) => Promise<import('../../api/client').CallLog[]>;
  createRecordingAudioUrl?: (recordingSid: string) => Promise<string>;
  /** Relationship ownership controls (migration 089, optional). */
  operators?: import('../../api/client').OrgOperator[];
  currentOperatorId?: string | null;
  onUpdateOwner?: (ownerOperatorId: string | null) => void | Promise<void>;
  /** Phase 5A unified contact timeline slot (wired by the owning container). */
  timeline?: ComponentChildren;
}

const STATUS_OPTIONS: AgentStatusAction[] = ['Cold', 'Nurture', 'Active', 'Dormant', 'Disqualified'];

// The API client surfaces RFC 7807 bodies as raw JSON inside the APIError
// message; parse out the human-readable detail when present so 409
// duplicate-email / 422 validation failures render as plain text.
function getErrorMessage(err: unknown): string {
  if (!(err instanceof Error) || !err.message) {
    return 'Something went wrong. Please try again.';
  }
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — fall through to the raw message.
  }
  return err.message;
}

// source_url is webhook-ingested (Zillow), so only render http(s) links —
// defensive XSS guard for a URL that may contain arbitrary scraped text.
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

// The selectable status is the agent's connection_status only. 'No Answer' was
// removed from this control: only the power dialer may move an agent onto the
// No-Answer list (it alone increments the bounded no_answer_count), so an agent
// that currently sits there simply shows its connection_status.
function getAgentStatus(agent: Agent): AgentStatusAction {
  return (agent.connection_status as AgentStatusAction) || 'Cold';
}

function getStatusBadgeVariant(status: string): BadgeVariant {
  switch (normalizeRelationshipStatus(status)) {
    case 'Active': return 'success';
    case 'Nurture': return 'warning';
    case 'Dormant': return 'info';
    case 'Disqualified': return 'error';
    default: return 'ghost';
  }
}

/**
 * Format a date string as local "Mon D, YYYY". Prefer local getters so a
 * timezone-aware ISO (created_at / last_contacted_at carry +00:00) lands on
 * the viewer's calendar day rather than the UTC day.
 */
function formatLocalDate(dateString: string): string {
  const date = new Date(dateString);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function AgentDetailsModal({
  isOpen, agent, properties, event, onClose, onDelete, onChangeStatus, onSendToCallAgain, campaignLists, onAssignCampaignList, onCreateCampaignList, onScheduleMeeting, onSubmitOffer, onSaveAgent, onAddPocketListing, loadCallLogs, createRecordingAudioUrl, operators = [], currentOperatorId = null, onUpdateOwner, durableCampaigns = [], onUpdateCheckIn, onRecordMeaningfulInteraction, onAddMembership, onRemoveMembership, timeline
}: AgentDetailsModalProps) {

  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [ownerSaving, setOwnerSaving] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  // ── Inline profile edit state ─────────────────────────────
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState({
    full_name: '',
    phone: '',
    brokerage: '',
    email: '',
    state_licensed: false,
    license_number: '',
    licensed_city: '',
    licensed_state: '',
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // ── Status-change state ───────────────────────────────────
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // ── Call Again state ──────────────────────────────────────
  const [isSendingCallAgain, setIsSendingCallAgain] = useState(false);
  const [callAgainError, setCallAgainError] = useState<string | null>(null);

  // ── Custom campaign-list state ────────────────────────────
  const [isChangingList, setIsChangingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // ── Manual pocket-listing entry state ─────────────────────
  const [isAddingListing, setIsAddingListing] = useState(false);
  const [newListingAddress, setNewListingAddress] = useState('');
  const [isSavingListing, setIsSavingListing] = useState(false);
  const [addListingError, setAddListingError] = useState<string | null>(null);

  useEffect(() => {
    if (agent) {
      setNotesDraft(agent.description || '');
    }
    setIsEditingNotes(false);
    setIsSavingNotes(false);
    setNotesError(null);
    // Reset the profile editor whenever a different agent is opened.
    setIsEditingProfile(false);
    setIsSavingProfile(false);
    setProfileError(null);
    // Reset the add-listing form whenever a different agent is opened.
    setIsAddingListing(false);
    setNewListingAddress('');
    setAddListingError(null);
    setIsChangingStatus(false);
    setStatusError(null);
    // Reset the Call Again action whenever a different agent is opened.
    setIsSendingCallAgain(false);
    setCallAgainError(null);
    setIsChangingList(false);
    setListError(null);
  }, [agent]);

  if (!isOpen || !agent) return null;

  const currentStatus = getAgentStatus(agent);
  const displayEmail = usableAgentEmail(agent.email);
  const emailStatus = resolveAgentEmailStatus(agent);
  const emailStatusVariant: BadgeVariant =
    emailStatus === 'verified' ? 'success' : emailStatus === 'bounced' ? 'error' : 'ghost';

  // Await the save so a failed PATCH keeps the editor open with the draft
  // intact and shows the server's message (parent re-throws on failure).
  const handleSaveNotes = async () => {
    if (!onSaveAgent) {
      setIsEditingNotes(false);
      return;
    }
    setIsSavingNotes(true);
    setNotesError(null);
    try {
      await onSaveAgent(agent.id, { description: notesDraft });
      setIsEditingNotes(false);
    } catch (err) {
      setNotesError(getErrorMessage(err));
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleCancelNotesEdit = () => {
    if (isSavingNotes) return;
    setNotesDraft(agent.description || '');
    setIsEditingNotes(false);
    setNotesError(null);
  };

  const updateProfileDraft = (patch: Partial<typeof profileDraft>) =>
    setProfileDraft((prev) => ({ ...prev, ...patch }));

  const startProfileEdit = () => {
    setProfileDraft({
      full_name: agent.full_name || '',
      phone: agent.phone || '',
      brokerage: agent.brokerage || '',
      email: usableAgentEmail(agent.email) || '',
      state_licensed: !!agent.state_licensed,
      license_number: agent.license_number || '',
      licensed_city: agent.licensed_city || '',
      licensed_state: agent.licensed_state || '',
    });
    setProfileError(null);
    setIsEditingProfile(true);
  };

  // Normalize to lower/strip before sending so local state matches what the
  // backend stores (AgentUpdateRequest lowercases emails server-side).
  const handleSaveProfile = async () => {
    const fullName = profileDraft.full_name.trim();
    const phone = profileDraft.phone.trim();
    const emailInput = profileDraft.email.trim().toLowerCase();
    const licensedState = profileDraft.licensed_state.trim().toUpperCase();
    if (!fullName || !phone) {
      setProfileError('Name and phone are required.');
      return;
    }
    const emailError = validateAgentEmailInput(emailInput);
    if (emailError) {
      setProfileError(emailError);
      return;
    }
    // Blank clears the address on the server (status -> unknown); a genuine
    // address is recorded against the existing agent id (never duplicated).
    const email = emailInput || null;
    if (licensedState && licensedState.length !== 2) {
      setProfileError('Licensed state must be a 2-letter abbreviation.');
      return;
    }
    if (!onSaveAgent) {
      setIsEditingProfile(false);
      return;
    }
    setIsSavingProfile(true);
    setProfileError(null);
    try {
      await onSaveAgent(agent.id, {
        full_name: fullName,
        phone,
        brokerage: profileDraft.brokerage.trim() || null,
        email,
        state_licensed: profileDraft.state_licensed,
        license_number: profileDraft.license_number.trim() || null,
        licensed_city: profileDraft.licensed_city.trim() || null,
        licensed_state: licensedState || null,
      });
      setIsEditingProfile(false);
    } catch (err) {
      setProfileError(getErrorMessage(err));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCancelProfileEdit = () => {
    if (isSavingProfile) return;
    setIsEditingProfile(false);
    setProfileError(null);
  };

  // Fire the status change immediately; keep the select disabled until the
  // parent applies the update (or re-enables it on rejection).
  const ownerProfile = agent.owner_operator_id
    ? operators.find((op) => op.id === agent.owner_operator_id)
    : undefined;
  const ownerLabel = agent.owner_name
    || ownerProfile?.display_name
    || ownerProfile?.username
    || agent.owner_operator_id
    || null;

  const handleOwnerChange = async (nextOwnerId: string | null) => {
    if (!onUpdateOwner || ownerSaving) return;
    setOwnerSaving(true);
    setOwnerError(null);
    try {
      await onUpdateOwner(nextOwnerId);
    } catch (err) {
      setOwnerError(getErrorMessage(err));
    } finally {
      setOwnerSaving(false);
    }
  };

  const handleChangeStatus = async (status: AgentStatusAction) => {
    if (!agent) return;
    let reason: string | undefined;
    if (status === 'Disqualified') {
      const entered = window.prompt('Reason for disqualifying this relationship (required):');
      if (entered === null) return;
      reason = entered.trim();
      if (!reason) {
        setStatusError('A reason is required when disqualifying a relationship.');
        return;
      }
    }
    setIsChangingStatus(true);
    setStatusError(null);
    try {
      await onChangeStatus(agent.id, status, reason);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to change agent status');
    } finally {
      setIsChangingStatus(false);
    }
  };

  // Call Again is list-only: the agent keeps its connection_status and no
  // calendar event is created. Distinct from Schedule Meeting (which does).
  const handleCallAgain = async () => {
    if (!onSendToCallAgain || isSendingCallAgain) return;
    setIsSendingCallAgain(true);
    setCallAgainError(null);
    try {
      await onSendToCallAgain(agent.id);
    } catch (err) {
      setCallAgainError(getErrorMessage(err));
    } finally {
      setIsSendingCallAgain(false);
    }
  };

  // Move the agent into a custom campaign list. The parent closes this modal
  // when the agent leaves the currently-viewed list; otherwise it stays open
  // with the picker re-enabled.
  const handleChangeCampaignList = async (listId: string) => {
    if (!onAssignCampaignList || isChangingList) return;
    if (listId === agent.list_id) return;
    setIsChangingList(true);
    setListError(null);
    try {
      await onAssignCampaignList(agent.id, listId);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to move agent to campaign list');
    } finally {
      setIsChangingList(false);
    }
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
      {/* ============================================ */}
      <div class="mb-6">
        <h2 class="font-bold text-xl mb-1 flex items-center justify-between gap-3">
          <span class="truncate" title={agent.full_name}>{agent.full_name}</span>
          <Badge variant={getStatusBadgeVariant(currentStatus)} className="shrink-0">{currentStatus}</Badge>
        </h2>
        <div class="flex items-center justify-between gap-2 mb-4">
          <p class="text-xs text-base-content/60 uppercase tracking-wider">Agent Profile</p>
          {onSaveAgent && !isEditingProfile && (
            <button
              type="button"
              class="btn btn-ghost btn-xs"
              onClick={startProfileEdit}
              data-testid="agent-profile-edit-btn"
            >
              Edit
            </button>
          )}
        </div>

        {isEditingProfile ? (
          <div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <FormField label="Full Name">
                <TextInput
                  type="text"
                  value={profileDraft.full_name}
                  onInput={(e: any) => updateProfileDraft({ full_name: e.currentTarget.value })}
                  placeholder="Jane Smith"
                  autoFocus
                  data-testid="agent-edit-name"
                />
              </FormField>
              <FormField label="Phone">
                <TextInput
                  type="tel"
                  value={profileDraft.phone}
                  onInput={(e: any) => updateProfileDraft({ phone: e.currentTarget.value })}
                  placeholder="(615) 555-0123"
                  data-testid="agent-edit-phone"
                />
              </FormField>
              <FormField label="Brokerage">
                <TextInput
                  type="text"
                  value={profileDraft.brokerage}
                  onInput={(e: any) => updateProfileDraft({ brokerage: e.currentTarget.value })}
                  placeholder="Brokerage name"
                  data-testid="agent-edit-brokerage"
                />
              </FormField>
              <FormField label="Email (optional)">
                <TextInput
                  type="email"
                  value={profileDraft.email}
                  onInput={(e: any) => updateProfileDraft({ email: e.currentTarget.value })}
                  onKeyDown={(e: any) => {
                    if (e.key === 'Enter') handleSaveProfile();
                    if (e.key === 'Escape') handleCancelProfileEdit();
                  }}
                  placeholder="agent@example.com"
                  data-testid="agent-edit-email"
                />
              </FormField>
              <FormField label="License #">
                <TextInput
                  type="text"
                  value={profileDraft.license_number}
                  onInput={(e: any) => updateProfileDraft({ license_number: e.currentTarget.value })}
                  placeholder="License number"
                  data-testid="agent-edit-license-number"
                />
              </FormField>
              <FormField label="Licensed In">
                <div class="grid grid-cols-[1fr_5rem] gap-2">
                  <TextInput
                    type="text"
                    value={profileDraft.licensed_city}
                    onInput={(e: any) => updateProfileDraft({ licensed_city: e.currentTarget.value })}
                    placeholder="City"
                    data-testid="agent-edit-licensed-city"
                  />
                  <TextInput
                    type="text"
                    value={profileDraft.licensed_state}
                    onInput={(e: any) =>
                      updateProfileDraft({ licensed_state: e.currentTarget.value.toUpperCase() })
                    }
                    placeholder="ST"
                    maxLength={2}
                    data-testid="agent-edit-licensed-state"
                  />
                </div>
              </FormField>
              <div class="sm:col-span-2">
                <Toggle
                  label="Licensed"
                  checked={profileDraft.state_licensed}
                  onChange={(checked) => updateProfileDraft({ state_licensed: checked })}
                  size="sm"
                  testId="agent-edit-licensed"
                />
              </div>
            </div>
            {profileError && <Alert variant="error" className="mt-3">{profileError}</Alert>}
            <div class="flex gap-2 mt-3">
              <Button
                variant="success"
                size="xs"
                loading={isSavingProfile}
                disabled={isSavingProfile}
                onClick={handleSaveProfile}
                data-testid="agent-profile-save-btn"
              >
                Save
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleCancelProfileEdit}
                disabled={isSavingProfile}
                data-testid="agent-profile-cancel-btn"
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Phone</span>
              <p class="font-medium flex items-center gap-2">
                <span>{agent.phone || '-'}</span>
                {agent.phone_type && (
                  <Badge
                    variant={
                      agent.phone_type === 'broker'
                        ? 'warning'
                        : agent.phone_type === 'directory'
                          ? 'info'
                          : 'ghost'
                    }
                    size="xs"
                  >
                    {agent.phone_type === 'broker'
                      ? 'Broker'
                      : agent.phone_type === 'directory'
                        ? 'Directory'
                        : 'Direct'}
                  </Badge>
                )}
              </p>
              {agent.phone_secondary && (
                <p class="text-xs text-base-content/60 mt-1">
                  Alt: {agent.phone_secondary}
                </p>
              )}
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Brokerage</span>
              <p class="font-medium">{agent.brokerage || '-'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Email</span>
              <p class="font-medium break-words flex items-center gap-2 flex-wrap">
                {displayEmail ? (
                  <>
                    <span>{displayEmail}</span>
                    <Badge variant={emailStatusVariant} size="xs">
                      {AGENT_EMAIL_STATUS_LABELS[emailStatus]}
                    </Badge>
                  </>
                ) : (
                  <>
                    <span class="text-base-content/60 font-normal" data-testid="agent-email-not-provided">
                      Email not provided
                    </span>
                    {onSaveAgent && (
                      <button
                        type="button"
                        class="btn btn-ghost btn-xs"
                        onClick={startProfileEdit}
                        data-testid="agent-add-email-btn"
                      >
                        Add email
                      </button>
                    )}
                  </>
                )}
              </p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Licensed</span>
              <p class="font-medium">{agent.state_licensed ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">License #</span>
              <p class="font-medium">{agent.license_number || '-'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Licensed In</span>
              <p class="font-medium">
                {agent.licensed_city || agent.licensed_state
                  ? [agent.licensed_city, agent.licensed_state].filter(Boolean).join(', ')
                  : '-'}
              </p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Relationship Owner</span>
              <div class="mt-1" data-testid="agent-details-owner">
                <p class="font-medium flex items-center gap-2">
                  {ownerLabel ? (
                    <>
                      <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-content text-[10px] font-semibold" aria-hidden="true">
                        {ownerLabel.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?'}
                      </span>
                      <span data-testid="agent-details-owner-name">{ownerLabel}</span>
                    </>
                  ) : (
                    <span class="text-base-content/50 font-normal">Unassigned</span>
                  )}
                </p>
                {onUpdateOwner && (
                  <div class="flex flex-wrap items-center gap-2 mt-2">
                    {!agent.owner_operator_id && currentOperatorId && (
                      <Button
                        variant="primary"
                        outline
                        size="xs"
                        loading={ownerSaving}
                        onClick={() => handleOwnerChange(currentOperatorId)}
                        data-testid="agent-take-ownership-btn"
                      >
                        Take ownership
                      </Button>
                    )}
                    {agent.owner_operator_id && currentOperatorId === agent.owner_operator_id && (
                      <Button
                        variant="ghost"
                        size="xs"
                        loading={ownerSaving}
                        onClick={() => handleOwnerChange(null)}
                        data-testid="agent-release-ownership-btn"
                      >
                        Release ownership
                      </Button>
                    )}
                    {operators.length > 0 && (
                      <select
                        class="select select-bordered select-xs"
                        value=""
                        disabled={ownerSaving}
                        aria-label="Reassign relationship owner"
                        data-testid="agent-reassign-owner-select"
                        onChange={(e: any) => {
                          const value = e.currentTarget.value;
                          if (value) handleOwnerChange(value);
                          e.currentTarget.value = '';
                        }}
                      >
                        <option value="">Reassign owner…</option>
                        {operators.map((op) => (
                          <option key={op.id} value={op.id}>{op.display_name || op.username}</option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
                {ownerError && <Alert variant="error" className="mt-2 text-xs">{ownerError}</Alert>}
              </div>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Last Contacted</span>
              <p class="font-medium">
                {agent.last_contacted_at ? formatLocalDate(agent.last_contacted_at) : '-'}
              </p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Created At</span>
              <p class="font-medium">{formatLocalDate(agent.created_at)}</p>
            </div>
          </div>
        )}

        {/* Status change — convenient pipeline move from the profile view */}
        <div class="mt-4 flex flex-col sm:flex-row sm:items-end gap-3">
          <div class="w-full sm:w-64">
            <FormField
              label="Relationship Status"
              hint="Updates the relationship only — never changes campaign memberships, ownership you already hold, or follow-ups."
            >
              <SelectInput
                value={currentStatus}
                disabled={isChangingStatus}
                onChange={(e: any) => handleChangeStatus(e.currentTarget.value as AgentStatusAction)}
              >
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </SelectInput>
            </FormField>
          </div>
          {statusError && (
            <Alert variant="error" className="flex-1">{statusError}</Alert>
          )}
          {onAssignCampaignList && onCreateCampaignList && (
            <div class="w-full sm:w-80">
              <FormField
                label="Campaign List"
                hint="Sets the agent's current campaign. Campaign memberships are managed below."
              >
                <CampaignListPicker
                  lists={customAgentLists(campaignLists ?? [])}
                  value={agent.list_id ?? null}
                  onSelect={handleChangeCampaignList}
                  onCreate={onCreateCampaignList}
                  placeholder={agent.list_id ? 'System list' : 'No list'}
                  disabled={isChangingList}
                  testId="agent-details-custom-list"
                />
              </FormField>
              {listError && <Alert variant="error" className="mt-2">{listError}</Alert>}
            </div>
          )}
        </div>

        {/* Phase 1 relationship lifecycle + acquisition + maintenance + memberships */}
        <div class="mt-4 p-4 rounded-lg bg-base-200" data-testid="agent-relationship-section">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 class="font-bold">Relationship</h3>
            {onRecordMeaningfulInteraction && (
              <Button
                variant="primary"
                outline
                size="xs"
                data-testid="agent-meaningful-interaction-btn"
                onClick={() => onRecordMeaningfulInteraction()}
              >
                Log Conversation
              </Button>
            )}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Acquisition</span>
              <p class="font-medium" data-testid="agent-acquisition-method">
                {acquisitionMethodLabel(agent.acquisition_method)}
                {agent.acquisition_source ? ` — ${agent.acquisition_source}` : ''}
              </p>
              {agent.acquired_at && (
                <p class="text-xs text-base-content/60">
                  {formatDateTime(agent.acquired_at)}
                  {agent.acquired_by_name ? ` · ${agent.acquired_by_name}` : ''}
                </p>
              )}
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Last Meaningful Interaction</span>
              <p class="font-medium" data-testid="agent-last-meaningful">
                {agent.last_meaningful_interaction_at
                  ? formatDateTime(agent.last_meaningful_interaction_at)
                  : 'None recorded'}
              </p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Commitments &amp; Check-in</span>
              <p class="font-medium" data-testid="agent-maintenance">
                {describeMaintenance(agent).commitmentSummary}
              </p>
              <p class="text-xs text-base-content/60" data-testid="agent-checkin-status">
                {describeMaintenance(agent).checkInLabel}
              </p>
              {agent.next_check_in_at && (
                <p class="text-xs text-base-content/60">Explicit check-in override set</p>
              )}
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Next Check-in Override</span>
              {onUpdateCheckIn ? (
                <input
                  type="date"
                  class="input input-bordered input-sm w-full mt-1"
                  data-testid="agent-checkin-input"
                  value={(agent.next_check_in_at || '').slice(0, 10)}
                  onChange={(e: any) => {
                    const value = e.currentTarget.value;
                    onUpdateCheckIn(value ? new Date(`${value}T12:00:00`).toISOString() : null);
                  }}
                />
              ) : (
                <p class="font-medium">{agent.next_check_in_at ? formatDateTime(agent.next_check_in_at) : '—'}</p>
              )}
            </div>
          </div>
          {(agent.pending_commitments ?? []).length > 0 && (
            <div class="mt-4" data-testid="agent-pending-commitments">
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Scheduled Commitments</span>
              <div class="space-y-1 mt-1">
                {(agent.pending_commitments ?? []).map((commitment) => (
                  <div
                    key={commitment.id}
                    class={`flex flex-wrap items-center justify-between gap-2 rounded px-2 py-1 text-sm ${
                      commitment.is_overdue ? 'bg-error/10' : 'bg-base-100'
                    }`}
                    data-testid={`agent-commitment-${commitment.id}`}
                  >
                    <div class="flex flex-wrap items-center gap-2">
                      <Badge variant={commitment.is_overdue ? 'error' : 'info'} size="sm">
                        {commitment.is_overdue
                          ? `Overdue · ${formatDateTime(commitment.event_time)}`
                          : `Upcoming · ${formatDateTime(commitment.event_time)}`}
                      </Badge>
                      {commitment.notes && (
                        <span class="text-xs text-base-content/70 truncate max-w-72">{commitment.notes}</span>
                      )}
                    </div>
                    <div class="text-xs text-base-content/60">
                      Scheduled by {commitment.scheduled_by_name || 'Unknown'}
                      {' · '}
                      Assigned to {commitment.assigned_operator_name || 'Unassigned'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div class="mt-4">
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Campaign Memberships</span>
            <div class="flex flex-wrap items-center gap-2 mt-1" data-testid="agent-campaign-memberships">
              {(agent.campaign_memberships ?? []).length === 0 && (
                <span class="text-sm text-base-content/50">Not in any campaigns</span>
              )}
              {(agent.campaign_memberships ?? []).map((membership) => (
                <span key={membership.id} class="badge badge-outline gap-1">
                  {membership.campaign_list_name || membership.campaign_list_id}
                  {onRemoveMembership && (
                    <button
                      type="button"
                      class="ml-1 text-base-content/60 hover:text-error"
                      aria-label={`Remove from ${membership.campaign_list_name || membership.campaign_list_id}`}
                      onClick={() => onRemoveMembership(membership.campaign_list_id)}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            {onAddMembership && durableCampaigns.length > 0 && (
              <select
                class="select select-bordered select-xs mt-2"
                value=""
                data-testid="agent-add-membership-select"
                aria-label="Add to campaign"
                onChange={(e: any) => {
                  const value = e.currentTarget.value;
                  if (value) onAddMembership(value);
                  e.currentTarget.value = '';
                }}
              >
                <option value="">Add to campaign…</option>
                {durableCampaigns
                  .filter(
                    (campaign) =>
                      !(agent.campaign_memberships ?? []).some(
                        (m) => m.campaign_list_id === campaign.id,
                      ),
                  )
                  .map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>{campaign.name}</option>
                  ))}
              </select>
            )}
          </div>
          <div class="mt-4">
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Recent Conversations</span>
            {(agent.meaningful_interactions ?? []).length === 0 ? (
              <p class="text-sm text-base-content/50 mt-1" data-testid="agent-conversations-empty">
                No conversations logged yet.
              </p>
            ) : (
              <ul class="space-y-1 mt-1" data-testid="agent-conversations-list">
                {(agent.meaningful_interactions ?? []).slice(0, 5).map((interaction) => (
                  <li key={interaction.id} class="text-sm flex flex-wrap items-baseline gap-2">
                    <Badge variant="ghost" size="xs">
                      {interaction.source_label ||
                        (interaction.source_type === 'call'
                          ? 'Call'
                          : interaction.source_type === 'sms'
                            ? 'SMS'
                            : 'Manual conversation')}
                    </Badge>
                    <span class="text-xs text-base-content/60">
                      {formatDateTime(interaction.occurred_at)}
                      {interaction.logged_by_name ? ` · ${interaction.logged_by_name}` : ''}
                    </span>
                    {interaction.notes && (
                      <span class="text-base-content/80 break-words">{interaction.notes}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* ============================================ */}
      {/* Inline Notes / Description Editor            */}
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
              <Button
                variant="ghost"
                size="xs"
                onClick={handleCancelNotesEdit}
                disabled={isSavingNotes}
              >
                Cancel
              </Button>
              <Button
                variant="success"
                size="xs"
                onClick={handleSaveNotes}
                loading={isSavingNotes}
                disabled={isSavingNotes}
              >
                Save
              </Button>
            </div>
          )}
        </div>

        {(agent.notes_updated_by_name || agent.notes_updated_by_operator_id) && (
          <p class="text-xs text-base-content/50 mb-2" data-testid="agent-notes-attribution">
            Last edited by {agent.notes_updated_by_name || agent.notes_updated_by_operator_id}
          </p>
        )}
        {isEditingNotes ? (
          <>
            <TextArea
              className="bg-base-100"
              rows={4}
              value={notesDraft}
              onInput={(e: any) => setNotesDraft(e.target.value)}
              placeholder="Add details, market context, or background about this agent..."
            />
            {notesError && <Alert variant="error" className="mt-2">{notesError}</Alert>}
          </>
        ) : (
          <p class="text-sm whitespace-pre-wrap">
            {agent.description || <span class="text-base-content/50 italic">No notes added yet.</span>}
          </p>
        )}
      </div>

      {/* ============================================ */}
      {/* Upcoming Meeting Display                     */}
      {/* ============================================ */}
      {event && (() => {
        const eventDt = new Date(event.event_time);
        const isOverdue = !Number.isNaN(eventDt.getTime()) && eventDt.getTime() < Date.now();
        return (
          <Alert
            variant={isOverdue ? 'warning' : 'info'}
            icon={false}
            className="mb-6 flex-col items-start gap-1"
          >
            <h3 class="font-bold text-lg flex items-center gap-2">
              {isOverdue ? 'Overdue Meeting' : 'Upcoming Meeting'}
            </h3>
            <p class="font-medium">
              {formatDateTimeShort(event.event_time)}
            </p>
            <p class="text-xs text-base-content/60">
              Scheduled by{' '}
              {event.assigned_by_operator_name || event.created_by_operator_name || event.operator_id || 'Unknown'}
              {' · '}
              Assigned to {event.assigned_operator_name || 'Unassigned'}
            </p>
            <p class="text-sm bg-base-100/50 p-2 rounded whitespace-pre-wrap mt-1 w-full">
              {event.notes || <span class="italic opacity-60">No notes provided for this meeting.</span>}
            </p>
          </Alert>
        );
      })()}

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
        <Link
          href={`/messages?contact=agent:${encodeURIComponent(agent.id)}&name=${encodeURIComponent(agent.full_name)}&phone=${encodeURIComponent(agent.phone)}`}
          class="btn btn-primary btn-sm"
        >
          💬 Text
        </Link>
        <Button
          variant="neutral"
          outline
          size="sm"
          onClick={() => onScheduleMeeting(agent.id)}
        >
          {event ? 'Reschedule Meeting' : 'Schedule Meeting'}
        </Button>

        {/* Opens the shared Offer modal for this agent (the parent closes this
            details modal first so the offer replaces it). */}
        {onSubmitOffer && (
          <Button
            variant="primary"
            size="sm"
            data-testid="agent-submit-offer-btn"
            onClick={() => onSubmitOffer(agent.id)}
          >
            ⚡ Submit Offer
          </Button>
        )}

        {/* Explicit relationship action — independent of follow-ups and
            campaign membership. */}
        <Button
          variant="warning"
          outline
          size="sm"
          data-testid="agent-nurture-btn"
          disabled={isChangingStatus || normalizeRelationshipStatus(currentStatus) === 'Nurture'}
          title={
            normalizeRelationshipStatus(currentStatus) === 'Nurture'
              ? 'Agent relationship is already Nurture.'
              : 'Set relationship status to Nurture.'
          }
          onClick={() => handleChangeStatus('Nurture')}
        >
          Nurture
        </Button>
        {onSendToCallAgain && (
          <Button
            variant="neutral"
            outline
            size="sm"
            data-testid="agent-call-again-btn"
            disabled={isSendingCallAgain || agent.list_id === AGENT_CALL_AGAIN_LIST_ID}
            title={
              agent.list_id === AGENT_CALL_AGAIN_LIST_ID
                ? 'Agent is already in the Call Again list.'
                : 'Move to the Call Again list for an employee re-dial.'
            }
            onClick={handleCallAgain}
          >
            Call Again
          </Button>
        )}

        <Button
          variant="error"
          size="sm"
          className="ml-auto"
          onClick={() => onDelete(agent.id)}
        >
          Trash Agent
        </Button>
      </div>

      {callAgainError && (
        <Alert variant="error" className="mb-4">{callAgainError}</Alert>
      )}

      <div class="mb-6">
        <h3 class="font-bold text-lg mb-2">Call History</h3>
        {loadCallLogs && createRecordingAudioUrl && (
          <CallHistory
            agentId={agent.id}
            loadCallLogs={loadCallLogs}
            createRecordingAudioUrl={createRecordingAudioUrl}
          />
        )}
      </div>

      {timeline && (
        <div class="mb-6 border-t border-base-300 pt-4" data-testid="agent-details-timeline-section">
          <h3 class="font-bold text-lg mb-2">Activity Timeline</h3>
          {timeline}
        </div>
      )}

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
            <div class="flex justify-between items-center gap-2">
              <div>
                <p class="font-semibold">{prop.address}</p>
                {prop.listed_price != null && (
                  <p class="text-sm text-base-content/60">
                    {formatPrice(prop.listed_price)}
                  </p>
                )}
              </div>
              {/* Zillow source link — same rendering as the Power Dialer's
                  listed-property card. The listing's source_url is captured by
                  the bookmarklet scraper at scrape time. */}
              {prop.source_url && isHttpUrl(prop.source_url) && (
                <a
                  href={prop.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open listing source in a new tab"
                  class="inline-block shrink-0 align-middle"
                >
                  <Badge variant="accent" size="sm" className="gap-1">
                    Zillow ↗
                  </Badge>
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
