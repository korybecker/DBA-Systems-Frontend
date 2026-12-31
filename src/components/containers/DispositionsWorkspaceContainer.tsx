/**
 * frontend/src/components/containers/DispositionsWorkspaceContainer.tsx
 *
 * Phase 5E.6 Dispositions workspace container. Composes server-authorized
 * disposition modules and personal work queues without duplicating canonical
 * tables; separates personal operational links from manager/company oversight.
 * No module-specific data is fetched here.
 */

import { useMemo } from 'preact/hooks';
import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../../api/client';
import {
  buildDispositionModuleLinks,
  dispositionOversightWorkspace,
  dispositionQuickLinks,
} from '../../lib/dispositions';
import { DispositionsWorkspacePresenter } from '../presenters/DispositionsWorkspacePresenter';

export interface DispositionsWorkspaceContainerProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  context: WorkspaceContextResponse;
  personalModules?: WorkspaceModuleDescriptor[];
}

export function DispositionsWorkspaceContainer({
  workspace,
  workspaces,
  primaryWorkspaceKey,
  context,
  personalModules,
}: DispositionsWorkspaceContainerProps) {
  const personal = personalModules || context.personal_modules || [];
  const moduleLinks = useMemo(
    () => buildDispositionModuleLinks(workspace, personal),
    [workspace, personal],
  );
  const quickLinks = useMemo(() => dispositionQuickLinks(moduleLinks), [moduleLinks]);
  const oversightWorkspace = useMemo(
    () => dispositionOversightWorkspace(workspaces),
    [workspaces],
  );

  return (
    <DispositionsWorkspacePresenter
      workspace={workspace}
      workspaces={workspaces}
      primaryWorkspaceKey={primaryWorkspaceKey}
      moduleLinks={moduleLinks}
      quickLinks={quickLinks}
      oversightWorkspace={oversightWorkspace}
    />
  );
}
