/**
 * frontend/src/components/containers/WorkspaceHubRoute.tsx
 *
 * Route guard and container for /workspaces/:slug. Resolves the workspace from
 * the canonical context snapshot instead of trusting the URL or responsibility
 * presets. Initial context failure renders a recoverable error with Retry;
 * disabled, isolated-training, or unknown workspaces redirect back to Home
 * without requesting workspace data.
 */

import { Redirect } from 'wouter-preact';
import { LoadingBlock } from '../ui';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { findWorkspaceBySlug } from '../../lib/workspaceContext';
import { AcquisitionsWorkspaceContainer } from './AcquisitionsWorkspaceContainer';
import { DispositionsWorkspaceContainer } from './DispositionsWorkspaceContainer';
import { TransactionCoordinationWorkspaceContainer } from './TransactionCoordinationWorkspaceContainer';
import { TeamOversightWorkspaceContainer } from './TeamOversightWorkspaceContainer';
import { WorkspaceHubPresenter } from '../presenters/WorkspaceHubPresenter';
import { WorkspaceContextErrorState } from '../presenters/WorkspaceContextErrorState';

export function WorkspaceHubRoute({ slug }: { slug: string }) {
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
        <LoadingBlock message="Loading workspace..." />
      </div>
    );
  }

  if (!workspaceState.hasData || !workspaceState.data.enabled) {
    return <Redirect to="/dashboard" />;
  }

  const workspace = findWorkspaceBySlug(workspaceState.data.workspaces, slug);
  if (!workspace) {
    return <Redirect to="/dashboard" />;
  }

  if (workspace.key === 'acquisitions') {
    return (
      <AcquisitionsWorkspaceContainer
        workspace={workspace}
        workspaces={workspaceState.data.workspaces}
        primaryWorkspaceKey={workspaceState.data.primary_workspace_key}
        context={workspaceState.data}
      />
    );
  }

  if (workspace.key === 'dispositions') {
    return (
      <DispositionsWorkspaceContainer
        workspace={workspace}
        workspaces={workspaceState.data.workspaces}
        primaryWorkspaceKey={workspaceState.data.primary_workspace_key}
        context={workspaceState.data}
      />
    );
  }

  if (workspace.key === 'transaction_coordination') {
    return (
      <TransactionCoordinationWorkspaceContainer
        workspace={workspace}
        workspaces={workspaceState.data.workspaces}
        primaryWorkspaceKey={workspaceState.data.primary_workspace_key}
        context={workspaceState.data}
      />
    );
  }

  if (workspace.key === 'team_oversight') {
    return (
      <TeamOversightWorkspaceContainer
        workspace={workspace}
        workspaces={workspaceState.data.workspaces}
        primaryWorkspaceKey={workspaceState.data.primary_workspace_key}
        context={workspaceState.data}
      />
    );
  }

  return (
    <WorkspaceHubPresenter
      workspace={workspace}
      workspaces={workspaceState.data.workspaces}
      primaryWorkspaceKey={workspaceState.data.primary_workspace_key}
    />
  );
}
