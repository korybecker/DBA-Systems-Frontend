/**
 * frontend/src/hooks/usePostCallHost.ts
 *
 * Global host state for direct/inbound/callback-readback post-call prompts:
 * context loading, outstanding required-outcome queue refresh (server-persisted
 * across navigation/refresh/logout), and submission completion.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiGetOutstandingOutcomes,
  apiGetPostCallContext,
  type OrgOperator,
} from '../api/client';
import { isAuthenticated } from '../lib/auth';
import type { PostCallContext, PostCallOutcomeResponse } from '../lib/postCall';
import {
  closePostCallPrompt,
  notifyPostCallChanged,
  openPostCallPrompt,
  outstandingLoading,
  outstandingOutcomes,
  postCallNotice,
  postCallPrompt,
  type PostCallPrompt,
} from '../lib/postCallQueue';
import { useOrgOperators } from './useOrgOperators';

export interface UsePostCallHostResult {
  operators: OrgOperator[];
  prompt: PostCallPrompt | null;
  context: PostCallContext | null;
  loadingContext: boolean;
  contextError: string | null;
  outstanding: typeof outstandingOutcomes.value;
  outstandingLoading: boolean;
  showOutstandingList: boolean;
  setShowOutstandingList: (open: boolean) => void;
  notice: string | null;
  minimizePrompt: () => void;
  refreshOutstanding: () => Promise<void>;
  openOutstandingItem: (item: typeof outstandingOutcomes.value[number]) => void;
  handleSubmitted: (result: PostCallOutcomeResponse) => void;
}

export function usePostCallHost(prompt: PostCallPrompt | null): UsePostCallHostResult {
  const { operators } = useOrgOperators();
  const [context, setContext] = useState<PostCallContext | null>(null);
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [showOutstandingList, setShowOutstandingList] = useState(false);

  const refreshOutstanding = useCallback(async () => {
    if (!isAuthenticated.value) {
      outstandingOutcomes.value = [];
      return;
    }
    outstandingLoading.value = true;
    try {
      const data = await apiGetOutstandingOutcomes(50);
      outstandingOutcomes.value = data.items || [];
    } catch {
      /* best-effort; keep previous list */
    } finally {
      outstandingLoading.value = false;
    }
  }, []);

  useEffect(() => {
    void refreshOutstanding();
    const onChange = () => {
      void refreshOutstanding();
    };
    window.addEventListener('post-call-changed', onChange);
    return () => window.removeEventListener('post-call-changed', onChange);
  }, [refreshOutstanding]);

  useEffect(() => {
    if (!prompt) {
      setContext(null);
      setContextError(null);
      return;
    }
    let cancelled = false;
    setLoadingContext(true);
    setContextError(null);
    apiGetPostCallContext({ callId: prompt.callId, callSid: prompt.callSid })
      .then((ctx) => {
        if (!cancelled) setContext(ctx);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setContext(null);
          setContextError(
            err?.detail?.detail || err?.detail || err?.message || 'Unable to load post-call context',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingContext(false);
        void refreshOutstanding();
      });
    return () => {
      cancelled = true;
    };
  }, [prompt?.callId, prompt?.callSid, prompt?.key, refreshOutstanding]);

  // Clear automatic-outcome toast after a few seconds.
  useEffect(() => {
    const value = postCallNotice.value;
    if (!value) return;
    const timer = window.setTimeout(() => {
      postCallNotice.value = null;
    }, 4500);
    return () => clearTimeout(timer);
  }, [postCallNotice.value]);

  const minimizePrompt = useCallback(() => {
    closePostCallPrompt();
    setShowOutstandingList(false);
    void refreshOutstanding();
  }, [refreshOutstanding]);

  const openOutstandingItem = useCallback((item: typeof outstandingOutcomes.value[number]) => {
    openPostCallPrompt({
      key: item.call_id,
      callId: item.call_id,
      callSid: item.call_sid,
      origin: 'outstanding',
      label: item.contact_name,
    });
    setShowOutstandingList(false);
  }, []);

  const handleSubmitted = useCallback(
    (result: PostCallOutcomeResponse) => {
      closePostCallPrompt();
      setContext(null);
      setShowOutstandingList(false);
      void refreshOutstanding();
      notifyPostCallChanged();
      if (result.actions && result.actions.event_ids && result.actions.event_ids.length > 0) {
        window.dispatchEvent(new CustomEvent('events-changed'));
      }
    },
    [refreshOutstanding],
  );

  return {
    operators,
    prompt,
    context,
    loadingContext,
    contextError,
    outstanding: outstandingOutcomes.value,
    outstandingLoading: outstandingLoading.value,
    showOutstandingList,
    setShowOutstandingList,
    notice: postCallNotice.value,
    minimizePrompt,
    refreshOutstanding,
    openOutstandingItem,
    handleSubmitted,
  };
}

export type { PostCallPrompt };
export { postCallPrompt };
