import type { CallbackPostCallPrompt } from '../lib/calls';

export type CallStatus = 
  | 'uninitialized' // No token fetched yet
  | 'ready'         // Token active, WebRTC device registered
  | 'dialing'       // Outbound call initiated, waiting for ring
  | 'ringing'       // Callee's phone is ringing
  | 'connected'     // In active call
  | 'reconnecting'  // WebRTC handling network jitter
  | 'error';        // Permission or token failure

export interface CallOptions {
  leadId?: string;
  agentId?: string;
  buyerId?: string;
  conferenceRoom?: string; // For Listen/Whisper/Barge
  role?: 'agent' | 'whisper' | 'barge'; // Conference role
  /** Ad-hoc filtered queue or direct call context for Phase 2D auto-outcomes. */
  dialMode?: 'queue' | 'adhoc' | 'direct';
  /** Phase 2E: queue context revalidated server-side immediately before dispatch. */
  queueMode?: 'shared' | 'mine' | 'owner';
  queueOwnerOperatorId?: string | null;
  queueListId?: string | null;
  /** Phase 2C: callback return context; provider-initiated attempt linkage. */
  callbackObligationId?: string;
  /** Phase 2D: 'power_dialer' keeps post-call inline; global opens the host. */
  postCallSurface?: 'global' | 'power_dialer';
}

export type CallDisposition =
  | 'Answered'
  | 'No Answer'
  | 'No Answer (VM Drop)'
  | 'Follow-up'
  | 'missed'
  | 'busy';

export interface TwilioVoiceContextType {
  status: CallStatus;
  callDuration: number; // Duration in seconds
  isMuted: boolean;
  activeContact: { name?: string; phone: string } | null;
  errorMessage: string | null;
  makeCall: (phoneNumber: string, options?: CallOptions) => Promise<void>;
  /** Optional mock-mode simulated result for QA technical auto-outcome flow. */
  hangup: (
    simulatedResult?: 'no_answer' | 'voicemail' | 'busy' | 'failed' | null,
  ) => void;
  /** True when Twilio is unconfigured and the dev mock call path is active. */
  isMock: boolean;
  toggleMute: () => void;
  sendDTMF: (digit: string) => void;
  /**
   * Digits sent on the current call via the in-call DTMF keypad, in order.
   * Recorded in BOTH real and mock mode (an IVR offers no feedback channel, so
   * the keypad echoes presses); reset when a new outbound call starts. In mock
   * mode there is no live Call object, so this is also the observable record
   * dev/tests assert against.
   */
  sentDigits: string[];
  /** Clear the sent-digits echo (e.g. after a misdial). */
  clearSentDigits: () => void;
  /** Tag the most recent call with a canonical disposition for analytics. */
  tagDisposition: (disposition: CallDisposition) => void;
  /** Provider/browser call SID of the current or most recent call. */
  lastCallSid: string | null;
  /** Phase 2C lightweight post-call callback resolution prompt (null when none). */
  callbackPrompt: CallbackPostCallPrompt | null;
  clearCallbackPrompt: () => void;
}