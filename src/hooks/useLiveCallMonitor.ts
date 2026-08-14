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
  apiGetTwilioToken,
  apiJoinCoaching,
  type ActiveCall,
  type CoachingMode,
} from '../api/client';
import { canViewTeamMetrics, getOperatorUsername } from '../lib/auth';

export const LIVE_CALL_POLL_MS = 4000;

// Same refresh margin as the main dialer Device: swap the Access Token
// before the SDK's `tokenWillExpire` deadline so a long coaching session
// never drops with AccessTokenExpired (20104).
const TOKEN_REFRESH_MARGIN_MS = 30_000;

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
          tokenRefreshMs: TOKEN_REFRESH_MARGIN_MS,
        });
        deviceRef.current = device;

        // Coaching sessions can outlive the token TTL (long conference);
        // refresh the token proactively so the manager's leg never dies with
        // 20104 mid-call. A fresh general token carries the same VoiceGrant
        // the join endpoint minted.
        device.on('tokenWillExpire', () => {
          apiGetTwilioToken()
            .then(({ token }) => {
              if (deviceRef.current) {
                deviceRef.current.updateToken(token);
              }
            })
            .catch((err) => console.warn('Coaching token refresh failed:', err));
        });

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
    onJoin: join,
    onLeave: leave,
  };
}
