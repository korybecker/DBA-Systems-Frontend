/**
 * frontend/src/components/containers/TransactionCoordinationWorkspaceContainer.tsx
 *
 * Phase 5E.7 Transaction Coordination workspace container. Composes
 * server-authorized transaction coordination modules and personal handoff
 * work queues without duplicating canonical tables; separates personal
 * operational scope from manager/company oversight. No module-specific data is
 * fetched here.
 */

import { useMemo } from 'preact/hooks';
import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../../api/client';
import {
  buildTransactionCoordinationModuleLinks,
  transactionCoordinationOversightWorkspace,
  transactionCoordinationQuickLinks,
} from '../../lib/transactionCoordination';
import { TransactionCoordinationWorkspacePresenter } from '../presenters/TransactionCoordinationWorkspacePresenter';

export interface TransactionCoordinationWorkspaceContainerProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  context: WorkspaceContextResponse;
  personalModules?: WorkspaceModuleDescriptor[];
}

export function TransactionCoordinationWorkspaceContainer({
  workspace,
  workspaces,
  primaryWorkspaceKey,
  context,
  personalModules,
}: TransactionCoordinationWorkspaceContainerProps) {
  const personal = personalModules || context.personal_modules || [];
  const moduleLinks = useMemo(
    () => buildTransactionCoordinationModuleLinks(workspace, personal),
    [workspace, personal],
  );
  const quickLinks = useMemo(
    () => transactionCoordinationQuickLinks(moduleLinks),
    [moduleLinks],
  );
  const oversightWorkspace = useMemo(
    () => transactionCoordinationOversightWorkspace(workspaces),
    [workspaces],
  );

  return (
    <TransactionCoordinationWorkspacePresenter
      workspace={workspace}
      workspaces={workspaces}
      primaryWorkspaceKey={primaryWorkspaceKey}
      moduleLinks={moduleLinks}
      quickLinks={quickLinks}
      oversightWorkspace={oversightWorkspace}
    />
  );
}
