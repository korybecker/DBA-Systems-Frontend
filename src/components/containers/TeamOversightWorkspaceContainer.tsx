/**
 * frontend/src/components/containers/TeamOversightWorkspaceContainer.tsx
 *
 * Phase 5E.8 Team Oversight workspace container. Composes server-authorized
 * oversight modules and reuses existing oversight inbox components without
 * duplicating management tables or mixing personal operational responsibilities
 * into oversight. Hidden or unauthorized modules never mount or fetch.
 */

import { useMemo } from 'preact/hooks';
import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
} from '../../api/client';
import { useWorkspaceRevalidationSignal } from '../../hooks/useWorkspaceRevalidation';
import {
  buildTeamOversightModuleLinks,
  teamOversightHasModule,
} from '../../lib/teamOversight';
import { TeamOversightWorkspacePresenter } from '../presenters/TeamOversightWorkspacePresenter';

export interface TeamOversightWorkspaceContainerProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  context: WorkspaceContextResponse;
}

export function TeamOversightWorkspaceContainer({
  workspace,
  workspaces,
  primaryWorkspaceKey,
}: TeamOversightWorkspaceContainerProps) {
  const moduleLinks = useMemo(
    () => buildTeamOversightModuleLinks(workspace),
    [workspace],
  );
  const { refreshSignal } = useWorkspaceRevalidationSignal();
  const showDealHandoffs = teamOversightHasModule(workspace, 'team_oversight.deal_handoffs');
  const showAcquisitionHandoffs = teamOversightHasModule(
    workspace,
    'team_oversight.acquisition_handoffs',
  );

  return (
    <TeamOversightWorkspacePresenter
      workspace={workspace}
      workspaces={workspaces}
      primaryWorkspaceKey={primaryWorkspaceKey}
      moduleLinks={moduleLinks}
      showDealHandoffs={showDealHandoffs}
      showAcquisitionHandoffs={showAcquisitionHandoffs}
      refreshSignal={refreshSignal}
    />
  );
}
