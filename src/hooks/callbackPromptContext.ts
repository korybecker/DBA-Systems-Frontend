/**
 * frontend/src/hooks/callbackPromptContext.ts
 *
 * In-memory handoff from the global callback resolution prompt to the Calls
 * Schedule Next modal. Notes and supporting call evidence never go into URL
 * parameters.
 */

import { signal } from '@preact/signals';

export interface PendingCallbackScheduleContext {
  obligationId: string;
  note: string;
  callSid: string | null;
  successfulContact: boolean;
}

export const pendingCallbackScheduleContext = signal<PendingCallbackScheduleContext | null>(null);
