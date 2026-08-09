import { createContext, ComponentChildren } from 'preact';
import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { Device, Call } from '@twilio/voice-sdk';
import { CallStatus, CallOptions, CallDisposition, TwilioVoiceContextType } from './TwilioVoiceContext.types';
import { IncomingCallModal } from '../components/common/IncomingCallModal';
import { getOperatorUsername } from '../lib/auth';

export const TwilioVoiceContext = createContext<TwilioVoiceContextType | null>(null);

export function TwilioVoiceProvider({ children }: { children: ComponentChildren }) {
  const [status, setStatus] = useState<CallStatus>('uninitialized');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeContact, setActiveContact] = useState<{ name?: string; phone: string } | null>(null);
  const [incomingCall, setIncomingCall] = useState<any | null>(null);

  // Persistent WebRTC refs (prevents re-triggering re-renders or breaking calls)
  const deviceRef = useRef<Device | null>(null);
  const currentCallRef = useRef<Call | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCallSidRef = useRef<string | null>(null);

  // 1. Fetch Token & Initialize Device
  const initDevice = useCallback(async () => {
    try {
      // Pull JWT token from backend endpoint
      const res = await fetch('/api/twilio/token', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('access_token')}`, // or your auth store
        },
      });

      if (!res.ok) throw new Error('Failed to fetch Twilio voice token');
      const { token } = await res.json();

      // Instantiate Twilio Device
      const device = new Device(token, {
        logLevel: 1, // Set to 0 in production
        codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
      });

      device.on('incoming', (call: any) => {
        setIncomingCall(call);

        // Auto-clear state if caller hangs up before answer
        call.on('cancel', () => setIncomingCall(null));
        call.on('disconnect', () => setIncomingCall(null));
      });

      device.on('registered', () => {
        setStatus('ready');
        setErrorMessage(null);
      });

      device.on('error', (err: any) => {
        console.error('Twilio Device Error:', err);
        setErrorMessage(err.message || 'Voice connection error');
        setStatus('error');
      });

      await device.register();
      deviceRef.current = device;
    } catch (err: any) {
      setErrorMessage(err.message);
      setStatus('error');
    }
  }, []);

  const handleAcceptIncoming = useCallback(() => {
    if (!incomingCall) return;

    const call = incomingCall;
    currentCallRef.current = call;
    setStatus('connected');
    setIsMuted(false);
    startTimer();

    // Attach call lifecycle listeners to the incoming call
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

  useEffect(() => {
    initDevice();

    // Cleanup on app unmount
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      deviceRef.current?.destroy();
    };
  }, [initDevice]);

  // Helper: Start/Stop Call Timer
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

  // 2. Outbound Call Trigger
  const makeCall = useCallback(async (phoneNumber: string, options: CallOptions = {}) => {
    if (!deviceRef.current || status !== 'ready') {
      console.warn('Device not ready to make call');
      return;
    }

    setStatus('dialing');
    setActiveContact({ phone: phoneNumber });
    setIsMuted(false);

    try {
      // Operator attribution for analytics (JWT sub = username)
      const operator = getOperatorUsername();

      // Pass custom parameters to TwiML endpoint on backend
      const params = {
        phoneNumber: phoneNumber, // 👈 Explicitly send phoneNumber so Twilio doesn't override it
        To: phoneNumber,
        ...(options.leadId && { lead_id: options.leadId }),
        ...(options.agentId && { agent_id: options.agentId }),
        ...(options.conferenceRoom && { conference_room: options.conferenceRoom }),
        ...(options.role && { role: options.role }),
        ...(operator && { operator }),
      };

      const call = await deviceRef.current.connect({ params });
      currentCallRef.current = call;

      // Capture the CallSid for disposition tagging (analytics)
      const callParams: any = (call as any).parameters || {};
      lastCallSidRef.current = callParams.CallSid || callParams.callSid || null;

      // Call-level Event Listeners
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
  }, [status]);

  // 3. Hangup Call
  const hangup = useCallback(() => {
    if (currentCallRef.current) {
      currentCallRef.current.disconnect();
    }
  }, []);

  // 4. Mute / Unmute
  const toggleMute = useCallback(() => {
    if (currentCallRef.current) {
      const nextMuteState = !isMuted;
      currentCallRef.current.mute(nextMuteState);
      setIsMuted(nextMuteState);
    }
  }, [isMuted]);

  // 5. Send DTMF (Keypad Digits like 1, 2, #)
  const sendDTMF = useCallback((digit: string) => {
    if (currentCallRef.current) {
      currentCallRef.current.sendDigits(digit);
    }
  }, []);

  // 6. Tag the most recent call with a canonical disposition (analytics).
  //    Fire-and-forget: disposition tagging must never block the dialer flow.
  const tagDisposition = useCallback((disposition: CallDisposition) => {
    const callSid = lastCallSidRef.current;
    if (!callSid) return;
    fetch('/api/twilio/disposition-cleanup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('access_token')}`,
      },
      body: JSON.stringify({ call_sid: callSid, disposition }),
    }).catch((err) => console.warn('Disposition tagging failed:', err));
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
    </TwilioVoiceContext.Provider>
  );
}