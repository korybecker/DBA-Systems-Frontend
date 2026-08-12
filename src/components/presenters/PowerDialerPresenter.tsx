/**
 * frontend/src/components/presenters/PowerDialerPresenter.tsx
 *
 * Pure UI presenter for the Power Dialer.
 * Renders massive address, tel: link, disposition buttons, progress bar,
 * and list-complete summary — built on the unified ui/ primitives.
 */

import type { Lead } from '../../lib/types';
import type { CallStatus } from '../../context/TwilioVoiceContext.types';
import { CallButton } from '../common/CallButton';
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
  TextArea,
  TextInput,
  Toggle,
} from '../ui';

// ── Source-URL guard ─────────────────────────────────────────
// source_url is webhook-ingested (Zillow), so only render http(s) links —
// a javascript: href here would be a clickable XSS sink (OWASP A03).
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

export interface PowerDialerPresenterProps {
  currentLead: Lead | null;
  queueLength: number;
  currentIndex: number;
  progressPercent: number;
  loading: boolean;
  isTextMessageList?: boolean;
  notesDraft: string;

  autoDialEnabled: boolean;
  onToggleAutoDial: (enabled: boolean) => void;
  countdown: number | null;
  onPauseCountdown: () => void;

  callStatus?: CallStatus;
  isMuted?: boolean;
  onCall?: (phoneNumber: string) => void;
  onHangup?: () => void;
  onToggleMute?: () => void;

  onNotesChange: (notes: string) => void;
  onDisposition: (leadId: string, newStage: string) => void;
  onBack: () => void;
  onOpenFollowUpModal: (leadId: string) => void;
  onNoAnswer: (leadId: string) => void;
  onVerifyContact?: (leadId: string, name: string, phone: string) => void;
  onOpenOfferModal?: () => void;
  actionSuccessMessage?: string | null;
  onNextLead?: () => void;

  // ── Back / forward navigation ──────────────────────────────
  canGoBack: boolean;
  onGoBack: () => void;
  canGoForward: boolean;
  onGoForward: () => void;

  agentProperties?: Lead[];
  selectedPropertyId?: string | null;
  onSelectProperty?: (id: string) => void;
  isAddPropertyModalOpen?: boolean;
  setAddPropertyModalOpen?: (open: boolean) => void;
  newPropertyAddress?: string;
  setNewPropertyAddress?: (address: string) => void;
  onAddPocketListing?: () => void;

  // ── Agent email editing (agent lists only) ─────────────────
  isAgentList?: boolean;
  agentEmail?: string;
  onAgentEmailChange?: (email: string) => void;
  onSaveAgentEmail?: (agentId: string, email: string) => void;
  isSavingEmail?: boolean;
  emailSaveMessage?: string | null;
  emailSaveError?: boolean;
}

