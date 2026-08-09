/**
 * frontend/src/components/common/CallButton.tsx
 *
 * Universal WebRTC Twilio Click-to-Call button component.
 * Automatically switches between "Call" and active call controls (Hangup / Mute)
 * based on TwilioVoiceContext status for this SPECIFIC phone number.
 */

import { useVoice } from '../../hooks/useVoice';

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

  const btnSizeClass = size ? `btn-${size}` : 'btn-sm';
  const displayLabel = label || `Call ${phoneNumber}`;

  if (isCallActive) {
    if (showFullControls) {
      return (
        <div class="flex gap-2 items-center w-full">
          <button
            type="button"
            class={`btn ${btnSizeClass} ${isMuted ? 'btn-warning' : 'btn-neutral'} flex-1`}
            onClick={toggleMute}
          >
            {isMuted ? '🎙️ Unmute' : '🎙️ Mute'}
          </button>
          <button
            type="button"
            class={`btn btn-error ${btnSizeClass} flex-1`}
            onClick={hangup}
          >
            🛑 End ({callStatus})
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        class={`btn btn-error ${btnSizeClass} ${className}`}
        onClick={hangup}
      >
        🛑 End Call ({callStatus})
      </button>
    );
  }

  return (
    <button
      type="button"
      class={`btn btn-primary ${btnSizeClass} ${className}`}
      onClick={() => makeCall(phoneNumber, metadata)}
    >
      📞 {displayLabel}
    </button>
  );
}