/**
 * frontend/src/hooks/useLiveCallMonitor.ts
 *
 * Live-call monitor + coaching widget state (Dashboard, admin/manager roles).
 * Polls GET /api/dialer/active-calls every few seconds while the widget is
 * mounted, and manages a dedicated Twilio Device per coaching join so the
 * manager's own dialer device is never disturbed.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { Device, Call } from '@twilio/voice-sdk';
import {
  apiGetActiveCalls,
  apiJoinCoaching,
  type ActiveCall,
  type CoachingMode,
} from '../api/client';
import { canViewTeamMetrics, getOperatorUsername } from '../lib/auth';

export const LIVE_CALL_POLL_MS = 4000;

export interface LiveCoachingSession {
  callId: string;
  mode: CoachingMode;
  operatorName: string;
}

export function useLiveCallMonitor() {
  const [calls, setCalls] = useState<ActiveCall[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [joiningCallId, setJoiningCallId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [coaching, setCoaching] = useState<LiveCoachingSession | null>(null);
  // 1s tick so duration timers stay live between polls.
  const [, setTick] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState(Date.now());

  const deviceRef = useRef<Device | null>(null);
  const coachingCallRef = useRef<Call | null>(null);

  const stopCoachingDevice = useCallback(() => {
    try {
      coachingCallRef.current?.disconnect();
    } catch {
      /* ignore */
    }
    coachingCallRef.current = null;
    try {
      deviceRef.current?.destroy();
    } catch {
      /* ignore */
    }
    deviceRef.current = null;
  }, []);

  // Employees never see the endpoint (backend enforces the same gate) —
  // keep the widget inert rather than firing 403-prone polls.
  useEffect(() => {
    if (!canViewTeamMetrics.value) {
      setIsLoading(false);
      return;
    }

    const load = async () => {
      try {
        const data = await apiGetActiveCalls();
        setCalls(data);
        setLastSyncAt(Date.now());
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load live calls.');
      } finally {
        setIsLoading(false);
      }
    };

    load();
    const poll = window.setInterval(load, LIVE_CALL_POLL_MS);
    const tick = window.setInterval(() => setTick((t) => t + 1), 1000);

    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      stopCoachingDevice();
    };
  }, [stopCoachingDevice]);

  const join = useCallback(
    async (call: ActiveCall, mode: CoachingMode) => {
      setJoiningCallId(call.call_id);
      setJoinError(null);
      try {
        const res = await apiJoinCoaching(call.call_id, mode);
        stopCoachingDevice();

        const device = new Device(res.token, {
          logLevel: 1,
          codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
        });
        deviceRef.current = device;

        // The gated coaching/join endpoint issued the token; the outgoing
        // connect carries the conference + mode params that /voice/outbound
        // turns into the mode-specific conference-join TwiML.
        const operator = getOperatorUsername();
        const coachCall = await device.connect({
          params: {
            conference: res.conference,
            coachCallSid: res.coach_call_sid ?? '',
            coaching: res.mode,
            ...(operator && { operator }),
          },
        });
        coachingCallRef.current = coachCall;
        setCoaching({ callId: res.call_id, mode: res.mode, operatorName: call.operator_name });

        coachCall.on('disconnect', () => {
          setCoaching(null);
          coachingCallRef.current = null;
        });
        coachCall.on('error', () => {
          setCoaching(null);
          coachingCallRef.current = null;
        });
      } catch (err) {
        setJoinError(err instanceof Error ? err.message : 'Failed to join the call.');
      } finally {
        setJoiningCallId(null);
      }
    },
    [stopCoachingDevice],
  );

  const leave = useCallback(() => {
    stopCoachingDevice();
    setCoaching(null);
  }, [stopCoachingDevice]);

  return {
    calls,
    error,
    isLoading,
    joiningCallId,
    joinError,
    coaching,
    lastSyncAt,
    join,
    leave,
  };
}