export function PowerDialerPresenter(props: PowerDialerPresenterProps) {
  const { currentLead, queueLength, currentIndex, progressPercent, loading, isTextMessageList, notesDraft, onNotesChange, onDisposition, onBack, onOpenFollowUpModal, onNoAnswer, onVerifyContact, onOpenOfferModal, callStatus, isMuted, onCall, onHangup, onToggleMute, actionSuccessMessage, onNextLead, canGoBack, onGoBack, canGoForward, onGoForward, autoDialEnabled, onToggleAutoDial, countdown, onPauseCountdown, agentProperties, selectedPropertyId, onSelectProperty, isAddPropertyModalOpen, setAddPropertyModalOpen, newPropertyAddress, setNewPropertyAddress, onAddPocketListing, isAgentList, agentEmail, onAgentEmailChange, onSaveAgentEmail, isSavingEmail, emailSaveMessage, emailSaveError } = props;

  const isCallActive = ['dialing', 'ringing', 'connected'].includes(callStatus || '');

  // ── Loading State ──────────────────────────────────────────
  if (loading) {
    return <LoadingBlock testId="power-dialer-presenter" />;
  }

  // ── List Complete (queue exhausted) ────────────────────────
  if (!currentLead && queueLength > 0) {
    return (
      <div class="flex flex-col items-center justify-center min-h-screen bg-base-200 p-8" data-testid="power-dialer-presenter">
        <Card class="shadow-xl max-w-md w-full text-center">
          <CardBody>
            <CardTitle size="2xl" className="text-3xl font-bold justify-center">List Complete</CardTitle>
            <p class="text-base-content/70 text-lg mt-2">
              You have dispositioned all {queueLength} leads in this list.
            </p>
            <CardActions class="justify-center mt-6">
              <Button
                variant="neutral"
                outline
                size="md"
                onClick={onGoBack}
                disabled={!canGoBack}
                aria-label="Go back to previous lead"
                data-testid="dialer-back-button"
              >
                ◀ Back
              </Button>
              <Button size="lg" onClick={onBack}>
                Back to Kanban
              </Button>
            </CardActions>
          </CardBody>
        </Card>
      </div>
    );
  }

  // ── Empty state (no leads loaded at all) ────────────────────
  if (!currentLead) {
    return (
      <div class="flex justify-center items-center h-64" data-testid="power-dialer-presenter">
        <p class="text-base-content/50 text-lg">No leads found for this list.</p>
      </div>
    );
  }

  // ── Parse potential contacts ───────────────────────────────
  let potentialContacts: Array<{ name: string; phones: string[] }> | null = null;
  if (currentLead.potential_contacts) {
    try {
      const parsed = JSON.parse(currentLead.potential_contacts);
      if (Array.isArray(parsed) && parsed.length > 0) {
        potentialContacts = parsed;
      }
    } catch {
      // Invalid JSON — fall through to standard view
    }
  }

  // ── Active Lead View ──────────────────────────────────────
  return (
    <div class="flex flex-col h-auto bg-base-200 p-4" data-testid="power-dialer-presenter">
      {/* Progress bar */}
      <div class="w-full mb-6">
        <progress
          class="progress progress-primary w-full"
          value={progressPercent}
          max="100"
          role="progressbar"
        ></progress>
        <div class="flex items-center justify-between text-sm text-base-content/70 mt-1">
          {/* ⚡ Auto-Dial Next Toggle */}
          <Toggle
            label="⚡ Auto-Dial Next:"
            size="sm"
            checked={autoDialEnabled}
            onChange={onToggleAutoDial}
          />

          {/* Countdown Indicator */}
          {countdown !== null && (
            <div class="flex items-center gap-2 text-warning font-bold animate-pulse">
              <span>Calling next in {countdown}s...</span>
              <Button
                variant="warning"
                outline
                size="xs"
                onClick={onPauseCountdown}
              >
                ⏸️ Pause
              </Button>
            </div>
          )}

          <div class="flex items-center gap-2">
            <Button
              variant="neutral"
              outline
              size="xs"
              class="btn-circle"
              onClick={onGoBack}
              disabled={!canGoBack}
              aria-label="Go to previous lead"
              title="Previous lead"
              data-testid="dialer-back-button"
            >
              ◀
            </Button>
            <span class="min-w-[5rem] text-center">
              {currentIndex + 1} of {queueLength}
            </span>
            <Button
              variant="neutral"
              outline
              size="xs"
              class="btn-circle"
              onClick={onGoForward}
              disabled={!canGoForward}
              aria-label="Skip to next lead"
              title="Next lead"
              data-testid="dialer-forward-button"
            >
              ▶
            </Button>
          </div>
        </div>
      </div>

      {/* Lead Card */}
      <Card class="shadow-xl flex-1" testId="dialer-card">
        <CardBody class="items-center text-center">
          {/* Massive property address — suppressed in agent mode, where the
              agent name moves into the left column of the identity/listings
              row below (name + email left, listed properties right). */}
          {!isAgentList && (
            <h1 class="text-2xl md:text-4xl font-bold mb-2" data-testid="dialer-address">{currentLead.address}</h1>
          )}

          {potentialContacts ? (
            // ── Potential Contacts View (Staging) ────────────────
            <>
              {potentialContacts.map((contact) => (
                <div class="w-full mb-4" key={contact.name}>
                  <p class="text-xl font-semibold text-base-content/80 mb-2">{contact.name}</p>
                  <div class="flex flex-wrap gap-2 justify-center">
                    {contact.phones.map((phone) => (
                      <div class="flex items-center gap-2" key={phone}>
                        {isTextMessageList ? (
                          <a
                            href={`sms:${phone}`}
                            class="btn btn-outline btn-primary btn-sm"
                          >
                            💬 {phone}
                          </a>
                        ) : (
                          <CallButton
                            phoneNumber={phone}
                            label={phone}
                            size="sm"
                            className="btn-outline"
                            metadata={{ leadId: currentLead.id }}
                          />
                        )}
                        <Button
                          variant="success"
                          size="sm"
                          onClick={() => onVerifyContact?.(currentLead.id, contact.name, phone)}
                        >
                          Verify
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : (
            // ── Standard Verified View ───────────────────────────
            <>
              {isAgentList ? (
                // ── Agent layout: identity left, listings right ────────────
                // Every Agent Listing lead gets its own compact card here —
                // previously only the latest listing surfaced, via the
                // LATERAL-join "📍 Listed Property" owner_name banner.
                <div class="w-full flex flex-col md:flex-row gap-6 mb-6">
                  {/* Left column: agent name + email editor */}
                  <div class="flex-1 text-left">
                    <h1 class="text-2xl md:text-4xl font-bold mb-4" data-testid="dialer-address">{currentLead.address}</h1>

                    {/* Agent Email Editor */}
                    <div class="w-full max-w-xl">
                      <FormField label="Agent Email" className="text-left">
                        <div class="flex gap-2">
                          <TextInput
                            type="email"
                            placeholder="agent@example.com"
                            value={agentEmail || ''}
                            onInput={(e: any) => onAgentEmailChange?.(e.target.value)}
                            data-testid="agent-email-input"
                          />
                          <Button
                            variant="primary"
                            onClick={() => onSaveAgentEmail?.(currentLead.id, agentEmail || '')}
                            loading={!!isSavingEmail}
                            disabled={!agentEmail?.trim()}
                            data-testid="save-email-button"
                          >
                            Save Email
                          </Button>
                        </div>
                      </FormField>
                      {emailSaveMessage && (
                        <p
                          class={`text-sm mt-1 ${emailSaveError ? 'text-error' : 'text-success'}`}
                          data-testid="email-save-message"
                        >
                          {emailSaveMessage}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right column: one compact card per listed property */}
                  <div class="flex-1 text-left">
                    <h3 class="font-bold text-lg mb-2">Listed Properties</h3>
                    {(agentProperties ?? []).length === 0 ? (
                      <p class="text-sm text-base-content/60 italic">No listed properties found for this agent.</p>
                    ) : (
                      <div class="flex flex-col gap-2">
                        {(agentProperties ?? []).map((prop) => (
                          <div
                            key={prop.id}
                            class="bg-base-100 rounded-md px-3 py-2 shadow-sm border border-base-300 text-sm leading-snug"
                            data-testid="listed-property-card"
                          >
                            {/* Address, ($price) and the Zillow source link flow
                                inline — no forced wraps, so the card stays one
                                compact line wherever the address length allows.
                                listed_price is dollars on the wire (LeadResponse
                                cents→dollars validator), same convention as
                                AgentDetailsModal. */}
                            <span class="font-semibold">📍 {prop.address}</span>
                            {prop.listed_price != null && prop.listed_price > 0 && (
                              <span class="text-base-content/70"> (${Math.round(prop.listed_price).toLocaleString()})</span>
                            )}
                            {prop.source_url && isHttpUrl(prop.source_url) && (
                              <a
                                href={prop.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open listing source in a new tab"
                                data-testid="listed-property-source-link"
                                class="inline-block ml-2 align-middle"
                              >
                                <Badge variant="accent" size="sm" className="gap-1">
                                  Zillow ↗
                                </Badge>
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                // ── Prospect identity (owner name / listed-property banner) ──
                <>
                  {currentLead.owner_name?.startsWith('📍 Listed Property:') ? (
                    <Alert variant="info" icon={false} className="py-2 px-4 mb-6 shadow-sm font-semibold text-lg max-w-xl">
                      <span class="inline-flex items-center justify-center gap-3 flex-wrap">
                        <span>{currentLead.owner_name}</span>
                        {/* Source-link tag: opens the listed property's source_url (Zillow)
                            in a new tab. Populated in agent mode from the agents
                            LATERAL join (property_source_url → currentLead.source_url). */}
                        {currentLead.source_url && isHttpUrl(currentLead.source_url) && (
                          <a
                            href={currentLead.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open listing source in a new tab"
                            data-testid="listed-property-source-link"
                          >
                            <Badge variant="accent" size="sm" className="gap-1">
                              Zillow ↗
                            </Badge>
                          </a>
                        )}
                      </span>
                    </Alert>
                  ) : (
                    <p class="text-xl text-base-content/80 mb-6">{currentLead.owner_name}</p>
                  )}
                </>
              )}

              {/* Dynamic Property Association UI for Agents */}
              {currentLead.address.includes('(Agent)') && agentProperties && (
                <div class="w-full bg-base-200 rounded-lg p-4 mb-6 text-left border border-base-300">
                  <h3 class="font-bold text-lg mb-3">Associated Properties</h3>
                  {agentProperties.length === 0 ? (
                    <p class="text-sm text-base-content/60 italic mb-4">No properties found for this agent.</p>
                  ) : (
                    <div class="flex flex-col gap-2 mb-4">
                      {agentProperties.map((prop) => (
                        <label key={prop.id} class="cursor-pointer flex items-center gap-3 bg-base-100 rounded-md p-3 shadow-sm border border-transparent hover:border-primary transition-colors">
                          <input
                            type="radio"
                            name="selectedProperty"
                            class="radio radio-primary radio-sm"
                            checked={selectedPropertyId === prop.id}
                            onChange={() => onSelectProperty?.(prop.id)}
                          />
                          <span class="label-text font-semibold text-base">{prop.address}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <Button
                    variant="primary"
                    outline
                    size="sm"
                    block
                    className="shadow-sm"
                    onClick={() => setAddPropertyModalOpen?.(true)}
                  >
                    + Add Pocket Listing
                  </Button>
                </div>
              )}

              {isTextMessageList ? (
                <a
                  href={`sms:${currentLead.owner_phone}`}
                  class="btn btn-primary btn-lg btn-block text-2xl py-6 mb-8"
                >
                  💬 Text {currentLead.owner_phone}
                </a>
              ) : isCallActive ? (
                // ✅ NEW: Active Call UI
                <div class="flex gap-4 w-full mb-8">
                  <Button
                    variant={isMuted ? 'warning' : 'neutral'}
                    size="lg"
                    className="flex-1 text-xl"
                    onClick={onToggleMute}
                  >
                    {isMuted ? '🎙️ Unmute' : '🎙️ Mute'}
                  </Button>
                  <Button
                    variant="error"
                    size="lg"
                    className="flex-2 text-2xl py-4"
                    onClick={onHangup}
                  >
                    🛑 End Call ({callStatus === 'connected' ? 'Live' : callStatus})
                  </Button>
                </div>
              ) : (
                // ✅ UPDATED: Click-to-Call button (Replaces the standard <a> tel link)
                // Note the '|| '\'\'' fallback to satisfy TypeScript
                <Button
                  variant="success"
                  size="lg"
                  block
                  className="text-2xl py-6 mb-8"
                  onClick={() => onCall?.(currentLead.owner_phone || '')}
                >
                  📞 Call {currentLead.owner_phone}
                </Button>
              )}
            </>
          )}

          {/* NEW: Inline Notes Editor */}
          <div class="w-full mb-6">
            <TextArea
              className="bg-base-200 text-base"
              rows={4}
              placeholder="Type notes, context, or details during the call..."
              value={notesDraft}
              onInput={(e: any) => onNotesChange(e.target.value)}
            />
          </div>

          {/* Disposition buttons */}
          {/* ✅ SUCCESS BANNER & NEXT LEAD BUTTON */}
          {actionSuccessMessage ? (
            <div class="w-full flex flex-col gap-4">
              <Alert variant="success" icon={false} className="text-lg font-semibold shadow-md">
                ✅ {actionSuccessMessage}
              </Alert>
              <div class="flex flex-col sm:flex-row gap-3 w-full">
                <Button
                  variant="warning"
                  outline
                  className="flex-1"
                  onClick={() => onOpenFollowUpModal(currentLead.id)}
                >
                  Follow-up
                </Button>
                <Button
                  size="lg"
                  className="flex-1 text-xl py-4"
                  onClick={onNextLead}
                >
                  Next Lead ➔
                </Button>
              </div>
            </div>
          ) : (
            /* Standard Disposition buttons */
            <div class="flex flex-col sm:flex-row gap-3 w-full">
              <Button
                variant="error"
                outline
                className="flex-1"
                onClick={() => onDisposition(currentLead.id, 'Dead')}
              >
                Dead
              </Button>
              <Button
                variant="warning"
                outline
                className="flex-1"
                onClick={() => onOpenFollowUpModal(currentLead.id)}
              >
                Follow-up
              </Button>
              {onOpenOfferModal && (
                <Button
                  variant="success"
                  className="flex-1"
                  onClick={onOpenOfferModal}
                >
                  ⚡ Send Cash Offer
                </Button>
              )}
              <Button
                className="flex-1"
                onClick={() => onDisposition(currentLead.id, 'Ingested')}
              >
                Qualify to Lead
              </Button>
              {!isTextMessageList && (
                <Button
                  variant="neutral"
                  outline
                  className="flex-1"
                  onClick={() => onNoAnswer(currentLead.id)}
                >
                  No Answer
                </Button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Add Pocket Listing Modal */}
      <Modal
        open={!!isAddPropertyModalOpen}
        onClose={() => setAddPropertyModalOpen?.(false)}
        title="Add Pocket Listing"
        className="text-left"
        actions={
          <>
            <Button variant="ghost" onClick={() => setAddPropertyModalOpen?.(false)}>
              Cancel
            </Button>
            <Button disabled={!newPropertyAddress} onClick={onAddPocketListing}>
              Create & Select
            </Button>
          </>
        }
      >
        <FormField label="Property Address" className="mb-6">
          <TextInput
            type="text"
            placeholder="123 Main St, Nashville, TN"
            value={newPropertyAddress}
            onInput={(e: any) => setNewPropertyAddress?.(e.target.value)}
            autoFocus
          />
        </FormField>
      </Modal>
    </div>
  );
}
