/**
 * frontend/src/components/ActiveCallBar.tsx
 *
 * Global floating active-call indicator. Shows the live contact, call state,
 * and mute / hangup controls whenever a WebRTC call is in flight.
 * Built on the unified ui/ design-system primitives.
 */

import { useVoice } from '../hooks/useVoice';
import { Button, Card } from './ui';

export function ActiveCallBar() {
  const { status, activeContact, callDuration, isMuted, toggleMute, hangup } = useVoice();

  // Only render if we are actively dialing, ringing, or connected
  if (!['dialing', 'ringing', 'connected'].includes(status)) {
    return null;
  }

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  return (
    <div class="fixed bottom-5 right-5 z-[9999]">
      <Card class="bg-neutral text-neutral-content shadow-xl">
        <div class="card-body flex-row items-center gap-4 px-6 py-4">
          <div>
            <div class="font-bold">
              {activeContact?.name || activeContact?.phone}
            </div>
            <div class="text-xs text-neutral-content/60">
              {status === 'dialing' && 'Dialing...'}
              {status === 'ringing' && 'Ringing...'}
              {status === 'connected' && `Connected (${formatTime(callDuration)})`}
            </div>
          </div>

          <Button
            variant={isMuted ? 'warning' : 'ghost'}
            size="sm"
            onClick={toggleMute}
          >
            {isMuted ? 'Unmute' : 'Mute'}
          </Button>

          <Button
            variant="error"
            size="sm"
            onClick={() => hangup()}
          >
            End Call
          </Button>
        </div>
      </Card>
    </div>
  );
}
