/**
 * frontend/src/pages/LeadDetail.tsx
 *
 * Lead detail page (property info, agent, documents, call history).
 * Pure presentation — all state, side effects, and API calls live in
 * hooks/useLeadDetail.ts.
 */

import { useEffect, useState } from 'preact/hooks';
import { useSearch } from 'wouter-preact';
import { formatPrice, formatDateTime } from '../lib/format';
import { leadDisplayTitle } from '../lib/leads';
import { usableAgentEmail } from '../lib/email';
import { canCustomizeDocuments, canSendDraftOffers, canSendOfficialOffers } from '../lib/auth';
import { useLeadDetail } from '../hooks/useLeadDetail';
import { useOrgOperators } from '../hooks/useOrgOperators';
import { acquisitionMethodLabel, formatDateTime as formatRelationshipDateTime } from '../lib/relationships';
import { useLeadDocuments } from '../hooks/useLeadDocuments';
import { useLeadAdCreative } from '../hooks/useLeadAdCreative';
import { LEAD_SOURCES } from '../hooks/useLeads';
import { AgentCard } from '../components/presenters/AgentCard';
import { AdCreativeCard } from '../components/presenters/AdCreativeCard';
import { OwnerCard } from '../components/presenters/OwnerCard';
import { DocumentHistory } from '../components/presenters/DocumentHistory';
import { OfferModal } from '../components/presenters/OfferModal';
import { LeadHandoffCard } from '../components/presenters/LeadHandoffCard';
import { LeadDealWorkflowPanel } from '../components/containers/LeadDealWorkflowPanel';
import { CallHistory } from '../components/common/CallHistory';
import { ContactTimelineContainer } from '../components/containers/ContactTimelineContainer';
import { useOfferModalTarget } from '../hooks/useOfferModalTarget';
import { apiCreateRecordingAudioUrl, apiGetCallLogs } from '../api/client';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardActions,
  CardBody,
  CardTitle,
  FormField,
  LoadingBlock,
  Modal,
  SelectInput,
  TextArea,
  TextInput,
} from '../components/ui';
import type { Lead } from '../lib/types';

interface LeadDetailProps {
  params: { id: string };
}

function EditLeadModal({
  lead,
  isOpen,
  onClose,
  onSaved,
  isSaving,
}: {
  lead: Lead;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (updates: Record<string, unknown>) => Promise<void>;
  isSaving: boolean;
}) {
  const [address, setAddress] = useState('');
  const [listedPrice, setListedPrice] = useState('');
  const [beds, setBeds] = useState('');
  const [baths, setBaths] = useState('');
  const [sqft, setSqft] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [leadSource, setLeadSource] = useState('');
  const [notes, setNotes] = useState('');
  const [arvOverride, setArvOverride] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Re-populate from the lead every time the modal opens, so edits always
  // start from the freshest server state.
  useEffect(() => {
    if (!isOpen) return;
    setAddress(lead.address);
    setListedPrice(lead.listed_price !== null ? String(lead.listed_price) : '');
    setBeds(lead.beds !== null ? String(lead.beds) : '');
    setBaths(lead.baths !== null ? String(lead.baths) : '');
    setSqft(lead.sqft !== null ? String(lead.sqft) : '');
    setOwnerName(lead.owner_name ?? '');
    setOwnerPhone(lead.owner_phone ?? '');
    setLeadSource(lead.lead_source ?? '');
    setNotes(lead.notes ?? '');
    setArvOverride(lead.arv_override !== null ? String(lead.arv_override) : '');
    setError(null);
  }, [isOpen, lead]);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!address) return;
    setError(null);
    try {
      // Empty numeric/identity fields clear their column (explicit null);
      // the backend applies only the keys present in the body.
      await onSaved({
        address,
        listed_price: listedPrice === '' ? null : parseFloat(listedPrice),
        beds: beds === '' ? null : parseInt(beds, 10),
        baths: baths === '' ? null : parseFloat(baths),
        sqft: sqft === '' ? null : parseInt(sqft, 10),
        owner_name: ownerName === '' ? null : ownerName,
        owner_phone: ownerPhone === '' ? null : ownerPhone,
        lead_source: leadSource === '' ? null : leadSource,
        notes: notes === '' ? null : notes,
        arv_override: arvOverride === '' ? null : parseFloat(arvOverride),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save lead');
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Edit Lead"
      maxWidth="lg"
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="edit-lead-form"
            loading={isSaving}
            disabled={!address}
          >
            Save Lead
          </Button>
        </>
      }
    >
      {error && (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      )}

      <form id="edit-lead-form" onSubmit={handleSubmit}>
        <FormField label="Address *" className="mb-3">
          <TextInput
            type="text"
            placeholder="123 Main St"
            value={address}
            onInput={(e: any) => setAddress(e.currentTarget.value)}
            required
          />
        </FormField>

        <FormField label="Listed Price ($)" className="mb-3">
          <TextInput
            type="number"
            placeholder="250000"
            value={listedPrice}
            onInput={(e: any) => setListedPrice(e.currentTarget.value)}
            min="0"
            step="0.01"
          />
        </FormField>

        <FormField label="ARV Override ($)" className="mb-3">
          <TextInput
            type="number"
            placeholder="300000"
            value={arvOverride}
            onInput={(e: any) => setArvOverride(e.currentTarget.value)}
            min="0"
            step="0.01"
          />
        </FormField>

        <div class="grid grid-cols-3 gap-3">
          <FormField label="Beds" className="mb-3">
            <TextInput
              type="number"
              value={beds}
              onInput={(e: any) => setBeds(e.currentTarget.value)}
              min="0"
            />
          </FormField>
          <FormField label="Baths" className="mb-3">
            <TextInput
              type="number"
              value={baths}
              onInput={(e: any) => setBaths(e.currentTarget.value)}
              min="0"
              step="0.5"
            />
          </FormField>
          <FormField label="Sq Ft" className="mb-3">
            <TextInput
              type="number"
              value={sqft}
              onInput={(e: any) => setSqft(e.currentTarget.value)}
              min="0"
            />
          </FormField>
        </div>

        <FormField label="Owner Name" className="mb-3">
          <TextInput
            type="text"
            placeholder="Seller/owner name"
            value={ownerName}
            onInput={(e: any) => setOwnerName(e.currentTarget.value)}
          />
        </FormField>

        <FormField label="Owner Phone" className="mb-3">
          <TextInput
            type="text"
            placeholder="Seller/owner phone"
            value={ownerPhone}
            onInput={(e: any) => setOwnerPhone(e.currentTarget.value)}
          />
        </FormField>

        <FormField label="Lead Source" className="mb-3">
          <SelectInput
            value={leadSource}
            onChange={(e: any) => setLeadSource(e.currentTarget.value)}
          >
            <option value="">None</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src} value={src}>{src}</option>
            ))}
          </SelectInput>
        </FormField>

        <FormField label="Notes" className="mb-3">
          <TextArea
            rows={2}
            maxLength={4000}
            placeholder="Operator notes (calls, motivation, next steps)"
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
          />
        </FormField>
      </form>
    </Modal>
  );
}

