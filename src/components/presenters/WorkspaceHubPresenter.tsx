/**
 * frontend/src/components/presenters/WorkspaceHubPresenter.tsx
 *
 * Phase 5E workspace shell hub (/workspaces/:slug): renders the canonical
 * workspace switcher and the module links returned by the workspace context.
 * This is a workflow hub only; full module surfaces arrive in later
 * checkpoints and link to their canonical record pages.
 */

import { Link } from 'wouter-preact';
import type { WorkspaceDescriptor } from '../../api/client';
import { Badge, Card, CardBody, CardTitle, EmptyState, PageHeader } from '../ui';

const SCOPE_LABELS: Record<string, string> = {
  personal: 'Personal workspace',
  team: 'Team workspace',
  company: 'Company workspace',
};

export interface WorkspaceHubPresenterProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
}

export function WorkspaceHubPresenter({
  workspace,
  workspaces,
  primaryWorkspaceKey,
}: WorkspaceHubPresenterProps) {
  return (
    <div class="space-y-6" data-testid={`workspace-hub-${workspace.key}`}>
      <PageHeader
        title={
          <span class="inline-flex items-center gap-2">
            {workspace.label}
            {workspace.key === primaryWorkspaceKey && (
              <Badge variant="primary" size="sm">Primary</Badge>
            )}
          </span>
        }
        subtitle={workspace.description}
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant="outline" size="sm">
              {SCOPE_LABELS[workspace.scope] || workspace.scope}
            </Badge>
            <Link href="/dashboard" class="btn btn-ghost btn-sm" data-testid="workspace-home-link">
              Home
            </Link>
          </div>
        }
      />

      {workspaces.length > 1 && (
        <nav
          class="flex flex-wrap gap-2"
          aria-label="Workspace switcher"
          data-testid="workspace-switcher"
        >
          {workspaces.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              class={`btn btn-sm ${item.key === workspace.key ? 'btn-primary' : 'btn-ghost'}`}
              data-testid={`workspace-switch-${item.key}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}

      {workspace.modules.length === 0 ? (
        <EmptyState>No modules are available in this workspace.</EmptyState>
      ) : (
        <section class="space-y-3">
          <h2 class="text-xl font-bold">Modules</h2>
          <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {workspace.modules.map((module) => (
              <Card key={module.key} testId={`workspace-module-${module.key}`}>
                <CardBody class="gap-2">
                  <CardTitle className="text-base">{module.label}</CardTitle>
                  <p class="text-sm text-base-content/65">{module.description}</p>
                  <div class="pt-1">
                    <Link
                      href={module.href}
                      class="btn btn-outline btn-sm"
                      data-testid={`workspace-module-open-${module.key}`}
                    >
                      Open
                    </Link>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
