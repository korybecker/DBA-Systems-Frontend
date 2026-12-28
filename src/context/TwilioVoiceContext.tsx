/**
 * frontend/src/context/TwilioVoiceContext.tsx
 *
 * Global Twilio Voice Device provider (WebRTC dialer). Owns device registration,
 * outbound connect, inbound accept/reject, Option A busy soft-reject
 * (inbound while not idle is rejected immediately and surfaced as a transient
 * toast), and dynamic Access Token refresh: the SDK's `tokenWillExpire` event
 * triggers a fresh token + `device.updateToken()` before expiry, and the
 * AccessTokenExpired (20104) device error is recovered from instead of leaving
 * the device stuck in 'error'. SYSTEM_DESIGN: Twilio Voice / dialer; lone
 * top-level context precedent (WebRTC refs).
 */

import { createContext, ComponentChildren } from 'preact';
import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { Device, Call } from '@twilio/voice-sdk';
import { CallStatus, CallOptions, CallDisposition, TwilioVoiceContextType } from './TwilioVoiceContext.types';
import type { CallbackPostCallPrompt } from '../lib/calls';
import { IncomingCallModal } from '../components/common/IncomingCallModal';
import { Alert } from '../components/ui';
import { getOperatorUsername, isDemo } from '../lib/auth';
import {
  apiCheckCommunicationEligibility,
  apiGetTwilioToken,
  apiGetPostCallContext,
  apiKeepCallbackOutstanding,
  apiLookupCaller,
  apiReleaseCallbackReservation,
  apiTagDisposition,
  apiPostMockCall,
  apiEndMockCall,
  apiAttachInboundCallOperator,
  apiSetPresence,
  apiSetPresenceOnUnload,
} from '../api/client';
import { POST_CALL_OUTCOME_LABELS } from '../lib/postCall';
import {
  notifyPostCallChanged,
  openPostCallPrompt,
  postCallNotice,
  powerDialerEndedCall,
} from '../lib/postCallQueue';

export const TwilioVoiceContext = createContext<TwilioVoiceContextType | null>(null);

const MISSED_TOAST_MS = 4000;

// WebRTC presence heartbeat. While the SDK device is registered the operator
// is reported "online" (and refreshed this often) so the backend can forward
// inbound calls to the org's offline-forward number when NO ONE is online.
// The server-side presence TTL (CallService.PRESENCE_TTL_SECONDS) expires a
// stale heartbeat, so a missed "offline" beacon only delays the switch by TTL.
const PRESENCE_HEARTBEAT_MS = 30_000;

// Voice-token refresh margin: the SDK emits `tokenWillExpire` this many ms
// before the current Access Token's `exp`, at which point we fetch a fresh
// token and `device.updateToken()` it. 30s keeps the refresh fetch well
// inside the validity window even under slow networks.
const TOKEN_REFRESH_MARGIN_MS = 30_000;

// Dedupe guard: the SDK `tokenWillExpire` event and the 20104 recovery path
// can both fire around the same expiry boundary — only one refresh fetch per
// window, and a just-completed refresh must not be repeated.
const TOKEN_REFRESH_MIN_INTERVAL_MS = 15_000;

// Error codes that mean "the Access Token expired". 20104 is the SDK's
// AccessTokenExpired error; 31205 is the raw signaling error the SDK maps to
// it. Both trigger the same refresh-and-recover path.
const ACCESS_TOKEN_EXPIRED_CODES = new Set([20104, 31205]);

