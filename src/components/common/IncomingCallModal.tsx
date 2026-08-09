/**
 * frontend/src/components/common/IncomingCallModal.tsx
 *
 * Global floating modal overlay that alerts the user when an inbound WebRTC call arrives.
 * Caller identity resolution lives in hooks/useCallerLookup.ts.
 */

import { useCallerLookup } from '../../hooks/useCallerLookup';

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
      <div class="card bg-base-100 border-2 border-primary shadow-2xl w-80 md:w-96">
        <div class="card-body p-5">
          {/* Header Badge */}
          <div class="flex items-center justify-between mb-2">
            <span class="badge badge-error gap-1 animate-pulse text-white">
              📞 Incoming Call...
            </span>
            {caller?.type && (
              <span class={`badge ${caller.type === 'agent' ? 'badge-accent' : caller.type === 'prospect' ? 'badge-primary' : 'badge-ghost'} uppercase text-xs font-bold`}>
                {caller.type}
              </span>
            )}
          </div>

          {/* Caller Details */}
          <h3 class="card-title text-xl font-bold">
            {caller?.name || 'Loading caller info...'}
          </h3>
          <p class="text-sm text-base-content/70 font-medium">
            {caller?.detail || 'Connecting...'}
          </p>

          {/* Action Buttons */}
          <div class="card-actions justify-end gap-3 mt-4">
            <button
              type="button"
              class="btn btn-error btn-sm flex-1 text-white"
              onClick={onReject}
            >
              🛑 Decline
            </button>
            <button
              type="button"
              class="btn btn-success btn-sm flex-1 text-white"
              onClick={onAccept}
            >
              📞 Answer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
