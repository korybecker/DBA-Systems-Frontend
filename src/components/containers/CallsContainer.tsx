/**
 * frontend/src/components/containers/CallsContainer.tsx
 *
 * Wires the Calls history hook and the Phase 2C callback workspace hook to the
 * pure CallsPresenter. Also handles deep links from the post-call prompt and
 * legacy callback-list redirects (`/calls?view=needs_callback&contact_type=...`,
 * `/calls?obligation=...&schedule=1`).
 */

import { useEffect } from 'preact/hooks';
import { useSearch } from 'wouter-preact';
import { useCalls } from '../../hooks/useCalls';
import { useCallbackWorkspace } from '../../hooks/useCallbackWorkspace';
import { useCallOutcomeEditor } from '../../hooks/useCallOutcomeEditor';
import { useVoice } from '../../hooks/useVoice';
import { CallsPresenter } from '../presenters/CallsPresenter';
import { pendingCallbackScheduleContext } from '../../hooks/callbackPromptContext';

export function CallsContainer() {
  const calls = useCalls();
  const voice = useVoice();
  const callbacks = useCallbackWorkspace(voice);
  const outcomeEditor = useCallOutcomeEditor(calls.refetch);
  const search = useSearch();

  useEffect(() => {
    const params = new URLSearchParams(search);
    const requestedView = params.get('view');
    const obligationId = params.get('obligation');
    const callId = params.get('call');
    const requestedTab = params.get('tab');
    const requestedContactType = params.get('contact_type');
    if (callId) {
      calls.selectCall(callId);
    }
    if (requestedView === 'needs_callback' || requestedTab || obligationId) {
      calls.setView('needs_callback');
    }
    if (requestedContactType && ['agent', 'buyer', 'lead', 'unknown'].includes(requestedContactType)) {
      callbacks.setContactType(requestedContactType);
    }
    if (requestedTab && ['needs_callback', 'scheduled', 'overdue', 'resolved', 'dismissed', 'restricted', 'legacy_review'].includes(requestedTab)) {
      callbacks.setTab(requestedTab as any);
    }
    if (obligationId) {
      if (params.get('schedule') === '1') {
        const pending = pendingCallbackScheduleContext.value;
        const matches = Boolean(pending && pending.obligationId === obligationId);
        callbacks.openScheduleForObligation(obligationId, {
          successfulContact: matches
            ? Boolean(pending?.successfulContact)
            : params.get('successful_contact') === '1',
          note: matches ? pending?.note || '' : undefined,
          callSid: matches ? pending?.callSid || null : null,
        });
        if (matches) pendingCallbackScheduleContext.value = null;
      } else {
        callbacks.selectObligation(obligationId);
      }
    }
    // Only react to URL search changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return <CallsPresenter calls={calls} callbacks={callbacks} outcomeEditor={outcomeEditor} />;
}
