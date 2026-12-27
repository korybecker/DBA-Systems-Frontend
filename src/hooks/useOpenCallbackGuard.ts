/**
 * frontend/src/hooks/useOpenCallbackGuard.ts
 *
 * Direct-dial callback recognition for CallButton: before placing a manual
 * call outside Calls, look up visible outstanding callback work for the phone
 * and present the callback context (or restriction) instead of silently
 * bypassing responsibility.
 */

import { useState } from 'preact/hooks';
import { apiFindOpenCallbackMatch } from '../api/client';
import type { CallOptions } from '../context/TwilioVoiceContext.types';

export function useOpenCallbackGuard(
  makeCall: (phone: string, options?: CallOptions) => Promise<void>,
) {
  const [match, setMatch] = useState<any | null>(null);
  const [checking, setChecking] = useState(false);

  const call = async (
    phoneNumber: string,
    metadata?: Record<string, any>,
  ) => {
    if (metadata?.callbackObligationId) {
      await makeCall(phoneNumber, metadata);
      return;
    }
    setChecking(true);
    try {
      const contactType = metadata?.leadId
        ? 'lead'
        : metadata?.agentId
          ? 'agent'
          : metadata?.buyerId
            ? 'buyer'
            : null;
      const contactId = metadata?.leadId || metadata?.agentId || metadata?.buyerId || null;
      const result = await apiFindOpenCallbackMatch({
        phone: phoneNumber,
        contact_type: contactType,
        contact_id: contactId,
      });
      if (result?.match) {
        setMatch(result.match);
        return;
      }
    } catch {
      // Preserve deliberate manual calling if lookup fails; backend still
      // enforces eligibility and reservations.
    } finally {
      setChecking(false);
    }
    await makeCall(phoneNumber, metadata);
  };

  const continueWithoutCallback = (phoneNumber: string, metadata?: Record<string, any>) => {
    setMatch(null);
    makeCall(phoneNumber, metadata).catch(() => {});
  };

  const openCallback = () => {
    window.location.href = match?.link || '/calls?view=needs_callback';
  };

  return {
    match,
    checking,
    call,
    close: () => setMatch(null),
    continueWithoutCallback,
    openCallback,
  };
}
