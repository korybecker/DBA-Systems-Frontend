/**
 * frontend/src/components/presenters/TransactionCoordinationWorkspacePresenter.tsx
 *
 * Phase 5E.7 Transaction Coordination workspace hub. Renders canonical
 * authorized links for coordination handoffs, transaction tasks, coordination
 * deals, closing readiness and personal departmental handoffs. Personal
 * operational scope is separated from manager/company oversight; unauthorized
 * modules never reach props and are never rendered, so hidden modules mount no
 * requests.
 */

import { Link } from 'wouter-preact';
import type { WorkspaceDescriptor } from '../../api/client';
import type { TransactionCoordinationModuleLink } from '../../lib/transactionCoordination';
import { Badge, Card, CardBody, CardTitle, EmptyState, PageHeader } from '../ui';

const SCOPE_LABELS: Record<string, string> = {
  personal: 'Personal workspace',
  team: 'Team workspace',
  company: 'Company workspace',
};

export interface TransactionCoordinationWorkspacePresenterProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  moduleLinks: TransactionCoordinationModuleLink[];
  quickLinks: Array<{ key: string; label: string; href: string }>;
  oversightWorkspace: WorkspaceDescriptor | null;
}

export function TransactionCoordinationWorkspacePresenter({
  workspace,
  workspaces,
  primaryWorkspaceKey,
  moduleLinks,
  quickLinks,
  oversightWorkspace,
}: TransactionCoordinationWorkspacePresenterProps) {
  const personalLinks = moduleLinks.filter(({ module }) => !module.key.startsWith('personal.'));
  const personalQueues = moduleLinks.filter(({ module }) => module.key.startsWith('personal.'));

  return (
    <div class="space-y-6" data-testid="workspace-hub-transaction_coordination">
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

      {moduleLinks.length === 0 ? (
        <EmptyState>No transaction coordination modules are available for your access.</EmptyState>
      ) : (
        <>
          <section class="space-y-4" data-testid="transaction-personal-scope">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-xl font-bold">Personal operational scope</h2>
                <p class="text-sm text-base-content/60">
                  Transaction coordination work assigned to you or shared through authorized
                  departmental queues. Coordination and closing actions remain independently
                  capability-gated.
                </p>
              </div>
              {quickLinks.length > 0 && (
                <div class="flex flex-wrap gap-2">
                  {quickLinks.map((link) => (
                    <Link
                      key={link.key}
                      href={link.href}
                      class="btn btn-sm btn-primary"
                      data-testid={`transaction-quick-${link.key}`}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {personalQueues.length > 0 && (
              <div class="grid gap-4 md:grid-cols-2">
                {personalQueues.map(({ module, href }) => (
                  <Card key={module.key} testId={`transaction-personal-module-${module.key}`}>
                    <CardBody class="gap-2">
                      <CardTitle className="text-base">{module.label}</CardTitle>
                      <p class="text-sm text-base-content/65">{module.description}</p>
                      <div class="pt-1">
                        <Link
                          href={href}
                          class="btn btn-outline btn-sm"
                          data-testid={`transaction-personal-open-${module.key}`}
                        >
                          Open
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}

            {personalLinks.length > 0 && (
              <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {personalLinks.map(({ module, href }) => (
                  <Card key={module.key} testId={`transaction-module-${module.key}`}>
                    <CardBody class="gap-2">
                      <CardTitle className="text-base">{module.label}</CardTitle>
                      <p class="text-sm text-base-content/65">{module.description}</p>
                      <div class="pt-1">
                        <Link
                          href={href}
                          class="btn btn-outline btn-sm"
                          data-testid={`transaction-module-open-${module.key}`}
                        >
                          Open
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {oversightWorkspace && oversightWorkspace.modules.length > 0 && (
            <section
              class="space-y-3 border-t border-base-300 pt-6"
              data-testid="transaction-oversight"
            >
              <div>
                <h2 class="text-xl font-bold">
                  {oversightWorkspace.scope === 'company' ? 'Company oversight' : 'Managerial oversight'}
                </h2>
                <p class="text-sm text-base-content/60">
                  {oversightWorkspace.description} Oversight links are included only when your live
                  role and explicit capabilities authorize them, and remain distinct from your
                  personal operational responsibilities.
                </p>
              </div>
              <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {oversightWorkspace.modules.map((module) => (
                  <Card
                    key={module.key}
                    testId={`transaction-oversight-module-${module.key}`}
                  >
                    <CardBody class="gap-2">
                      <CardTitle className="text-base">{module.label}</CardTitle>
                      <p class="text-sm text-base-content/65">{module.description}</p>
                      <div class="pt-1">
                        <Link
                          href={module.href}
                          class="btn btn-ghost btn-sm"
                          data-testid={`transaction-oversight-open-${module.key}`}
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
        </>
      )}
    </div>
  );
}
