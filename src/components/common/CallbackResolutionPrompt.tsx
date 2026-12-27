/**
 * frontend/src/components/common/CallbackResolutionPrompt.tsx
 *
 * Global Phase 2C lightweight post-call callback resolution bar. Appears after
 * an applicable connected callback (inbound employee answer or outbound return)
 * and offers Resolve, Schedule Next, Keep Outstanding, and Dismiss. Unanswered
 * outbound attempts are handled in TwilioVoiceContext without this prompt.
 * Uses permanent callback lifecycle APIs shared with Phase 2D.
 */

import { useCallbackResolutionPrompt } from '../../hooks/useCallbackResolutionPrompt';
import { DISMISSAL_REASON_LABELS } from '../../lib/calls';
import { Alert, Badge, Button, SelectInput, TextInput } from '../ui';

export function CallbackResolutionPrompt() {
  const {
    prompt,
    note,
    setNote,
    busy,
    error,
    dismissOpen,
    setDismissOpen,
    dismissReason,
    setDismissReason,
    dismissNotes,
    setDismissNotes,
    spokeWithContact,
    setSpokeWithContact,
    close,
    handleResolve,
    handleKeep,
    handleScheduleNext,
    handleDismiss,
  } = useCallbackResolutionPrompt();

  if (!prompt) return null;

  return (
    <div
      class="fixed inset-x-0 bottom-0 z-[9999] flex justify-center p-3 pointer-events-none"
      data-testid="callback-resolution-prompt"
    >
      <div class="card bg-base-100 border border-base-300 shadow-2xl w-full max-w-3xl pointer-events-auto">
        <div class="card-body p-3 sm:p-4 gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <Badge variant="warning" size="sm">Callback call ended</Badge>
              <span class="text-sm font-semibold">{prompt.label || 'Callback'}</span>
              <span class="text-xs text-base-content/60">
                Resolve, schedule next, keep outstanding, or dismiss.
              </span>
            </div>
            <Button variant="ghost" size="xs" onClick={close} disabled={busy}>
              Close
            </Button>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          {!dismissOpen ? (
            <div class="flex flex-col sm:flex-row gap-2">
              <TextInput
                value={note}
                placeholder="Optional internal note"
                aria-label="Callback resolution note"
                onInput={(e: any) => setNote(e.currentTarget.value)}
                data-testid="callback-prompt-note"
              />
              <label class="flex items-center gap-2 text-xs whitespace-nowrap px-1">
                <input
                  type="checkbox"
                  class="checkbox checkbox-xs"
                  checked={spokeWithContact}
                  onChange={(e: any) => setSpokeWithContact(e.currentTarget.checked)}
                  data-testid="callback-prompt-spoke"
                />
                I spoke with the contact
              </label>
              <div class="flex flex-wrap gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleResolve}
                  disabled={busy}
                  data-testid="callback-prompt-resolve"
                >
                  Resolved
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleScheduleNext}
                  disabled={busy}
                  data-testid="callback-prompt-schedule"
                >
                  Schedule Next
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleKeep}
                  disabled={busy}
                  data-testid="callback-prompt-keep"
                >
                  Keep Outstanding
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDismissOpen(true)}
                  disabled={busy}
                  data-testid="callback-prompt-dismiss"
                >
                  Dismiss…
                </Button>
              </div>
            </div>
          ) : (
            <div class="flex flex-col sm:flex-row gap-2">
              <SelectInput
                value={dismissReason}
                aria-label="Dismissal reason"
                onChange={(e: any) => setDismissReason(e.currentTarget.value)}
                data-testid="callback-prompt-dismiss-reason"
              >
                <option value="already_handled">{DISMISSAL_REASON_LABELS.already_handled}</option>
                <option value="no_action_required">{DISMISSAL_REASON_LABELS.no_action_required}</option>
                <option value="duplicate">{DISMISSAL_REASON_LABELS.duplicate}</option>
                <option value="other">{DISMISSAL_REASON_LABELS.other}</option>
              </SelectInput>
              <TextInput
                value={dismissNotes}
                placeholder={dismissReason === 'other' ? 'Reason notes (required)' : 'Optional notes'}
                aria-label="Dismissal notes"
                onInput={(e: any) => setDismissNotes(e.currentTarget.value)}
                data-testid="callback-prompt-dismiss-notes"
              />
              <div class="flex gap-2 shrink-0">
                <Button variant="error" size="sm" onClick={handleDismiss} disabled={busy}>
                  Confirm Dismiss
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setDismissOpen(false)} disabled={busy}>
                  Back
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
