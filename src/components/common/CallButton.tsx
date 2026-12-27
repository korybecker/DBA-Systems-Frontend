/**
 * frontend/src/components/common/CallButton.tsx
 *
 * Universal WebRTC Twilio Click-to-Call button component.
 * Automatically switches between "Call" and active call controls (Hangup / Mute)
 * based on TwilioVoiceContext status for this SPECIFIC phone number.
 *
 * Phase 2C: direct calls originating outside the Calls workspace check whether
 * the phone/contact has applicable outstanding callback work. If so, the UI
 * offers the callback context instead of silently bypassing responsibility or
 * restrictions. Once acknowledged (or when no callback exists), calling remains
 * deliberate manual communication.
 */

import { useVoice } from '../../hooks/useVoice';
import { useOpenCallbackGuard } from '../../hooks/useOpenCallbackGuard';
import { isDemo } from '../../lib/auth';
import { Alert, Badge, Button, Modal } from '../ui';

export interface CallButtonProps {
  phoneNumber: string;
  label?: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  metadata?: Record<string, any>;
  showFullControls?: boolean;
}

export function CallButton({
  phoneNumber,
  label,
  className = '',
  size = 'sm',
  metadata,
  showFullControls = false,
}: CallButtonProps) {
  const { status: callStatus, activeContact, makeCall, hangup, isMuted, toggleMute } = useVoice();
  const guard = useOpenCallbackGuard(makeCall);

  const isCallActive =
    ['dialing', 'ringing', 'connected'].includes(callStatus) &&
    activeContact?.phone === phoneNumber;

  const displayLabel = label || `Call ${phoneNumber}`;

  // Read-only demo account: calling is disabled (backend returns 403 on
  // /api/twilio/token and /api/twilio/mock-call). Render a muted control so
  // the UI stays coherent across every surface that embeds CallButton.
  if (isDemo.value) {
    return (
      <Button
        size={size}
        className={className}
        disabled
        title="Calling is disabled in the demo account."
        data-testid="call-button-demo-disabled"
      >
        📞 Calling disabled
      </Button>
    );
  }

  if (isCallActive) {
    if (showFullControls) {
      return (
        <div class="flex gap-2 items-center w-full">
          <Button
            variant={isMuted ? 'warning' : 'neutral'}
            size={size}
            className="flex-1"
            onClick={toggleMute}
          >
            {isMuted ? '🎙️ Unmute' : '🎙️ Mute'}
          </Button>
          <Button
            variant="error"
            size={size}
            className="flex-1"
            onClick={() => hangup()}
          >
            🛑 End ({callStatus})
          </Button>
        </div>
      );
    }

    return (
      <Button
        variant="error"
        size={size}
        className={className}
        onClick={() => hangup()}
      >
        🛑 End Call ({callStatus})
      </Button>
    );
  }

  return (
    <>
      <Button
        size={size}
        className={className}
        onClick={() => guard.call(phoneNumber, metadata)}
        loading={guard.checking}
        disabled={guard.checking}
      >
        📞 {displayLabel}
      </Button>
      <Modal
        open={Boolean(guard.match)}
        onClose={guard.close}
        title="Outstanding callback work"
        testId="call-button-callback-match"
        actions={
          <>
            <Button variant="ghost" onClick={guard.close}>
              Cancel
            </Button>
            {!guard.match?.is_restricted && (
              <Button
                variant="ghost"
                onClick={() => guard.continueWithoutCallback(phoneNumber, metadata)}
              >
                Call without callback context
              </Button>
            )}
            <Button variant="primary" onClick={guard.openCallback}>
              Open Callback
            </Button>
          </>
        }
      >
        <div class="space-y-2 text-sm">
          {guard.match?.is_restricted && (
            <Alert variant="warning">
              <div class="font-semibold">Contact Restricted</div>
              This callback cannot be dialed until the restriction is reviewed.
            </Alert>
          )}
          <div>
            <strong>{guard.match?.contact_name || 'This caller'}</strong> has outstanding callback work
            {guard.match?.state ? (
              <>
                {' '}
                <Badge variant="warning" size="xs">{guard.match.state.replace(/_/g, ' ')}</Badge>
              </>
            ) : null}
            .
          </div>
          <div class="text-base-content/70">
            Responsible: {guard.match?.assigned_operator_name || 'Unassigned'}. Manage or return the call
            from Calls so responsibility, attempt attribution, and calendar commitments stay
            synchronized.
          </div>
        </div>
      </Modal>
    </>
  );
}
