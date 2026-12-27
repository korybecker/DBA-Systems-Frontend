/**
 * frontend/src/components/common/CallHistory.tsx
 *
 * Displays call history timeline with native audio players for saved recordings.
 *
 * PR 4 §8.5: this widget no longer calls the API client directly — the owning
 * hook/page injects the call-log loader and the recording-URL resolver, so all
 * network access stays in the hook layer.
 *
 * Recording audio is fetched with the Bearer token in the Authorization
 * header and played from a blob: object URL (P1-6) — the JWT never appears
 * in a request URL, where it would leak into proxy/server access logs and
 * browser history.
 */

import { useEffect, useState } from 'preact/hooks';
import type { CallLog } from '../../api/client';
import { useApiData } from '../../hooks/useApiData';
import { formatDateTimeShort } from '../../lib/format';
import { Badge, Spinner } from '../ui';

export interface CallHistoryProps {
  leadId?: string | null;
  agentId?: string | null;
  buyerId?: string | null;
  /** Owner-supplied loader; keeps the API client out of this widget. */
  loadCallLogs: (params: {
    leadId?: string | null;
    agentId?: string | null;
    buyerId?: string | null;
    operatorId?: string | null;
  }) => Promise<CallLog[]>;
  /** Owner-supplied recording resolver → authenticated blob: object URL. */
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
  /** Representatives for the manager/admin activity filter. */
  operators?: Array<{ id: string; display_name?: string; username?: string }>;
}

function formatDuration(seconds: number): string {
  if (!seconds) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

/**
 * Authenticated audio player for one recording. Fetches the MP3 with the
 * Authorization header, plays it from an object URL, and revokes the URL on
 * unmount. preload="none" parity is preserved: the fetch only happens when
 * the user expands the player via the "Load recording" affordance.
 */
export function RecordingPlayer({
  recordingSid,
  createRecordingAudioUrl,
}: {
  recordingSid: string;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
}) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const loadRecording = () => {
    setIsLoading(true);
    setLoadError(false);
    createRecordingAudioUrl(recordingSid)
      .then(setAudioUrl)
      .catch((err) => {
        console.error('Failed to load recording:', err);
        setLoadError(true);
      })
      .finally(() => setIsLoading(false));
  };

  if (audioUrl) {
    return <audio controls src={audioUrl} class="w-full h-8" />;
  }

  return (
    <button
      type="button"
      class="btn btn-xs btn-outline"
      onClick={loadRecording}
      disabled={isLoading}
    >
      {isLoading ? 'Loading…' : loadError ? 'Retry recording' : 'Load recording'}
    </button>
  );
}

export function CallHistory({
  leadId,
  agentId,
  buyerId,
  loadCallLogs,
  createRecordingAudioUrl,
  operators = [],
}: CallHistoryProps) {
  const [operatorFilter, setOperatorFilter] = useState<string>('');
  const { data, isLoading } = useApiData<CallLog[]>(
    () => {
      if (!leadId && !agentId && !buyerId) return Promise.resolve([]);
      return loadCallLogs({
        leadId,
        agentId,
        buyerId,
        operatorId: operatorFilter || undefined,
      })
        .then((logs) => logs || [])
        .catch((err) => {
          console.error('Failed to load call logs:', err);
          return [];
        });
    },
    [leadId, agentId, buyerId, operatorFilter],
  );

  const logs = data ?? [];

  if (isLoading) {
    return (
      <div class="flex justify-center p-4">
        <Spinner size="sm" />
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

  const outboundCount = logs.filter((l) => l.direction === 'outbound').length;
  const answeredCount = logs.filter(
    (l) => l.direction === 'outbound' && l.disposition === 'Answered',
  ).length;

  return (
    <div class="space-y-3">
      {/* Manager/admin activity filter: narrow call history to one rep. */}
      {operators.length > 0 && (
        <label class="flex items-center gap-2 text-xs text-base-content/60">
          <span>Representative:</span>
          <select
            class="select select-bordered select-xs"
            value={operatorFilter}
            aria-label="Filter call history by representative"
            data-testid="call-history-operator-filter"
            onChange={(e: any) => setOperatorFilter(e.currentTarget.value)}
          >
            <option value="">All representatives</option>
            {operators.map((op) => (
              <option key={op.id} value={op.id}>
                {op.display_name || op.username || op.id}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Touch counter (follow-up counting): total outbound attempts — repeat
          dials included — and how many the contact answered, so a repeated
          follow-up is visible without opening each entry. */}
      <p class="text-xs text-base-content/60" data-testid="call-history-touch-count">
        {outboundCount} call{outboundCount === 1 ? '' : 's'}
        {' · '}
        {answeredCount} answered
      </p>
      {logs.map((log) => (
        <div key={log.id} class="bg-base-200 p-3 rounded-lg flex flex-col gap-2">
          <div class="flex items-center justify-between text-xs">
            <Badge variant={log.direction === 'inbound' ? 'accent' : 'neutral'} size="sm">
              {log.direction.toUpperCase()}
            </Badge>
            {log.disposition && (
              <Badge variant="outline" size="sm">{log.disposition}</Badge>
            )}
            <span class="text-base-content/60">
              {formatDateTimeShort(log.created_at)}
            </span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-xs text-base-content/70 font-mono">
              Duration: {formatDuration(log.duration)}
            </span>
            <span
              class="text-xs text-base-content/60"
              data-testid={`call-operator-${log.id}`}
              title="Operator who performed this call"
            >
              Operator: {log.operator_name || log.operator_id || 'Unattributed'}
            </span>
          </div>

          {log.recording_sid && (
            <div class="mt-1">
              <RecordingPlayer
                recordingSid={log.recording_sid}
                createRecordingAudioUrl={createRecordingAudioUrl}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
