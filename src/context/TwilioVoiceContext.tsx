/**
 * frontend/src/context/TwilioVoiceContext.tsx
 *
 * Global Twilio Voice Device provider (WebRTC dialer). Owns device registration,
 * outbound connect, inbound accept/reject, and Option A busy soft-reject:
 * inbound while not idle is rejected immediately and surfaced as a transient toast.
 * SYSTEM_DESIGN: Twilio Voice / dialer; lone top-level context precedent (WebRTC refs).
 */

import { createContext, ComponentChildren } from 'preact';
import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { Device, Call } from '@twilio/voice-sdk';
import { CallStatus, CallOptions, CallDisposition, TwilioVoiceContextType } from './TwilioVoiceContext.types';
import { IncomingCallModal } from '../components/common/IncomingCallModal';
import { Alert } from '../components/ui';
import { getOperatorUsername } from '../lib/auth';
import { apiGetTwilioToken, apiLookupCaller, apiTagDisposition } from '../api/client';

export const TwilioVoiceContext = createContext<TwilioVoiceContextType | null>(null);

const MISSED_TOAST_MS = 4000;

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
      try {
        const { token } = await apiGetTwilioToken();
        if (cancelled) return;

        const device = new Device(token, {
          logLevel: 1,
          codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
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
          }
        });

        device.on('error', (err: any) => {
          console.error('Twilio Device Error:', err);
          if (!cancelled) {
            setErrorMessage(err.message || 'Voice connection error');
            setStatus('error');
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
        }
      }
    };

    boot();

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (missedToastTimerRef.current) clearTimeout(missedToastTimerRef.current);
      deviceRef.current?.destroy();
      deviceRef.current = null;
    };
  }, []);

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

    call.on('disconnect', () => {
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

  // 2. Outbound Call Trigger
  const makeCall = useCallback(async (phoneNumber: string, options: CallOptions = {}) => {
    if (!deviceRef.current || status !== 'ready') {
      console.warn('Device not ready to make call');
      return;
    }

    // Drop any ringing inbound before leaving idle (prevents dual-path UI)
    rejectPendingIncoming(true);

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
        ...(options.conferenceRoom && { conference_room: options.conferenceRoom }),
        ...(options.role && { role: options.role }),
        ...(operator && { operator }),
      };

      const call = await deviceRef.current.connect({ params });
      currentCallRef.current = call;

      const callParams: any = (call as any).parameters || {};
      lastCallSidRef.current = callParams.CallSid || callParams.callSid || null;

      call.on('ringing', () => setStatus('ringing'));

      call.on('accept', () => {
        setStatus('connected');
        startTimer();
      });

      call.on('disconnect', () => {
        setStatus('ready');
        setActiveContact(null);
        setIsMuted(false);
        stopTimer();
        currentCallRef.current = null;
      });

      call.on('cancel', () => {
        setStatus('ready');
        setActiveContact(null);
        stopTimer();
        currentCallRef.current = null;
      });

      call.on('error', (err) => {
        console.error('Call Error:', err);
        setStatus('ready');
        setActiveContact(null);
        stopTimer();
        setErrorMessage(err.message);
      });
    } catch (err: any) {
      setStatus('ready');
      setActiveContact(null);
      setErrorMessage(err.message);
    }
  }, [status, rejectPendingIncoming]);

  const hangup = useCallback(() => {
    if (currentCallRef.current) {
      currentCallRef.current.disconnect();
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (currentCallRef.current) {
      const nextMuteState = !isMuted;
      currentCallRef.current.mute(nextMuteState);
      setIsMuted(nextMuteState);
    }
  }, [isMuted]);

  const sendDTMF = useCallback((digit: string) => {
    if (currentCallRef.current) {
      currentCallRef.current.sendDigits(digit);
    }
  }, []);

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
        toggleMute,
        sendDTMF,
        tagDisposition,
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