export function LeadDetail({ params }: LeadDetailProps) {
  const search = useSearch();
  const searchParams = new URLSearchParams(search || '');
  const focusDealId = searchParams.get('deal');
  const focusTaskId = searchParams.get('task');
  const focusHandoffId = searchParams.get('dealHandoff') || searchParams.get('handoff');
  const {
    lead,
    agent,
    error,
    isLoading,
    isEditOpen,
    setIsEditOpen,
    isSavingEdit,
    handleSaveLead,
    isDeleting,
    handleDeleteLead,
    isRecordingVerbalOffer,
    handleRecordVerbalOffer,
    handleAssignLead,
    refreshLead,
    isOfferModalOpen,
    offerMode,
    openOfferModal,
    closeOfferModal,
    offerMessage,
    handleOfferSuccess,
  } = useLeadDetail(params.id);
  const { operators } = useOrgOperators();

  const documentHistory = useLeadDocuments(params.id);

  // Meta ad creative for an attributed Facebook lead (null/no-op otherwise).
  const adCreative = useLeadAdCreative(lead);

  // Shared OfferModal prop-bag (PR 4 §8.4); must precede the early returns so
  // the hook order stays stable while the lead loads.
  const offerTarget = useOfferModalTarget(
    lead
      ? {
          id: lead.id,
          source: lead.agent_id ? 'agents' : 'prospects',
          email: lead.owner_email,
          sellerName: lead.owner_name,
          agentName: agent?.full_name,
          agentEmail: usableAgentEmail(agent?.email),
        }
      : null,
  );

  if (isLoading) {
    return <LoadingBlock />;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  if (!lead) {
    return <Alert variant="error">Lead not found</Alert>;
  }

  // Off-market leads (Meta/Facebook ad leads and prospects from campaign
  // lists) have no listing agent, so the Agent / Broker card is replaced by the
  // seller's direct contact details. Without this, the card rendered an empty
  // "Direct to Seller" placeholder and the owner name/phone were only visible
  // in the edit modal.
  const showsOwnerContact =
    lead.lead_source === 'Facebook' || lead.kanban_stage === 'Prospect';

  // A draft is an email: the listing agent receives it when the lead has one,
  // and the seller receives it on an off-market lead with no agent.
  const hasOfferRecipient = !!(usableAgentEmail(agent?.email) || lead.owner_email);

  return (
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {offerMessage && (
        <div class="lg:col-span-2">
          <Alert variant="success">{offerMessage}</Alert>
        </div>
      )}
      {/* Left Column - Property Details */}
      <div class="space-y-6">
        <Card>
          <CardBody>
            <CardTitle size="2xl" className="mb-4">
              {leadDisplayTitle(lead)}
              {/* Facebook-ad provenance marker (A5 §2.2); card-title is a flex
                  row so the badge sits inline with the address. */}
              {lead.lead_source === 'Facebook' && (
                <Badge variant="info" size="sm" testId="facebook-source-badge">Facebook</Badge>
              )}
            </CardTitle>
            <div class="space-y-2">
              <div class="flex justify-between">
                <span class="text-base-content/60">Beds:</span>
                <span class="font-semibold">{lead.beds ?? 'N/A'}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-base-content/60">Baths:</span>
                <span class="font-semibold">{lead.baths ?? 'N/A'}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-base-content/60">Sq Ft:</span>
                <span class="font-semibold">{lead.sqft?.toLocaleString() ?? 'N/A'}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-base-content/60">Listed Price:</span>
                <span class="font-semibold text-primary">
                  {lead.listed_price != null ? formatPrice(lead.listed_price) : 'N/A'}
                </span>
              </div>
              {lead.arv_override !== null && (
                <div class="flex justify-between">
                  <span class="text-base-content/60">ARV Override:</span>
                  <span class="font-semibold text-secondary">
                    {formatPrice(lead.arv_override)}
                  </span>
                </div>
              )}
            </div>
            <CardActions class="mt-4">
              <Button
                variant="secondary"
                size="sm"
                data-testid="edit-lead-btn"
                onClick={() => setIsEditOpen(true)}
              >
                Edit
              </Button>
              <Button
                variant="error"
                size="sm"
                outline
                loading={isDeleting}
                data-testid="trash-lead-btn"
                onClick={handleDeleteLead}
              >
                Trash
              </Button>
              {/* Verbal offer: pipeline-neutral record; the backend enforces
                  one per lead, so this button and the power dialer can never
                  double-count. Once recorded it locks with the timestamp. */}
              <Button
                variant="success"
                size="sm"
                outline
                loading={isRecordingVerbalOffer}
                disabled={!!lead.verbal_offer_given_at}
                data-testid="verbal-offer-btn"
                onClick={handleRecordVerbalOffer}
              >
                {lead.verbal_offer_given_at
                  ? `✓ Verbal Offer Given · ${formatDateTime(lead.verbal_offer_given_at)}`
                  : 'Verbal Offer Given'}
              </Button>
              {/* Draft first for on-market listings, but the official envelope is a
                  separate action and stays available — a motivated agent may
                  accept an offer without ever receiving a draft. */}
              <Button
                variant="info"
                outline
                size="sm"
                data-testid="submit-draft-offer-btn"
                disabled={!hasOfferRecipient || !canSendDraftOffers.value}
                title={
                  !canSendDraftOffers.value
                    ? 'Draft offer dispatch requires explicit permission from an administrator'
                    : hasOfferRecipient
                      ? 'Email a draft purchase agreement for review'
                      : 'Add an agent or seller email to send a draft'
                }
                onClick={() => openOfferModal('draft')}
              >
                ⚡ Submit Draft Offer
              </Button>
              <Button
                variant="primary"
                size="sm"
                data-testid="submit-offer-btn"
                disabled={!canSendOfficialOffers.value}
                title={
                  !canSendOfficialOffers.value
                    ? 'Official offer dispatch requires explicit permission from an administrator'
                    : 'Send official offer envelope'
                }
                onClick={() => openOfferModal('official')}
              >
                ✍️ Send Official Offer
              </Button>
            </CardActions>
          </CardBody>
        </Card>

        {/* Phase 1: seller-prospect assignment + durable acquisition
            attribution. The assigned representative is DISTINCT from the
            property owner (seller) shown on the Owner/Agent card. */}
        <Card>
          <CardBody>
            <CardTitle size="lg" className="mb-3">Seller Prospect Assignment</CardTitle>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between gap-4" data-testid="lead-property-owner-row">
                <span class="text-base-content/60">Property Owner:</span>
                <span class="font-semibold" data-testid="lead-property-owner">
                  {lead.owner_name || 'Unknown'}
                  {lead.owner_phone ? ` · ${lead.owner_phone}` : ''}
                </span>
              </div>
              <div class="flex justify-between gap-4 items-center">
                <label class="text-base-content/60" for="lead-assigned-representative">
                  Assigned Representative:
                </label>
                <select
                  id="lead-assigned-representative"
                  class="select select-bordered select-sm max-w-56"
                  data-testid="lead-assigned-representative-select"
                  value={lead.assigned_representative_id ?? ''}
                  onChange={(e: any) => {
                    const value = e.currentTarget.value;
                    handleAssignLead(value || null);
                  }}
                >
                  <option value="">Unassigned</option>
                  {operators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.display_name || op.username}
                    </option>
                  ))}
                  {lead.assigned_representative_id &&
                    !operators.some((op) => op.id === lead.assigned_representative_id) && (
                      <option value={lead.assigned_representative_id}>
                        {lead.assigned_representative_name || 'Assigned representative'}
                      </option>
                    )}
                </select>
              </div>
              <div class="flex justify-between gap-4" data-testid="lead-acquisition-row">
                <span class="text-base-content/60">Original Acquisition:</span>
                <span class="font-semibold" data-testid="lead-acquisition">
                  {acquisitionMethodLabel(lead.acquisition_method)}
                  {lead.acquisition_source ? ` — ${lead.acquisition_source}` : ''}
                </span>
              </div>
              {lead.acquired_at && (
                <div class="flex justify-between gap-4">
                  <span class="text-base-content/60">Acquired:</span>
                  <span>{formatRelationshipDateTime(lead.acquired_at)}</span>
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        {/* Phase 5C: responsible acquisitions representative and handoff
            lifecycle are distinct from seller/agent relationship ownership. */}
        <LeadHandoffCard lead={lead} onLeadChanged={refreshLead} />

        {/* Phase 5D: acquisition release/readiness and independent departmental responsibilities. */}
        <LeadDealWorkflowPanel
          leadId={lead.id}
          onChanged={refreshLead}
          focusDealId={focusDealId}
          focusTaskId={focusTaskId}
          focusHandoffId={focusHandoffId}
        />

        {/* Operator/AI notes — where acquisitions read the ingested Meta form
            answers (Condition:/Timeline:/Occupancy:) and any duplicate-ad
            submission lines. whitespace-pre-wrap preserves the line breaks. */}
        {lead.notes && (
          <Card>
            <CardBody>
              <CardTitle>Notes</CardTitle>
              <p class="whitespace-pre-wrap text-sm text-base-content/80">{lead.notes}</p>
              {(lead.notes_updated_by_name || lead.notes_updated_by_operator_id) && (
                <p class="text-xs text-base-content/50 mt-1" data-testid="lead-notes-attribution">
                  Last edited by {lead.notes_updated_by_name || lead.notes_updated_by_operator_id}
                </p>
              )}
              {lead.agent_owner_name && (
                <p class="text-xs text-base-content/50 mt-1" data-testid="lead-agent-owner">
                  Agent owner: {lead.agent_owner_name}
                </p>
              )}
            </CardBody>
          </Card>
        )}
      </div>

      {/* Right Column - Actions */}
      <div class="space-y-6">
        {/* Which Meta ad copy the seller clicked (image/video). Renders only
            for an attributed Facebook lead. */}
        <AdCreativeCard {...adCreative} />

        {/* Off-market leads: owner contact card instead of Agent / Broker. */}
        {showsOwnerContact ? <OwnerCard lead={lead} /> : <AgentCard agent={agent} />}

        <DocumentHistory {...documentHistory} />

        <Card>
          <CardBody>
            <CardTitle>Call History</CardTitle>
            <CallHistory
              leadId={lead.id}
              loadCallLogs={apiGetCallLogs}
              createRecordingAudioUrl={apiCreateRecordingAudioUrl}
            />
          </CardBody>
        </Card>
      </div>

      <div class="lg:col-span-2" data-testid="lead-detail-timeline-section">
        <Card>
          <CardBody>
            <CardTitle>Activity Timeline</CardTitle>
            <ContactTimelineContainer contactType="lead" contactId={lead.id} />
          </CardBody>
        </Card>
      </div>

      <EditLeadModal
        lead={lead}
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSaved={handleSaveLead}
        isSaving={isSavingEdit}
      />

      {/* Draft / Official offer — the shared OfferModal, opened with this lead
          already selected (no entity picker) and only the requested action
          rendered. An on-market lead preloads its listing agent; off-market
          leads draft to the seller. */}
      <OfferModal
        isOpen={isOfferModalOpen}
        {...offerTarget}
        mode={offerMode ?? 'both'}
        agentId={lead.agent_id || undefined}
        canEditDocument={canCustomizeDocuments.value}
        onClose={closeOfferModal}
        onSuccess={(message) => {
          handleOfferSuccess(message);
          documentHistory.refetch();
        }}
      />
    </div>
  );
}
