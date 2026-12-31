/**
 * frontend/src/components/containers/DealsRoute.tsx
 *
 * Phase 5E.5/5E.6 authorized /deals route guard. Legacy prospect/buyer access
 * is preserved when Phase 5E is disabled or unavailable; when enabled,
 * server-resolved deal workspace capabilities (acquisition release,
 * disposition/financial/handoff/marketing/assignment, TC, correction,
 * personal deal handoffs) admit legitimate capability-only participants
 * without widening contact-directory routes.
 */

import { Redirect } from 'wouter-preact';
import { LoadingBlock } from '../ui';
import { Deals } from '../../pages/Deals';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { canAccessBuyers, canAccessProspects } from '../../lib/auth';
import {
  hasDealRouteAccess,
  hasLegacyDealDirectoryAccess,
} from '../../lib/dealAccess';
import { WorkspaceContextErrorState } from '../presenters/WorkspaceContextErrorState';

export function DealsRoute() {
  const workspaceState = useWorkspaceContext();
  const legacyAllowed = hasLegacyDealDirectoryAccess(
    canAccessProspects.value,
    canAccessBuyers.value,
  );

  if (workspaceState.status === 'error' && !workspaceState.hasData) {
    return (
      <div class="py-6">
        <WorkspaceContextErrorState
          error={workspaceState.error}
          onRetry={() => { void workspaceState.retry(); }}
          retrying={workspaceState.loading}
        />
      </div>
    );
  }

  if (!workspaceState.loaded) {
    return (
      <div class="py-8">
        <LoadingBlock message="Checking deal workspace access..." />
      </div>
    );
  }

  if (!workspaceState.hasData || !workspaceState.data.enabled) {
    return legacyAllowed ? <Deals /> : <Redirect to="/dashboard" />;
  }

  const allowed = legacyAllowed || hasDealRouteAccess(workspaceState.data);
  return allowed ? <Deals /> : <Redirect to="/dashboard" />;
}
