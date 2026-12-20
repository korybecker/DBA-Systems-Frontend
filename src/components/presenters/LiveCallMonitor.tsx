/**
 * frontend/src/components/presenters/LiveCallMonitor.tsx
 *
 * Pure UI widget: cards for every live call visible to the manager/admin,
 * each with a running duration timer and Listen / Whisper / Barge coaching
 * actions. The container gates on canViewTeamMetrics; the backend enforces
 * require_manager_or_admin + get_scoped_operator_ids as the real boundary.
 */

import type { ActiveCall, CoachingMode } from '../../api/client';
import type { LiveCoachingSession } from '../../hooks/useLiveCallMonitor';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  LoadingBlock,
} from '../ui';

const MODE_LABEL: Record<CoachingMode, string> = {
  listen: 'Listen',
  whisper: 'Whisper',
  barge: 'Barge',
};

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

interface LiveCallMonitorProps {
  calls: ActiveCall[];
  error: string | null;
  isLoading: boolean;
  joiningCallId: string | null;
  joinError: string | null;
  coaching: LiveCoachingSession | null;
  lastSyncAt: number;
  onJoin: (call: ActiveCall, mode: CoachingMode) => void;
  onLeave: () => void;
}

export function LiveCallMonitor({
  calls,
  error,
  isLoading,
  joiningCallId,
  joinError,
  coaching,
  lastSyncAt,
  onJoin,
  onLeave,
}: LiveCallMonitorProps) {
  const elapsed = (call: ActiveCall) =>
    call.duration_seconds + Math.floor((Date.now() - lastSyncAt) / 1000);

  return (
    <Card class="shadow-md">
      <CardBody>
        <div class="flex items-center justify-between">
          <CardTitle>
            Live Calls
            {calls.length > 0 && (
              <Badge variant="error" size="sm" className="ml-2">
                {calls.length} active
              </Badge>
            )}
          </CardTitle>
        </div>

        {error && (
          <Alert variant="error" className="mt-3" role="alert">
            {error}
          </Alert>
        )}
        {joinError && (
          <Alert variant="error" className="mt-3" role="alert">
            {joinError}
          </Alert>
        )}

        {isLoading && calls.length === 0 ? (
          <div class="py-4"><LoadingBlock /></div>
        ) : calls.length === 0 ? (
          <p class="text-base-content/50 py-4">No active calls right now.</p>
        ) : (
          <div class="mt-4 space-y-3">
            {calls.map((call) => {
              const isJoining = joiningCallId === call.call_id;
              const isCoaching = coaching?.callId === call.call_id;
              return (
                <Card key={call.call_id} class="bg-base-200/70 shadow-none">
                  <CardBody class="p-4">
                    <div class="flex flex-wrap items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                          <Badge variant="error" size="sm">Live</Badge>
                          <span class="font-semibold">{call.operator_name}</span>
                          <Badge variant={call.lead_type === 'agent' ? 'info' : call.lead_type === 'buyer' ? 'warning' : 'neutral'} size="sm">
                            {call.lead_type === 'agent' ? 'Agent' : call.lead_type === 'buyer' ? 'Buyer' : 'Prospect'}
                          </Badge>
                          <span class="font-mono text-sm text-base-content/70">
                            {formatDuration(elapsed(call))}
                          </span>
                        </div>
                        <p class="text-sm text-base-content/70 mt-1 truncate">
                          {call.lead_name || 'Unknown'} · {call.lead_phone || '—'}
                        </p>
                      </div>

                      <div class="flex items-center gap-2">
                        {isCoaching && (
                          <>
                            <Badge variant="warning" size="sm">
                              Coaching · {MODE_LABEL[coaching.mode]}
                            </Badge>
                            <Button size="xs" variant="error" onClick={onLeave}>
                              Leave
                            </Button>
                          </>
                        )}
                        {!isCoaching && (
                          <>
                            {(Object.keys(MODE_LABEL) as CoachingMode[]).map((mode) => (
                              <Button
                                key={mode}
                                size="xs"
                                variant="ghost"
                                outline
                                loading={isJoining}
                                disabled={isJoining || coaching !== null}
                                onClick={() => onJoin(call, mode)}
                                testId={`coach-${call.call_id}-${mode}`}
                              >
                                {MODE_LABEL[mode]}
                              </Button>
                            ))}
                          </>
                        )}
                      </div>
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
