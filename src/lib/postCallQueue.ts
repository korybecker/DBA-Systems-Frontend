/**
 * frontend/src/lib/postCallQueue.ts
 *
 * Global Phase 2D signals connecting telephony call-end handling to the
 * unified post-call host and inline Power Dialer panel. Server-persisted
 * outstanding outcomes (outcome_state='required') remain the source of truth
 * across navigation/refresh/logout; these signals only track the in-session
 * prompt/queue UI state.
 */

import { signal } from '@preact/signals';
import type { OutstandingOutcomeItem } from './postCall';

export interface PostCallPrompt {
  key: string;
  callId?: string | null;
  callSid?: string | null;
  origin: 'call_ended' | 'outstanding' | 'manual';
  label?: string;
}

export const postCallPrompt = signal<PostCallPrompt | null>(null);
export const postCallNotice = signal<string | null>(null);
export const outstandingOutcomes = signal<OutstandingOutcomeItem[]>([]);
export const outstandingLoading = signal(false);

export interface PowerDialerEndedCall {
  callSid: string | null;
  connected: boolean;
  dialMode: 'queue' | 'adhoc' | 'direct';
  at: number;
}

export const powerDialerEndedCall = signal<PowerDialerEndedCall | null>(null);

export function openPostCallPrompt(prompt: PostCallPrompt) {
  postCallPrompt.value = prompt;
}

export function closePostCallPrompt() {
  postCallPrompt.value = null;
}

export function notifyPostCallChanged() {
  window.dispatchEvent(new CustomEvent('post-call-changed'));
}
