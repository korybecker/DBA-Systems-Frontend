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
import { useOrgOperators } from '../hooks/useOrgOperators';
import { MessagesPresenter } from '../components/presenters/MessagesPresenter';
import { authState, isAdmin, isDemo } from '../lib/auth';

export function Messages() {
  const sms = useSmsThreads();
  const { operators } = useOrgOperators();
  const role = authState.value.profile?.role;
  const canManageInbox = isAdmin.value || role === 'manager';
  return (
    <MessagesPresenter
      {...sms}
      operators={operators}
      canFilterByRepresentative={canManageInbox}
      isDemo={isDemo.value}
      onReconsent={sms.sendReconsent}
    />
  );
}
