/**
 * frontend/src/hooks/useUnsubscribe.ts
 *
 * State + side effects for the PUBLIC /unsubscribe page (no session/auth).
 *
 * Opening the page from an email's unsubscribe link IS the unsubscribe: on
 * mount it records the opt-out (buyer.email_subscribed -> 0, mirroring the SMS
 * consent model) and loads the resulting status. `resubscribe()` clears the
 * opt-out. Invalid/expired tokens surface as an `invalid` state.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  APIError,
  apiResubscribeMarketing,
  apiUnsubscribeMarketing,
} from '../api/client';
import type { SubscriptionStatus } from '../lib/types';

export type UnsubscribeState = 'loading' | 'invalid' | 'ready' | 'error';

export interface UseUnsubscribeResult {
  state: UnsubscribeState;
  status: SubscriptionStatus | null;
  error: string | null;
  isResubscribing: boolean;
  notice: string | null;
  resubscribe: () => Promise<void>;
}

export function useUnsubscribe(email: string, token: string): UseUnsubscribeResult {
  const [state, setState] = useState<UnsubscribeState>('loading');
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isResubscribing, setIsResubscribing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!email || !token) {
      setState('invalid');
      return;
    }
    let cancelled = false;
    setState('loading');
    // The click itself is the unsubscribe — record it, then render the result.
    apiUnsubscribeMarketing(email, token)
      .then((res) => {
        if (cancelled) return;
        setStatus(res);
        setState('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof APIError && err.status === 400) {
          setState('invalid');
          return;
        }
        setError(err instanceof Error ? err.message : 'Something went wrong.');
        setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [email, token]);

  const resubscribe = useCallback(async () => {
    if (!window.confirm('Resubscribe to Driven By Assets buyer opportunities?')) return;
    setIsResubscribing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiResubscribeMarketing(email, token);
      setStatus(res);
      setNotice("You're resubscribed — you'll keep receiving deals in your market.");
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resubscribe.');
    } finally {
      setIsResubscribing(false);
    }
  }, [email, token]);

  return { state, status, error, isResubscribing, notice, resubscribe };
}
