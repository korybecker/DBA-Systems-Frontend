/**
 * frontend/src/components/containers/WorkRoute.tsx
 *
 * Route guard for /work. Resolves the canonical workspace context first:
 * enabled contexts render the universal My Work surface; authoritative
 * disabled contexts preserve the legacy domain-gated My Work; isolated
 * training never reuses production workspace state; capability-only and
 * task-only operators with legitimate My Work modules are not blocked by the
 * legacy directory-domain guard.
 */

import { Redirect } from 'wouter-preact';
import { LoadingBlock } from '../ui';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { canAccessAgents, canAccessBuyers, canAccessProspects } from '../../lib/auth';
import { resolveMyWorkModules } from '../../lib/myWork';
import { WorkspaceContextErrorState } from '../presenters/WorkspaceContextErrorState';
import { UniversalWorkContainer } from './UniversalWorkContainer';
import { WorkContainer } from './WorkContainer';

export function WorkRoute() {
  const workspaceState = useWorkspaceContext();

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
        <LoadingBlock height="h-40" message="Loading My Work..." />
      </div>
    );
  }

  if (workspaceState.hasData && workspaceState.data.enabled) {
    if (resolveMyWorkModules(workspaceState.data).length === 0) {
      return <Redirect to="/dashboard" />;
    }
    return <UniversalWorkContainer context={workspaceState.data} />;
  }

  if (workspaceState.isolated) {
    return <Redirect to="/dashboard" />;
  }

  const hasDomainAccess =
    canAccessProspects.value || canAccessAgents.value || canAccessBuyers.value;
  return hasDomainAccess ? <WorkContainer /> : <Redirect to="/dashboard" />;
}
