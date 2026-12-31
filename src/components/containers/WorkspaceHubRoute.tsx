/**
 * frontend/src/components/containers/WorkspaceHubRoute.tsx
 *
 * Route guard and container for /workspaces/:slug. Resolves the workspace from
 * the canonical context snapshot instead of trusting the URL or responsibility
 * presets. During initial context loading a small section loader renders;
 * disabled or unknown workspaces redirect back to Home without requesting
 * workspace data.
 */

import { Redirect } from 'wouter-preact';
import { LoadingBlock } from '../ui';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { findWorkspaceBySlug } from '../../lib/workspaceContext';
import { WorkspaceHubPresenter } from '../presenters/WorkspaceHubPresenter';

export function WorkspaceHubRoute({ slug }: { slug: string }) {
  const workspaceState = useWorkspaceContext();

  if (!workspaceState.loaded) {
    return (
      <div class="py-8">
        <LoadingBlock message="Loading workspace..." />
      </div>
    );
  }

  if (!workspaceState.data.enabled) {
    return <Redirect to="/dashboard" />;
  }

  const workspace = findWorkspaceBySlug(workspaceState.data.workspaces, slug);
  if (!workspace) {
    return <Redirect to="/dashboard" />;
  }

  return (
    <WorkspaceHubPresenter
      workspace={workspace}
      workspaces={workspaceState.data.workspaces}
      primaryWorkspaceKey={workspaceState.data.primary_workspace_key}
    />
  );
}
