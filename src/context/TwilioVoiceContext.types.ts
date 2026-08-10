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
  conferenceRoom?: string; // For Listen/Whisper/Barge
  role?: 'agent' | 'whisper' | 'barge'; // Conference role
}

export type CallDisposition =
  | 'Answered'
  | 'No Answer'
  | 'No Answer (VM Drop)'
  | 'Dead'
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
  hangup: () => void;
  toggleMute: () => void;
  sendDTMF: (digit: string) => void;
  /** Tag the most recent call with a canonical disposition for analytics. */
  tagDisposition: (disposition: CallDisposition) => void;
}