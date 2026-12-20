/**
 * frontend/src/pages/Messages.tsx
 *
 * Thin route entry for the unified SMS surface at /messages: composes the
 * useSmsThreads hook with the MessagesPresenter. All state lives in the
 * hook; this page exists so the route renders nothing until profile
 * hydration completes (App.tsx gates on canAccessProspects || canAccessAgents
 * || canAccessBuyers).
 */

import { useSmsThreads } from '../hooks/useSmsThreads';
import { MessagesPresenter } from '../components/presenters/MessagesPresenter';

export function Messages() {
  const sms = useSmsThreads();
  return (
    <MessagesPresenter
      {...sms}
      onReconsent={sms.sendReconsent}
    />
  );
}
