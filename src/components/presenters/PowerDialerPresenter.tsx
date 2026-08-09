/**
 * frontend/src/components/presenters/PowerDialerPresenter.tsx
 *
 * Pure UI presenter for the Power Dialer.
 * Renders massive address, tel: link, disposition buttons, progress bar,
 * and list-complete summary — all with DaisyUI / Tailwind classes only.
 */

import type { Lead } from '../../lib/types';
import type { CallStatus } from '../../context/TwilioVoiceContext.types';
import { CallButton } from '../common/CallButton';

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

  agentProperties?: Lead[];
  selectedPropertyId?: string | null;
  onSelectProperty?: (id: string) => void;
  isAddPropertyModalOpen?: boolean;
  setAddPropertyModalOpen?: (open: boolean) => void;
  newPropertyAddress?: string;
  setNewPropertyAddress?: (address: string) => void;
  onAddPocketListing?: () => void;
}

export function PowerDialerPresenter(props: PowerDialerPresenterProps) {
  const { currentLead, queueLength, currentIndex, progressPercent, loading, isTextMessageList, notesDraft, onNotesChange, onDisposition, onBack, onOpenFollowUpModal, onNoAnswer, onVerifyContact, onOpenOfferModal, callStatus, isMuted, onCall, onHangup, onToggleMute, actionSuccessMessage, onNextLead, autoDialEnabled, onToggleAutoDial, countdown, onPauseCountdown, agentProperties, selectedPropertyId, onSelectProperty, isAddPropertyModalOpen, setAddPropertyModalOpen, newPropertyAddress, setNewPropertyAddress, onAddPocketListing } = props;

  const isCallActive = ['dialing', 'ringing', 'connected'].includes(callStatus || '');

  // ── Loading State ──────────────────────────────────────────
  if (loading) {
    return (
      <div class="flex justify-center items-center h-64" data-testid="power-dialer-presenter">
        <span class="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  // ── List Complete (queue exhausted) ────────────────────────
  if (!currentLead && queueLength > 0) {
    return (
      <div class="flex flex-col items-center justify-center min-h-screen bg-base-200 p-8" data-testid="power-dialer-presenter">
        <div class="card bg-base-100 shadow-xl max-w-md w-full text-center">
          <div class="card-body">
            <h2 class="card-title text-3xl font-bold justify-center">List Complete</h2>
            <p class="text-base-content/70 text-lg mt-2">
              You have dispositioned all {queueLength} leads in this list.
            </p>
            <div class="card-actions justify-center mt-6">
              <button class="btn btn-primary btn-lg" onClick={onBack}>
                Back to Kanban
              </button>
            </div>
          </div>
        </div>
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
          <div class="flex items-center gap-2">
            <span class="font-bold">⚡ Auto-Dial Next:</span>
            <input
              type="checkbox"
              class="toggle toggle-primary toggle-sm"
              checked={autoDialEnabled}
              onChange={(e: any) => onToggleAutoDial(e.target.checked)}
            />
          </div>

          {/* Countdown Indicator */}
          {countdown !== null && (
            <div class="flex items-center gap-2 text-warning font-bold animate-pulse">
              <span>Calling next in {countdown}s...</span>
              <button
                type="button"
                class="btn btn-xs btn-outline btn-warning"
                onClick={onPauseCountdown}
              >
                ⏸️ Pause
              </button>
            </div>
          )}

          <span>
            {currentIndex + 1} of {queueLength}
          </span>
        </div>
      </div>

      {/* Lead Card */}
      <div class="card bg-base-100 shadow-xl flex-1" data-testid="dialer-card">
        <div class="card-body items-center text-center">
          {/* Massive property address */}
          <h1 class="text-2xl md:text-4xl font-bold mb-2" data-testid="dialer-address">{currentLead.address}</h1>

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
                        <button
                          class="btn btn-success btn-sm"
                          onClick={() => onVerifyContact?.(currentLead.id, contact.name, phone)}
                        >
                          Verify
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : (
            // ── Standard Verified View ───────────────────────────
            <>
              {/* Owner name */}
              {/* Owner / Property Context Banner */}
              {currentLead.owner_name?.startsWith('📍 Listed Property:') ? (
                <div class="alert alert-info py-2 px-4 mb-6 shadow-sm font-semibold text-lg max-w-xl">
                  <span>{currentLead.owner_name}</span>
                </div>
              ) : (
                <p class="text-xl text-base-content/80 mb-6">{currentLead.owner_name}</p>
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
                  <button
                    class="btn btn-sm btn-outline btn-primary w-full shadow-sm"
                    onClick={() => setAddPropertyModalOpen?.(true)}
                  >
                    + Add Pocket Listing
                  </button>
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
                  <button
                    class={`btn btn-lg flex-1 text-xl ${isMuted ? 'btn-warning' : 'btn-neutral'}`}
                    onClick={onToggleMute}
                  >
                    {isMuted ? '🎙️ Unmute' : '🎙️ Mute'}
                  </button>
                  <button
                    class="btn btn-error btn-lg flex-2 text-2xl py-4"
                    onClick={onHangup}
                  >
                    🛑 End Call ({callStatus === 'connected' ? 'Live' : callStatus})
                  </button>
                </div>
              ) : (
                // ✅ UPDATED: Click-to-Call button (Replaces the standard <a> tel link)
                // Note the '|| '\'\'' fallback to satisfy TypeScript
                <button
                  class="btn btn-success btn-lg btn-block text-2xl py-6 mb-8"
                  onClick={() => onCall?.(currentLead.owner_phone || '')}
                >
                  📞 Call {currentLead.owner_phone}
                </button>
              )}
            </>
          )}

          {/* NEW: Inline Notes Editor */}
          <div class="w-full mb-6">
            <textarea
              class="textarea textarea-bordered w-full bg-base-200 text-base"
              rows={4}
              placeholder="Type notes, context, or details during the call..."
              value={notesDraft}
              onInput={(e: any) => onNotesChange(e.target.value)}
            ></textarea>
          </div>

          {/* Disposition buttons */}
          {/* ✅ SUCCESS BANNER & NEXT LEAD BUTTON */}
          {actionSuccessMessage ? (
            <div class="w-full flex flex-col gap-4">
              <div class="alert alert-success text-lg font-semibold shadow-md">
                <span>✅ {actionSuccessMessage}</span>
              </div>
              <div class="flex flex-col sm:flex-row gap-3 w-full">
                <button
                  class="btn btn-outline btn-warning flex-1"
                  onClick={() => onOpenFollowUpModal(currentLead.id)}
                >
                  Follow-up
                </button>
                <button
                  class="btn btn-primary btn-lg flex-1 text-xl py-4"
                  onClick={onNextLead}
                >
                  Next Lead ➔
                </button>
              </div>
            </div>
          ) : (
            /* Standard Disposition buttons */
            <div class="flex flex-col sm:flex-row gap-3 w-full">
              <button
                class="btn btn-outline btn-error flex-1"
                onClick={() => onDisposition(currentLead.id, 'Dead')}
              >
                Dead
              </button>
              <button
                class="btn btn-outline btn-warning flex-1"
                onClick={() => onOpenFollowUpModal(currentLead.id)}
              >
                Follow-up
              </button>
              {onOpenOfferModal && (
                <button
                  class="btn btn-success flex-1"
                  onClick={onOpenOfferModal}
                >
                  ⚡ Send Cash Offer
                </button>
              )}
              <button
                class="btn btn-primary flex-1"
                onClick={() => onDisposition(currentLead.id, 'Ingested')}
              >
                Qualify to Lead
              </button>
              {!isTextMessageList && (
                <button
                  class="btn btn-outline btn-neutral flex-1"
                  onClick={() => onNoAnswer(currentLead.id)}
                >
                  No Answer
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {/* Add Pocket Listing Modal */}
      {isAddPropertyModalOpen && (
        <div class="modal modal-open">
          <div class="modal-box text-left">
            <h3 class="font-bold text-xl mb-4">Add Pocket Listing</h3>
            <div class="form-control mb-6">
              <label class="label"><span class="label-text font-semibold">Property Address</span></label>
              <input
                type="text"
                class="input input-bordered w-full"
                placeholder="123 Main St, Nashville, TN"
                value={newPropertyAddress}
                onInput={(e: any) => setNewPropertyAddress?.(e.target.value)}
                autoFocus
              />
            </div>
            <div class="modal-action">
              <button class="btn btn-ghost" onClick={() => setAddPropertyModalOpen?.(false)}>Cancel</button>
              <button class="btn btn-primary" disabled={!newPropertyAddress} onClick={onAddPocketListing}>
                Create & Select
              </button>
            </div>
          </div>
          <div class="modal-backdrop" onClick={() => setAddPropertyModalOpen?.(false)}></div>
        </div>
      )}
    </div>
  );
}
