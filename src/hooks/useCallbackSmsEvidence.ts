/**
 * frontend/src/hooks/useCallbackSmsEvidence.ts
 *
 * Contact-scoped SMS evidence loader for the Calls callback resolution modal.
 * Fetches messages only when the employee selects SMS evidence, using the
 * callback obligation's contact identity / phone key so only relevant messages
 * that satisfy backend evidence validation are shown.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiGetContactSmsEvidence,
  type SmsContactEvidenceMessage,
} from '../api/client';

export interface CallbackSmsEvidenceParams {
  contact_type?: string | null;
  contact_id?: string | null;
  phone_key?: string | null;
}

export function useCallbackSmsEvidence(enabled: boolean, params: CallbackSmsEvidenceParams) {
  const [items, setItems] = useState<SmsContactEvidenceMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const contactType = params.contact_type || null;
  const contactId = params.contact_id || null;
  const phoneKey = params.phone_key || null;

  useEffect(() => {
    if (!enabled) return;
    if (!phoneKey && !(contactType && contactId)) {
      setItems([]);
      setError('This callback has no contact phone information to match SMS evidence.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiGetContactSmsEvidence({
      contact_type: contactType,
      contact_id: contactId,
      phone_key: phoneKey,
      limit: 25,
    })
      .then((result) => {
        if (!cancelled) setItems(result.items || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setItems([]);
          setError(err instanceof Error ? err.message : 'Failed to load contact SMS messages.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, contactType, contactId, phoneKey, reloadTick]);

  const reload = useCallback(() => setReloadTick((tick) => tick + 1), []);
  return { items, loading, error, reload };
}
