/**
 * frontend/src/components/presenters/TeamOversightWorkspacePresenter.tsx
 *
 * Phase 5E.8 Team Oversight hub. Managers see team-scoped oversight and
 * administrators see company-scoped oversight, sourced only from the
 * canonical workspace context. Workload, calendar, attention and corrections
 * reuse existing pages through scope-aware deep links; deal and acquisition
 * handoff oversight reuse the existing inbox components in management scope.
 * Personal operational surfaces stay separate and unauthorized modules are
 * never rendered or mounted.
 */

import { Link } from 'wouter-preact';
import type { WorkspaceDescriptor } from '../../api/client';
import type { TeamOversightModuleLink } from '../../lib/teamOversight';
import { Badge, Card, CardBody, CardTitle, EmptyState, PageHeader } from '../ui';
import { DealHandoffInbox } from './DealHandoffInbox';
import { HandoffInbox } from '../containers/HandoffInbox';

const SCOPE_LABELS: Record<string, string> = {
  personal: 'Personal workspace',
  team: 'Team workspace',
  company: 'Company workspace',
};

export interface TeamOversightWorkspacePresenterProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  moduleLinks: TeamOversightModuleLink[];
  showDealHandoffs: boolean;
  showAcquisitionHandoffs: boolean;
  refreshSignal?: number;
}

export function TeamOversightWorkspacePresenter({
  workspace,
  workspaces,
  primaryWorkspaceKey,
  moduleLinks,
  showDealHandoffs,
  showAcquisitionHandoffs,
  refreshSignal,
}: TeamOversightWorkspacePresenterProps) {
  const companyScope = workspace.scope === 'company';
  const oversightLabel = companyScope ? 'Company oversight' : 'Team oversight';

  return (
    <div class="space-y-6" data-testid="workspace-hub-team_oversight">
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
            <Badge variant="outline" size="sm" data-testid="team-oversight-scope">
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

      <section class="space-y-3" data-testid="team-oversight-modules">
        <div>
          <h2 class="text-xl font-bold">{oversightLabel}</h2>
          <p class="text-sm text-base-content/60">
            {companyScope
              ? 'Company-scoped workload, calendar, attention, handoffs and authorized deal corrections.'
              : 'Team-scoped workload, calendar, attention, handoffs and authorized deal corrections for your direct reporting line.'}
          </p>
        </div>
        {moduleLinks.length === 0 ? (
          <EmptyState>
            No team oversight modules are available for your access.
          </EmptyState>
        ) : (
          <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {moduleLinks.map(({ module, href }) => (
              <Card key={module.key} testId={`team-oversight-module-${module.key}`}>
                <CardBody class="gap-2">
                  <CardTitle className="text-base">{module.label}</CardTitle>
                  <p class="text-sm text-base-content/65">{module.description}</p>
                  <div class="pt-1">
                    <Link
                      href={href}
                      class="btn btn-outline btn-sm"
                      data-testid={`team-oversight-module-open-${module.key}`}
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

      {showDealHandoffs ? (
        <section
          id="deal-handoff-oversight"
          class="space-y-3 border-t border-base-300 pt-6"
          data-testid="team-oversight-deal-handoffs"
        >
          <div>
            <h2 class="text-xl font-bold">Deal handoff oversight</h2>
            <p class="text-sm text-base-content/60">
              {companyScope
                ? 'All departmental deal handoffs across the company, with authorized management actions.'
                : 'Departmental deal handoffs across your team, with authorized management actions.'}
            </p>
          </div>
          <DealHandoffInbox
            initialBox="all"
            lockBox
            title="Deal handoff oversight"
            refreshSignal={refreshSignal}
          />
        </section>
      ) : null}

      {showAcquisitionHandoffs ? (
        <section
          id="acquisition-handoff-oversight"
          class="space-y-3 border-t border-base-300 pt-6"
          data-testid="team-oversight-acquisition-handoffs"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-xl font-bold">Acquisition handoff oversight</h2>
              <p class="text-sm text-base-content/60">
                {companyScope
                  ? 'Managed opportunity handoffs across the company.'
                  : 'Managed opportunity handoffs across your team.'}
              </p>
            </div>
            <Link
              href="/work?view=acquisition_handoffs&box=managed"
              class="btn btn-ghost btn-sm"
              data-testid="team-oversight-acquisition-handoffs-link"
            >
              Open in My Work
            </Link>
          </div>
          <HandoffInbox
            initialBox="managed"
            lockBox
            title="Acquisition handoff oversight"
            refreshSignal={refreshSignal}
          />
        </section>
      ) : null}
    </div>
  );
}