// DTMF passthrough (in-call keypad). The Twilio Voice SDK's Call.sendDigits()
// accepts only 0-9, *, #, and w (500 ms pause) and throws on anything else —
// validate here, before the mock/real split, so a stray key never reaches
// sendDigits() and mock mode records exactly what a real call would transmit.
const DTMF_PATTERN = /^[0-9*#w]+$/;

/** True when the operator can safely accept an inbound WebRTC invite. */
function isIdleForInbound(status: CallStatus, activeCall: Call | null): boolean {
  return status === 'ready' && activeCall == null;
}

function extractIncomingFrom(call: any): string {
  return (
    call?.parameters?.From ||
    call?.parameters?.from ||
    (typeof call?.customParameters?.get === 'function' ? call.customParameters.get('From') : '') ||
    ''
  );
}

export function TwilioVoiceProvider({ children }: { children: ComponentChildren }) {
  const [status, setStatus] = useState<CallStatus>('uninitialized');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeContact, setActiveContact] = useState<{ name?: string; phone: string } | null>(null);
  const [incomingCall, setIncomingCall] = useState<any | null>(null);
  const [missedCallToast, setMissedCallToast] = useState<string | null>(null);
  // Digits the operator has sent on the current call (in-call DTMF keypad).
  // Kept in BOTH mock and real mode: an IVR gives no feedback channel, so the
  // keypad echoes what was pressed, and mock mode (no live Call object) stays
  // observable for dev/tests instead of being a silent no-op.
  const [sentDigits, setSentDigits] = useState<string[]>([]);
  const [lastCallSid, setLastCallSid] = useState<string | null>(null);
  const [isMock, setIsMock] = useState(false);
  const [callbackPrompt, setCallbackPrompt] = useState<CallbackPostCallPrompt | null>(null);
  const pendingOutboundCallbackRef = useRef<{ obligationId: string; connected: boolean; label?: string } | null>(null);
  const pendingInboundCallbackRef = useRef<{ obligationId: string; callSid: string | null; label?: string } | null>(null);
  const callOptionsRef = useRef<CallOptions>({});
  const callConnectedRef = useRef(false);

  // Persistent WebRTC refs (prevents re-triggering re-renders or breaking calls)
  const deviceRef = useRef<Device | null>(null);
  const currentCallRef = useRef<Call | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCallSidRef = useRef<string | null>(null);
  // Live values for Device 'incoming' closure and outbound pending-clear
  const statusRef = useRef<CallStatus>(status);
  const incomingCallRef = useRef<any | null>(null);
  const missedToastTimerRef = useRef<number | null>(null);
  // Stable handlers so device init runs once per mount
  const notifyBusyRejectRef = useRef<(call: any) => void>(() => {});
  // Token-refresh guard: `tokenWillExpire` and the 20104 recovery path share
  // one refresh loop, so only one fetch can be in flight and repeats within
  // the min-interval window are no-ops.
  const refreshInFlightRef = useRef(false);
  const lastTokenRefreshAtRef = useRef(0);

  // Mock-mode refs (dev environment without Twilio credentials — the
  // voice context simulates calls locally instead of using the WebRTC Device).
  const mockModeRef = useRef(false);
  const mockCallSidRef = useRef<string | null>(null);

  // Presence tracking (drives backend offline call forwarding). presenceOnline-
  // Ref dedupes the transition so a heartbeat interval is only armed once.
  const presenceTimerRef = useRef<number | null>(null);
  const presenceOnlineRef = useRef(false);

  /**
   * Fetch a fresh Voice token and feed it to the Device via updateToken().
   * The SDK re-arms its own `tokenWillExpire` timer on the signaling stream's
   * next `connected` (and re-registers presence when it was offline), so no
   * manual re-register is needed on the normal path.
   *
   * Returns 'fresh' when THIS call fetched and applied a token, 'handled'
   * when a refresh is already in flight or just completed (the device will
   * recover on its own), and 'failed' when the token could not be obtained.
   */
  const refreshTwilioToken = useCallback(async (): Promise<'fresh' | 'handled' | 'failed'> => {
    if (refreshInFlightRef.current) return 'handled';
    const device = deviceRef.current;
    if (!device) return 'failed';
    const now = Date.now();
    if (now - lastTokenRefreshAtRef.current < TOKEN_REFRESH_MIN_INTERVAL_MS) {
      return 'handled';
    }
    refreshInFlightRef.current = true;
    try {
      const { token } = await apiGetTwilioToken();
      const liveDevice = deviceRef.current;
      if (!liveDevice) return 'failed';
      liveDevice.updateToken(token);
      lastTokenRefreshAtRef.current = Date.now();
      return 'fresh';
    } catch (err) {
      console.warn('Twilio token refresh failed:', err);
      return 'failed';
    } finally {
      refreshInFlightRef.current = false;
    }
  }, []);

  /**
   * Report this operator as online and keep the heartbeat fresh. Called when
   * the SDK device registers (and once in mock mode) so the backend knows at
   * least one operator is reachable — otherwise inbound calls are forwarded to
   * the org's offline-forward number.
   */
  const reportOnline = useCallback(() => {
    presenceOnlineRef.current = true;
    apiSetPresence(true).catch(() => {
      /* best-effort — the next heartbeat retries */
    });
    if (presenceTimerRef.current != null) {
      clearInterval(presenceTimerRef.current);
    }
    presenceTimerRef.current = window.setInterval(() => {
      apiSetPresence(true).catch(() => {});
    }, PRESENCE_HEARTBEAT_MS);
  }, []);

  /**
   * Report this operator as offline and stop the heartbeat. `unload` uses the
   * keepalive beacon (a normal fetch is cancelled as the tab closes); the
   * server-side presence TTL is the backstop if the beacon never lands.
   */
  const reportOffline = useCallback((unload = false) => {
    if (presenceTimerRef.current != null) {
      clearInterval(presenceTimerRef.current);
      presenceTimerRef.current = null;
    }
    if (!presenceOnlineRef.current) return;
    presenceOnlineRef.current = false;
    if (unload) {
      apiSetPresenceOnUnload(false);
    } else {
      apiSetPresence(false).catch(() => {
        /* best-effort */
      });
    }
  }, []);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  const showMissedCallToast = useCallback((label: string) => {
    if (missedToastTimerRef.current != null) {
      clearTimeout(missedToastTimerRef.current);
      missedToastTimerRef.current = null;
    }
    // Local soft-reject only — Dial may still complete on another Client.
    setMissedCallToast(`Declined while on a call: ${label}`);
    missedToastTimerRef.current = window.setTimeout(() => {
      setMissedCallToast(null);
      missedToastTimerRef.current = null;
    }, MISSED_TOAST_MS);
  }, []);

  useEffect(() => {
    notifyBusyRejectRef.current = (call: any) => {
      const rawFrom = extractIncomingFrom(call);
      if (!rawFrom) {
        showMissedCallToast('Unknown caller');
        return;
      }
      apiLookupCaller(rawFrom)
        .then((details) => {
          const label =
            details?.name && details.name !== 'Incoming Call'
              ? details.name
              : details?.detail || rawFrom;
          showMissedCallToast(label);
        })
        .catch(() => {
          showMissedCallToast(rawFrom);
        });
    };
  }, [showMissedCallToast]);

  const rejectPendingIncoming = useCallback((notify: boolean) => {
    const pending = incomingCallRef.current;
    if (!pending) return;
    try {
      pending.reject();
    } catch (err) {
      console.warn('Pending inbound reject failed:', err);
    }
    incomingCallRef.current = null;
    setIncomingCall(null);
    if (notify) {
      notifyBusyRejectRef.current(pending);
    }
  }, []);

  // 1. Fetch Token & Initialize Device (once per mount — handlers via refs)
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      // Read-only demo account: never fetch a Voice token or register
      // presence. Outbound calling is disabled (backend /api/twilio/token
      // returns 403 demo-restricted); keep the provider inert.
      if (isDemo.value) {
        setStatus('uninitialized');
        setErrorMessage(null);
        return;
      }
      try {
        const { token, mock } = await apiGetTwilioToken();
        if (cancelled) return;

        if (mock) {
          mockModeRef.current = true;
          setIsMock(true);
          setStatus('ready');
          setErrorMessage(null);
          reportOnline();
          return;
        }

        const device = new Device(token, {
          logLevel: 1,
          codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
          // Arm the SDK's native pre-expiry event so the Access Token is
          // refreshed before Twilio rejects it with AccessTokenExpired (20104).
          tokenRefreshMs: TOKEN_REFRESH_MARGIN_MS,
        });

        device.on('incoming', (call: any) => {
          // Option A: soft-reject unless fully idle (status === ready, no active leg)
          if (!isIdleForInbound(statusRef.current, currentCallRef.current)) {
            try {
              call.reject();
            } catch (err) {
              console.warn('Busy inbound reject failed:', err);
            }
            notifyBusyRejectRef.current(call);
            return;
          }

          setIncomingCall(call);
          call.on('cancel', () => {
            if (incomingCallRef.current === call) {
              setIncomingCall(null);
            }
          });
          call.on('disconnect', () => {
            if (incomingCallRef.current === call) {
              setIncomingCall(null);
            }
          });
        });

        device.on('registered', () => {
          if (!cancelled) {
            setStatus('ready');
            setErrorMessage(null);
            reportOnline();
          }
        });

        device.on('unregistered', () => {
          // Device dropped off the signaling network (network loss, page
          // hidden, token expiry) — stop counting this operator as online so
          // inbound calls can fall through to the offline-forward number.
          if (!cancelled) {
            reportOffline();
          }
        });

        device.on('tokenWillExpire', () => {
          // SDK-native pre-expiry nudge: swap in a fresh token before the
          // current one dies. Guarded — the 20104 recovery path may already
          // be refreshing.
          if (!cancelled) {
            void refreshTwilioToken();
          }
        });

        device.on('error', (err: any) => {
          const code = typeof err?.code === 'number' ? err.code : -1;
          if (ACCESS_TOKEN_EXPIRED_CODES.has(code)) {
            // Recoverable: pull a fresh token, feed it to the Device, and
            // re-establish presence if expiry took the device offline.
            // Deliberately NOT flipping to 'error' — the 'registered' event
            // returns status to 'ready' once re-registration completes.
            void (async () => {
              const result = await refreshTwilioToken();
              if (cancelled) return;
              if (result === 'failed') {
                setErrorMessage(err.message || 'Voice connection expired');
                setStatus('error');
                reportOffline();
                return;
              }
              // 'handled' means a tokenWillExpire refresh is in flight or just
              // applied — its updateToken already re-establishes signaling, so
              // only re-register when this call applied a fresh token.
              if (result === 'fresh' && device.state === Device.State.Unregistered) {
                try {
                  await device.register();
                } catch (regErr) {
                  console.warn('Twilio re-register after token refresh failed:', regErr);
                  setErrorMessage(err.message || 'Voice connection expired');
                  setStatus('error');
                  reportOffline();
                }
              }
            })();
            return;
          }
          console.error('Twilio Device Error:', err);
          if (!cancelled) {
            setErrorMessage(err.message || 'Voice connection error');
            setStatus('error');
            reportOffline();
          }
        });

        await device.register();
        if (cancelled) {
          device.destroy();
          return;
        }
        deviceRef.current = device;
      } catch (err: any) {
        if (!cancelled) {
          setErrorMessage(err.message);
          setStatus('error');
          reportOffline();
        }
      }
    };

    boot();

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (missedToastTimerRef.current) clearTimeout(missedToastTimerRef.current);
      reportOffline();
      deviceRef.current?.destroy();
      deviceRef.current = null;
    };
  }, []);

  // Clear presence when the tab is hidden/closed so inbound calls reach the
  // offline-forward number without waiting out the server-side TTL.
  useEffect(() => {
    const handleUnload = () => reportOffline(true);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [reportOffline]);

  const startTimer = () => {
    setCallDuration(0);
    timerRef.current = window.setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  /**
   * Phase 2D call-end routing. Power Dialer handles its own inline post-call
   * panel; direct/inbound calls open the global unified host when the server
   * still requires an outcome, or acknowledge a reliable automatic technical
   * result with zero employee clicks.
   */
  const finalizeCallOutcome = useCallback(
    async (
      sid: string | null,
      connected: boolean,
      surface: 'global' | 'power_dialer',
      dialMode: 'queue' | 'adhoc' | 'direct',
    ) => {
      if (!sid) return;
      if (surface === 'power_dialer') {
        powerDialerEndedCall.value = {
          callSid: sid,
          connected,
          dialMode,
          at: Date.now(),
        };
        return;
      }
      try {
        let ctx = await apiGetPostCallContext({ callSid: sid });
        if (
          ctx.outcome_state === 'recorded' &&
          ctx.business_outcome_source &&
          ctx.business_outcome_source !== 'employee'
        ) {
          const label = ctx.business_outcome
            ? POST_CALL_OUTCOME_LABELS[ctx.business_outcome] || ctx.business_outcome
            : 'Technical result';
          postCallNotice.value = `Call result recorded automatically: ${label}`;
          notifyPostCallChanged();
          return;
        }
        if (!connected && ctx.direction === 'outbound') {
          // Provider terminal status callbacks may arrive just after WebRTC
          // disconnect; give them a brief moment before prompting a manual
          // outcome for a call that never connected.
          await new Promise((resolve) => setTimeout(resolve, 900));
          try {
            ctx = await apiGetPostCallContext({ callSid: sid });
            if (ctx.outcome_state === 'recorded') {
              if (ctx.business_outcome_source && ctx.business_outcome_source !== 'employee') {
                const label = ctx.business_outcome
                  ? POST_CALL_OUTCOME_LABELS[ctx.business_outcome] || ctx.business_outcome
                  : 'Technical result';
                postCallNotice.value = `Call result recorded automatically: ${label}`;
              }
              notifyPostCallChanged();
              return;
            }
          } catch {
            /* fall through */
          }
        }
        if (connected || ctx.outcome_state === 'required') {
          openPostCallPrompt({
            key: ctx.call_id,
            callId: ctx.call_id,
            callSid: ctx.call_sid || sid,
            origin: 'call_ended',
          });
        } else {
          notifyPostCallChanged();
        }
      } catch {
        if (connected) {
          openPostCallPrompt({ key: sid, callSid: sid, origin: 'call_ended' });
        }
      }
    },
    [],
  );

  const handleAcceptIncoming = useCallback(() => {
    if (!incomingCall) return;
    // Refuse dual-call: accept only when idle (busy path already auto-rejected)
    if (!isIdleForInbound(statusRef.current, currentCallRef.current)) {
      try {
        incomingCall.reject();
      } catch {
        /* ignore */
      }
      setIncomingCall(null);
      notifyBusyRejectRef.current(incomingCall);
      return;
    }

    const call = incomingCall;
    currentCallRef.current = call;
    setStatus('connected');
    setIsMuted(false);
    startTimer();

    const from = extractIncomingFrom(call);
    if (from) {
      setActiveContact({ phone: from });
      apiLookupCaller(from)
        .then((details) => {
          if (details?.name) {
            setActiveContact({ name: details.name, phone: from });
          }
        })
        .catch(() => {
          /* keep phone-only contact */
        });
    }

    const callParams: any = call.parameters || {};
    lastCallSidRef.current = callParams.CallSid || callParams.callSid || null;
    setLastCallSid(lastCallSidRef.current);
    pendingInboundCallbackRef.current = null;

    // Attribute the answered inbound call to this operator. The inbound
    // call_logs row is created without an operator (the webhook cannot know
    // who answers), so without this tag the analytics leaderboard never
    // credits anyone for answered inbound calls. Best-effort and idempotent:
    // the first acceptor wins server-side. When the call unambiguously
    // matches an outstanding callback, the backend links it and returns the
    // obligation id so a lightweight resolution prompt can appear after hangup.
    if (lastCallSidRef.current) {
      const sid = lastCallSidRef.current;
      apiAttachInboundCallOperator(sid)
        .then((res) => {
          const linked = res?.callback_obligation;
          if (linked?.obligation_id) {
            const pending = {
              obligationId: linked.obligation_id,
              callSid: sid,
              label: 'Inbound callback',
            };
            pendingInboundCallbackRef.current = pending;
            // If the call ended while attribution was in flight, re-evaluate
            // the unified post-call context now that the callback is linked.
            if (currentCallRef.current !== call) {
              pendingInboundCallbackRef.current = null;
              void finalizeCallOutcome(sid, true, 'global', 'direct');
            }
          }
        })
        .catch((err) => console.warn('Inbound call attribution failed:', err));
    }

    call.on('disconnect', () => {
      const endedSid = lastCallSidRef.current;
      pendingInboundCallbackRef.current = null;
      void finalizeCallOutcome(endedSid, true, 'global', 'direct');
      setStatus('ready');
      setActiveContact(null);
      setIsMuted(false);
      stopTimer();
      currentCallRef.current = null;
    });

    call.on('error', (err: any) => {
      console.error('Incoming Call Error:', err);
      setStatus('ready');
      setActiveContact(null);
      stopTimer();
      setErrorMessage(err.message);
      currentCallRef.current = null;
    });

    call.accept();
    setIncomingCall(null);
  }, [incomingCall]);

  const handleRejectIncoming = () => {
    if (incomingCall) {
      incomingCall.reject();
      setIncomingCall(null);
    }
  };

  const finishOutboundCallbackAttempt = useCallback((connectedOverride?: boolean) => {
    const pending = pendingOutboundCallbackRef.current;
    if (!pending) return;
    pendingOutboundCallbackRef.current = null;
    const sid = lastCallSidRef.current;
    const connected = connectedOverride ?? pending.connected;
    // Free the phone/contact hold as soon as the call ends; connected returns
    // open the unified post-call host which resolves the obligation explicitly.
    apiReleaseCallbackReservation(pending.obligationId).catch(() => {});
    if (!connected) {
      apiKeepCallbackOutstanding(pending.obligationId, {
        call_sid: sid,
        successful_contact: false,
      })
        .catch(() => {})
        .finally(() => {
          notifyPostCallChanged();
        });
    }
  }, []);

  // 2. Outbound Call Trigger
  const makeCall = useCallback(async (phoneNumber: string, options: CallOptions = {}) => {
    // Demo accounts are read-only: no outbound/inbound Twilio calls. Surface
    // the restriction instead of a generic "device not ready" error.
    if (isDemo.value) {
      setErrorMessage('Calling is disabled in the demo account.');
      return;
    }
    // A real device is required EXCEPT in mock mode (no WebRTC device). The
    // old `!deviceRef.current` guard short-circuited the mock branch entirely,
    // so mock/simulated dials silently did nothing and never logged a call.
    if (status !== 'ready' || (!deviceRef.current && !mockModeRef.current)) {
      console.warn('Device not ready to make call');
      // Surface the block instead of a silent no-op — otherwise the operator
      // believes the dial happened (and wonders why it was never counted).
      setErrorMessage('Phone is not ready yet. Please wait a moment and try again.');
      if (options.callbackObligationId) {
        apiReleaseCallbackReservation(options.callbackObligationId).catch(() => {});
      }
      return;
    }

    // Drop any ringing inbound before leaving idle (prevents dual-path UI)
    rejectPendingIncoming(true);

    // Pre-dispatch eligibility feedback: explain when the recipient cannot be
    // called (opted out / suppressed / invalid number) without exposing
    // sensitive information. The backend re-checks at dial time; a failed
    // preflight request never blocks the call attempt (fail-open to server).
    if (!options.conferenceRoom && !options.role) {
      try {
        if (typeof apiCheckCommunicationEligibility === 'function') {
          const entityType = options.leadId
            ? 'lead'
            : options.agentId
              ? 'agent'
              : options.buyerId
                ? 'buyer'
                : undefined;
          const eligibility = await apiCheckCommunicationEligibility({
            channel: 'call',
            purpose: 'promotional',
            ...(entityType
              ? { entity_type: entityType, entity_id: options.leadId || options.agentId || options.buyerId }
              : {}),
            phone: phoneNumber,
          });
          if (eligibility && !eligibility.eligible) {
            setErrorMessage(eligibility.message || 'This contact cannot be called.');
            return;
          }
        }
      } catch {
        /* preflight is advisory; server enforces eligibility */
      }
    }

    // Fresh call -> fresh DTMF echo.
    setSentDigits([]);
    setCallbackPrompt(null);
    callOptionsRef.current = options;
    callConnectedRef.current = false;
    pendingOutboundCallbackRef.current = options.callbackObligationId
      ? { obligationId: options.callbackObligationId, connected: false }
      : null;

    // Mock mode: simulated call without WebRTC.
    if (mockModeRef.current) {
      setStatus('dialing');
      setActiveContact({ phone: phoneNumber });
      setIsMuted(false);
      const mockDialMode =
        options.callbackObligationId ? 'callback' : options.dialMode || 'direct';
      apiPostMockCall(
        options.leadId || null,
        options.agentId || null,
        options.buyerId || null,
        options.callbackObligationId || null,
        phoneNumber,
        mockDialMode === 'direct' ? 'direct' : mockDialMode === 'adhoc' ? 'adhoc' : 'queue',
        options.callbackObligationId
          ? undefined
          : {
              queue_mode: options.queueMode || null,
              queue_owner_operator_id: options.queueOwnerOperatorId || null,
              queue_list_id: options.queueListId || null,
            },
      )
        .then(({ call_sid }) => {
          mockCallSidRef.current = call_sid;
          lastCallSidRef.current = call_sid;
          setLastCallSid(call_sid);
          setStatus('ringing');
          return new Promise((r) => setTimeout(r, 2000));
        })
        .then(() => {
          if (!mockCallSidRef.current) return;
          if (pendingOutboundCallbackRef.current) {
            pendingOutboundCallbackRef.current.connected = true;
          }
          callConnectedRef.current = true;
          setStatus('connected');
          startTimer();
        })
        .catch((err) => {
          console.error('Mock call failed:', err);
          pendingOutboundCallbackRef.current = null;
          if (options.callbackObligationId) {
            apiReleaseCallbackReservation(options.callbackObligationId).catch(() => {});
          }
          setStatus('ready');
          setActiveContact(null);
          setErrorMessage(
            err instanceof Error && err.message
              ? err.message
              : 'Failed to start simulated call.',
          );
        });
      return;
    }

    setStatus('dialing');
    setActiveContact({ phone: phoneNumber });
    setIsMuted(false);

    try {
      const operator = getOperatorUsername();

      const params = {
        phoneNumber: phoneNumber,
        To: phoneNumber,
        ...(options.leadId && { lead_id: options.leadId }),
        ...(options.agentId && { agent_id: options.agentId }),
        ...(options.buyerId && { buyer_id: options.buyerId }),
        ...(options.conferenceRoom && { conference_room: options.conferenceRoom }),
        ...(options.role && { role: options.role }),
        // Phase 2D: explicit context so direct calls never get queue mechanics.
        dial_mode: options.dialMode || 'direct',
        ...(options.callbackObligationId
          ? { callback_obligation_id: options.callbackObligationId }
          : {
              ...(options.queueMode && { queue_mode: options.queueMode }),
              ...(options.queueOwnerOperatorId && { queue_owner_operator_id: options.queueOwnerOperatorId }),
              ...(options.queueListId && { queue_list_id: options.queueListId }),
            }),
        ...(operator && { operator }),
      };

      const device = deviceRef.current;
      if (!device) return;
      const call = await device.connect({ params });
      currentCallRef.current = call;

      const callParams: any = (call as any).parameters || {};
      lastCallSidRef.current = callParams.CallSid || callParams.callSid || null;
      setLastCallSid(lastCallSidRef.current);

      call.on('ringing', () => setStatus('ringing'));

      call.on('accept', () => {
        callConnectedRef.current = true;
        if (pendingOutboundCallbackRef.current) {
          pendingOutboundCallbackRef.current.connected = true;
        }
        setStatus('connected');
        startTimer();
      });

      call.on('disconnect', () => {
        const endedSid = lastCallSidRef.current;
        const connected = callConnectedRef.current;
        finishOutboundCallbackAttempt(connected);
        setStatus('ready');
        setActiveContact(null);
        setIsMuted(false);
        stopTimer();
        currentCallRef.current = null;
        const opts = callOptionsRef.current;
        void finalizeCallOutcome(
          endedSid,
          connected,
          opts.postCallSurface || 'global',
          opts.dialMode || 'direct',
        );
      });

      call.on('cancel', () => {
        const endedSid = lastCallSidRef.current;
        finishOutboundCallbackAttempt(false);
        setStatus('ready');
        setActiveContact(null);
        stopTimer();
        currentCallRef.current = null;
        const opts = callOptionsRef.current;
        void finalizeCallOutcome(
          endedSid,
          false,
          opts.postCallSurface || 'global',
          opts.dialMode || 'direct',
        );
      });

      call.on('error', (err) => {
        console.error('Call Error:', err);
        const endedSid = lastCallSidRef.current;
        finishOutboundCallbackAttempt(false);
        setStatus('ready');
        setActiveContact(null);
        stopTimer();
        setErrorMessage(err.message);
        currentCallRef.current = null;
        const opts = callOptionsRef.current;
        void finalizeCallOutcome(
          endedSid,
          false,
          opts.postCallSurface || 'global',
          opts.dialMode || 'direct',
        );
      });
    } catch (err: any) {
      pendingOutboundCallbackRef.current = null;
      if (options.callbackObligationId) {
        apiReleaseCallbackReservation(options.callbackObligationId).catch(() => {});
      }
      setStatus('ready');
      setActiveContact(null);
      setErrorMessage(err.message);
    }
  }, [status, rejectPendingIncoming, finishOutboundCallbackAttempt]);

  const hangup = useCallback(
    (simulatedResult?: 'no_answer' | 'voicemail' | 'busy' | 'failed' | null) => {
      if (mockModeRef.current) {
        const endedSid = mockCallSidRef.current;
        const connected = callConnectedRef.current;
        const opts = callOptionsRef.current;
        stopTimer();
        if (endedSid) {
          const validSimulated =
            simulatedResult === 'no_answer' ||
            simulatedResult === 'voicemail' ||
            simulatedResult === 'busy' ||
            simulatedResult === 'failed'
              ? simulatedResult
              : null;
          const simulated = validSimulated || (!connected ? ('failed' as const) : null);
          mockCallSidRef.current = null;
          apiEndMockCall(endedSid, simulated)
            .catch(() => {})
            .finally(() => {
              finishOutboundCallbackAttempt(connected);
              setStatus('ready');
              setActiveContact(null);
              setIsMuted(false);
              void finalizeCallOutcome(
                endedSid,
                connected,
                opts.postCallSurface || 'global',
                opts.dialMode || 'direct',
              );
            });
        } else {
          finishOutboundCallbackAttempt(connected);
          setStatus('ready');
          setActiveContact(null);
          setIsMuted(false);
        }
        return;
      }
      if (currentCallRef.current) {
        currentCallRef.current.disconnect();
      }
    },
    [finishOutboundCallbackAttempt, finalizeCallOutcome],
  );

  const toggleMute = useCallback(() => {
    if (mockModeRef.current) {
      setIsMuted((prev) => !prev);
      return;
    }
    if (currentCallRef.current) {
      const nextMuteState = !isMuted;
      currentCallRef.current.mute(nextMuteState);
      setIsMuted(nextMuteState);
    }
  }, [isMuted]);

  const sendDTMF = useCallback((digit: string) => {
    if (!DTMF_PATTERN.test(digit)) {
      console.warn('Ignored invalid DTMF input');
      return;
    }
    // Mock mode has no live Call to carry the tones (RTCDTMFSender needs a real
    // WebRTC leg) — record the press so local dev and tests can observe it.
    if (mockModeRef.current) {
      console.info('[mock] DTMF digit sent:', digit);
      setSentDigits((prev) => [...prev, digit]);
      return;
    }
    currentCallRef.current?.sendDigits(digit);
    setSentDigits((prev) => [...prev, digit]);
  }, []);

  const clearSentDigits = useCallback(() => setSentDigits([]), []);

  const tagDisposition = useCallback((disposition: CallDisposition) => {
    const callSid = lastCallSidRef.current;
    if (!callSid) return;
    apiTagDisposition(callSid, disposition).catch((err) =>
      console.warn('Disposition tagging failed:', err),
    );
  }, []);

  return (
    <TwilioVoiceContext.Provider
      value={{
        status,
        callDuration,
        isMuted,
        activeContact,
        errorMessage,
        makeCall,
        hangup,
        isMock,
        toggleMute,
        sendDTMF,
        sentDigits,
        clearSentDigits,
        tagDisposition,
        lastCallSid,
        callbackPrompt,
        clearCallbackPrompt: () => setCallbackPrompt(null),
      }}
    >
      {children}
      <IncomingCallModal
        incomingCall={incomingCall}
        onAccept={handleAcceptIncoming}
        onReject={handleRejectIncoming}
      />
      {missedCallToast && (
        <div
          class="toast toast-top toast-end z-[10000] pointer-events-none"
          role="status"
          aria-live="polite"
        >
          <Alert variant="warning" className="shadow-lg max-w-sm">
            {missedCallToast}
          </Alert>
        </div>
      )}
    </TwilioVoiceContext.Provider>
  );
}
