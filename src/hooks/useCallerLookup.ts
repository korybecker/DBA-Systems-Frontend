/**
 * frontend/src/hooks/useCallerLookup.ts
 *
 * Resolves CRM identity for an inbound Twilio call's phone number.
 * Used by the global IncomingCallModal.
 */

import { useState, useEffect } from 'preact/hooks';
import { apiLookupCaller, type CallerDetails } from '../api/client';

export function useCallerLookup(incomingCall: any | null): CallerDetails | null {
  const [caller, setCaller] = useState<CallerDetails | null>(null);

  useEffect(() => {
    if (!incomingCall) {
      setCaller(null);
      return;
    }

    // Extract raw caller phone from Twilio parameters
    const rawFrom = incomingCall.parameters?.From || incomingCall.customParameters?.get('From') || '';
    if (!rawFrom) return;

    let cancelled = false;

    apiLookupCaller(rawFrom)
      .then((data) => {
        if (!cancelled) setCaller(data);
      })
      .catch(() => {
        if (!cancelled) {
          setCaller({
            type: 'unknown',
            name: 'Incoming Call',
            detail: rawFrom,
            id: null,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [incomingCall]);

  return caller;
}
