/**
 * frontend/src/components/common/IncomingCallModal.tsx
 *
 * Global floating modal overlay that alerts the user when an inbound WebRTC call arrives.
 * Caller identity resolution lives in hooks/useCallerLookup.ts.
 */

import { useCallerLookup } from '../../hooks/useCallerLookup';
import { Badge, Button, Card, CardBody, CardTitle } from '../ui';

interface IncomingCallModalProps {
  incomingCall: any | null; // Active Twilio Call object
  onAccept: () => void;
  onReject: () => void;
}

export function IncomingCallModal({ incomingCall, onAccept, onReject }: IncomingCallModalProps) {
  const caller = useCallerLookup(incomingCall);

  if (!incomingCall) return null;

  return (
    <div class="fixed bottom-6 right-6 z-50 animate-bounce-short">
      <Card class="border-2 border-primary shadow-2xl w-80 md:w-96">
        <CardBody class="p-5">
          {/* Header Badge */}
          <div class="flex items-center justify-between mb-2">
            <Badge variant="error" className="gap-1 animate-pulse text-white">
              📞 Incoming Call...
            </Badge>
            {caller?.type && (
              <Badge
                variant={caller.type === 'agent' ? 'accent' : caller.type === 'prospect' ? 'primary' : 'ghost'}
                className="uppercase text-xs font-bold"
              >
                {caller.type}
              </Badge>
            )}
          </div>

          {/* Caller Details */}
          <CardTitle size="base" className="text-xl font-bold">
            {caller?.name || 'Loading caller info...'}
          </CardTitle>
          <p class="text-sm text-base-content/70 font-medium">
            {caller?.detail || 'Connecting...'}
          </p>

          {/* Action Buttons */}
          <div class="card-actions justify-end gap-3 mt-4">
            <Button
              variant="error"
              size="sm"
              className="flex-1 text-white"
              onClick={onReject}
            >
              🛑 Decline
            </Button>
            <Button
              variant="success"
              size="sm"
              className="flex-1 text-white"
              onClick={onAccept}
            >
              📞 Answer
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
