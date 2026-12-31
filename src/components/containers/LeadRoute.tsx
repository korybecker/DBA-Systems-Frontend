/**
 * frontend/src/components/containers/LeadRoute.tsx
 *
 * Phase 5E.6 /leads/:id route guard. Authorized prospect users keep the
 * ordinary Lead Detail page. Deal-only participants (authoritative Phase 5E
 * deal workspace context, Phase 4 enabled) are routed into the authorized deal
 * context without first requesting /api/leads/:id or buyer directory data.
 * When Phase 5E is disabled, legacy redirect behavior is preserved.
 */

import { Redirect } from 'wouter-preact';
import { LoadingBlock } from '../ui';
import { LeadDetail } from '../../pages/LeadDetail';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { phase4Config } from '../../hooks/usePhase4Config';
import { canAccessProspects } from '../../lib/auth';
import { hasDealContextAccess } from '../../lib/dealAccess';
import { WorkspaceContextErrorState } from '../presenters/WorkspaceContextErrorState';
import { AuthorizedDealContextContainer } from './AuthorizedDealContextContainer';

function AuthorizedDealLeadGate({ leadId }: { leadId: string }) {
  const workspaceState = useWorkspaceContext();
  const phase4 = phase4Config.value;

  if (!phase4.loaded) {
    return (
      <div class="p-8 flex justify-center">
        <span class="loading loading-spinner loading-lg text-primary"></span>
      </div>
    );
  }
  if (!phase4.enabled) {
    return <Redirect to="/dashboard" />;
  }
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
        <LoadingBlock message="Checking deal access..." />
      </div>
    );
  }
  if (
    !workspaceState.hasData
    || !workspaceState.data.enabled
    || !hasDealContextAccess(workspaceState.data)
  ) {
    return <Redirect to="/dashboard" />;
  }
  return <AuthorizedDealContextContainer leadId={leadId} />;
}

export function LeadRoute({ params }: { params: { id: string } }) {
  if (canAccessProspects.value) {
    return <LeadDetail params={params} />;
  }
  return <AuthorizedDealLeadGate leadId={params.id} />;
}
