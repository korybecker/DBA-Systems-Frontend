/**
 * frontend/src/components/common/CallButton.tsx
 *
 * Universal WebRTC Twilio Click-to-Call button component.
 * Automatically switches between "Call" and active call controls (Hangup / Mute)
 * based on TwilioVoiceContext status for this SPECIFIC phone number.
 */

import { useVoice } from '../../hooks/useVoice';
import { isDemo } from '../../lib/auth';
import { Button } from '../ui';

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

  // 👈 FIX: Only mark THIS button active if its phone matches the active call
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
            onClick={hangup}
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
        onClick={hangup}
      >
        🛑 End Call ({callStatus})
      </Button>
    );
  }

  return (
    <Button
      size={size}
      className={className}
      onClick={() => makeCall(phoneNumber, metadata)}
    >
      📞 {displayLabel}
    </Button>
  );
}
