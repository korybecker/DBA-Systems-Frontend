/**
 * frontend/src/components/common/CallHistory.tsx
 *
 * Displays call history timeline with native audio players for saved recordings.
 * Data loading is standardized through hooks/useApiData + the API client.
 */

import { getToken } from '../../lib/auth';
import { apiGetCallLogs, type CallLog } from '../../api/client';
import { useApiData } from '../../hooks/useApiData';

interface CallHistoryProps {
  leadId?: string | null;
  agentId?: string | null;
}

function formatDuration(seconds: number): string {
  if (!seconds) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function CallHistory({ leadId, agentId }: CallHistoryProps) {
  const { data, isLoading } = useApiData<CallLog[]>(
    () => {
      if (!leadId && !agentId) return Promise.resolve([]);
      return apiGetCallLogs({ leadId, agentId })
        .then((logs) => logs || [])
        .catch((err) => {
          console.error('Failed to load call logs:', err);
          return [];
        });
    },
    [leadId, agentId],
  );

  const logs = data ?? [];

  if (isLoading) {
    return (
      <div class="flex justify-center p-4">
        <span class="loading loading-spinner loading-sm"></span>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div class="text-sm text-base-content/50 italic py-2">
        No call history recorded yet.
      </div>
    );
  }

  return (
    <div class="space-y-3">
      {logs.map((log) => (
        <div key={log.id} class="bg-base-200 p-3 rounded-lg flex flex-col gap-2">
          <div class="flex items-center justify-between text-xs">
            <span class={`badge badge-sm ${log.direction === 'inbound' ? 'badge-accent' : 'badge-neutral'}`}>
              {log.direction.toUpperCase()}
            </span>
            {log.disposition && (
              <span class="badge badge-outline badge-sm">{log.disposition}</span>
            )}
            <span class="text-base-content/60">
              {new Date(log.created_at).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-xs text-base-content/70 font-mono">
              Duration: {formatDuration(log.duration)}
            </span>
          </div>

          {log.recording_sid && (
            <div class="mt-1">
              <audio
                controls
                src={`/api/twilio/recordings/${log.recording_sid}/audio?token=${getToken()}`}
                preload="none"
                class="w-full h-8"
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
