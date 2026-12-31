/**
 * frontend/src/components/presenters/TransactionCoordinationWorkspacePresenter.test.tsx
 *
 * Phase 5E.7 Transaction Coordination workspace: canonical authorized module
 * exposure, independent coordination/closing capabilities, task-only limited
 * visibility, separation of personal operational scope from manager/company
 * oversight, and no rendering/requests for unauthorized modules.
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/preact';
import type { WorkspaceDescriptor, WorkspaceModuleDescriptor } from '../../api/client';
import {
  buildTransactionCoordinationModuleLinks,
  transactionCoordinationModuleHref,
  transactionCoordinationOversightWorkspace,
  transactionCoordinationQuickLinks,
} from '../../lib/transactionCoordination';
import {
  buildDispositionModuleLinks,
  dispositionQuickLinks,
} from '../../lib/dispositions';
import { TransactionCoordinationWorkspacePresenter } from './TransactionCoordinationWorkspacePresenter';

function mod(
  key: string,
  label: string,
  href = '/unused',
): WorkspaceModuleDescriptor {
  return {
    key,
    label,
    description: `${label} description`,
    href,
    workspace: key.split('.')[0],
  };
}

const TC_WORKSPACE: WorkspaceDescriptor = {
  key: 'transaction_coordination',
  label: 'Transaction Coordination',
  description: 'Coordinate active transactions and closing readiness.',
  href: '/workspaces/transaction-coordination',
  scope: 'personal',
  modules: [
    mod('transaction_coordination.handoffs', 'Coordination Handoffs'),
    mod('transaction_coordination.tasks', 'Transaction Tasks'),
    mod('transaction_coordination.deals', 'Coordination Deals'),
    mod('transaction_coordination.closing_readiness', 'Closing Readiness'),
  ],
};

const PERSONAL_MODULES = [
  mod('personal.calendar', 'Calendar'),
  mod('personal.deal_handoffs', 'Deal Handoffs'),
];

const OVERSIGHT_WORKSPACE: WorkspaceDescriptor = {
  key: 'team_oversight',
  label: 'Team Oversight',
  description: 'Oversight of team deals and handoffs.',
  href: '/workspaces/team',
  scope: 'team',
  modules: [
    mod('team_oversight.deal_handoffs', 'Team Deal Handoffs', '/work?view=deal_handoffs&scope=team'),
    mod('team_oversight.workload', 'Team Workload', '/work?view=workload&scope=team'),
  ],
};

describe('Transaction Coordination workspace helpers', () => {
  it('maps canonical module hrefs to the transaction coordination department', () => {
    expect(transactionCoordinationModuleHref(mod('transaction_coordination.handoffs', 'H'))).toBe(
      '/work?view=deal_handoffs&department=transaction_coordination',
    );
    expect(transactionCoordinationModuleHref(mod('personal.deal_handoffs', 'H'))).toBe(
      '/work?view=deal_handoffs&department=transaction_coordination',
    );
    expect(transactionCoordinationModuleHref(mod('transaction_coordination.tasks', 'T'))).toBe(
      '/work?view=transaction_tasks',
    );
    expect(transactionCoordinationModuleHref(mod('transaction_coordination.deals', 'D'))).toBe(
      '/deals?scope=mine&responsibility=transaction_coordination',
    );
    expect(transactionCoordinationModuleHref(mod('transaction_coordination.closing_readiness', 'C'))).toBe(
      '/deals?scope=mine&responsibility=transaction_coordination',
    );
  });

  it('includes only authorized canonical and personal handoff modules', () => {
    const links = buildTransactionCoordinationModuleLinks(TC_WORKSPACE, PERSONAL_MODULES);
    expect(links.map((link) => link.module.key)).toEqual([
      'transaction_coordination.handoffs',
      'transaction_coordination.tasks',
      'transaction_coordination.deals',
      'transaction_coordination.closing_readiness',
      'personal.deal_handoffs',
    ]);
    const closingOnly = buildTransactionCoordinationModuleLinks(
      {
        ...TC_WORKSPACE,
        modules: [
          mod('transaction_coordination.deals', 'Coordination Deals'),
          mod('transaction_coordination.closing_readiness', 'Closing Readiness'),
        ],
      },
      [mod('personal.calendar', 'Calendar')],
    );
    expect(closingOnly.map((link) => link.module.key)).toEqual([
      'transaction_coordination.deals',
      'transaction_coordination.closing_readiness',
    ]);
    expect(transactionCoordinationQuickLinks(closingOnly).map((link) => link.key)).toEqual([
      'deals',
      'closing_readiness',
    ]);
  });

  it('does not convert a general personal handoff module into a TC link without coordination capability', () => {
    // Dispositions management + independent closing capability, no
    // can_coordinate_transactions: server grants closing readiness and the
    // general personal.deal_handoffs module, but not TC handoffs.
    const mixedWorkspace: WorkspaceDescriptor = {
      ...TC_WORKSPACE,
      modules: [
        mod('transaction_coordination.deals', 'Coordination Deals'),
        mod('transaction_coordination.closing_readiness', 'Closing Readiness'),
      ],
    };
    const links = buildTransactionCoordinationModuleLinks(mixedWorkspace, PERSONAL_MODULES);
    expect(links.map((link) => link.module.key)).toEqual([
      'transaction_coordination.deals',
      'transaction_coordination.closing_readiness',
    ]);
    expect(transactionCoordinationQuickLinks(links).map((link) => link.key)).toEqual([
      'deals',
      'closing_readiness',
    ]);

    // Legitimate Dispositions access to the same personal module is preserved.
    const dispositionWorkspace: WorkspaceDescriptor = {
      key: 'dispositions',
      label: 'Dispositions',
      description: 'Disposition workflow.',
      href: '/workspaces/dispositions',
      scope: 'personal',
      modules: [
        mod('dispositions.handoffs', 'Disposition handoffs'),
        mod('dispositions.deals', 'Disposition deals'),
      ],
    };
    const dispositionLinks = buildTransactionCoordinationModuleLinks(
      dispositionWorkspace,
      PERSONAL_MODULES,
    );
    expect(dispositionLinks.map((link) => link.module.key)).toEqual([
      'dispositions.handoffs',
      'dispositions.deals',
    ]);
    expect(dispositionLinks.some((link) => link.module.key === 'personal.deal_handoffs')).toBe(false);
    const canonicalDispositionLinks = buildDispositionModuleLinks(
      dispositionWorkspace,
      PERSONAL_MODULES,
    );
    expect(canonicalDispositionLinks.map((link) => link.module.key)).toContain(
      'personal.deal_handoffs',
    );
    expect(canonicalDispositionLinks.find((link) => link.module.key === 'personal.deal_handoffs')?.href).toBe(
      '/work?view=deal_handoffs&department=dispositions',
    );
    expect(dispositionQuickLinks(canonicalDispositionLinks).map((link) => link.key)).toContain('handoffs');
  });

  it('returns oversight only when a team oversight workspace is authorized', () => {
    expect(transactionCoordinationOversightWorkspace([TC_WORKSPACE])).toBeNull();
    expect(
      transactionCoordinationOversightWorkspace([TC_WORKSPACE, OVERSIGHT_WORKSPACE])?.key,
    ).toBe('team_oversight');
  });
});

describe('TransactionCoordinationWorkspacePresenter', () => {
  it('exposes all canonical modules, personal queue and separated oversight for multi-responsibility manager', () => {
    const links = buildTransactionCoordinationModuleLinks(TC_WORKSPACE, PERSONAL_MODULES);
    render(
      <TransactionCoordinationWorkspacePresenter
        workspace={TC_WORKSPACE}
        workspaces={[TC_WORKSPACE, OVERSIGHT_WORKSPACE]}
        primaryWorkspaceKey="transaction_coordination"
        moduleLinks={links}
        quickLinks={transactionCoordinationQuickLinks(links)}
        oversightWorkspace={OVERSIGHT_WORKSPACE}
      />,
    );
    expect(screen.getByTestId('workspace-hub-transaction_coordination')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-module-transaction_coordination.handoffs')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-module-transaction_coordination.tasks')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-module-transaction_coordination.deals')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-module-transaction_coordination.closing_readiness')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-personal-module-personal.deal_handoffs')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-quick-tasks').getAttribute('href')).toBe(
      '/work?view=transaction_tasks',
    );
    expect(screen.getByTestId('transaction-quick-handoffs').getAttribute('href')).toBe(
      '/work?view=deal_handoffs&department=transaction_coordination',
    );
    expect(screen.getByTestId('transaction-quick-deals').getAttribute('href')).toBe(
      '/deals?scope=mine&responsibility=transaction_coordination',
    );
    expect(screen.getByTestId('transaction-oversight')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-oversight-module-team_oversight.deal_handoffs')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-oversight-module-team_oversight.workload')).toBeInTheDocument();
    expect(screen.queryByTestId('transaction-oversight-module-company_oversight.anything')).toBeNull();
  });

  it('respects independent closing capability without coordination modules', () => {
    const closingWorkspace: WorkspaceDescriptor = {
      ...TC_WORKSPACE,
      modules: [
        mod('transaction_coordination.deals', 'Coordination Deals'),
        mod('transaction_coordination.closing_readiness', 'Closing Readiness'),
      ],
    };
    const links = buildTransactionCoordinationModuleLinks(closingWorkspace, [
      mod('personal.calendar', 'Calendar'),
    ]);
    render(
      <TransactionCoordinationWorkspacePresenter
        workspace={closingWorkspace}
        workspaces={[closingWorkspace]}
        primaryWorkspaceKey="transaction_coordination"
        moduleLinks={links}
        quickLinks={transactionCoordinationQuickLinks(links)}
        oversightWorkspace={null}
      />,
    );
    expect(screen.getByTestId('transaction-module-transaction_coordination.deals')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-module-transaction_coordination.closing_readiness')).toBeInTheDocument();
    expect(screen.queryByTestId('transaction-module-transaction_coordination.handoffs')).toBeNull();
    expect(screen.queryByTestId('transaction-module-transaction_coordination.tasks')).toBeNull();
    expect(screen.queryByTestId('transaction-quick-handoffs')).toBeNull();
    expect(screen.queryByTestId('transaction-quick-tasks')).toBeNull();
    expect(screen.queryByTestId('transaction-oversight')).toBeNull();
  });

  it('keeps task-only participants to authorized task visibility without coordination deals or oversight', () => {
    const taskWorkspace: WorkspaceDescriptor = {
      ...TC_WORKSPACE,
      modules: [mod('transaction_coordination.tasks', 'Transaction Tasks')],
    };
    const links = buildTransactionCoordinationModuleLinks(taskWorkspace, []);
    render(
      <TransactionCoordinationWorkspacePresenter
        workspace={taskWorkspace}
        workspaces={[taskWorkspace]}
        primaryWorkspaceKey={null}
        moduleLinks={links}
        quickLinks={transactionCoordinationQuickLinks(links)}
        oversightWorkspace={null}
      />,
    );
    expect(screen.getByTestId('transaction-module-transaction_coordination.tasks')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-quick-tasks')).toBeInTheDocument();
    expect(screen.queryByTestId('transaction-quick-deals')).toBeNull();
    expect(screen.queryByTestId('transaction-quick-handoffs')).toBeNull();
    expect(screen.queryByTestId('transaction-quick-closing_readiness')).toBeNull();
    expect(screen.queryByTestId('transaction-module-transaction_coordination.deals')).toBeNull();
    expect(screen.queryByTestId('transaction-module-transaction_coordination.handoffs')).toBeNull();
    expect(screen.queryByTestId('transaction-module-transaction_coordination.closing_readiness')).toBeNull();
    expect(screen.queryByTestId('transaction-oversight')).toBeNull();
  });

  it('shows an empty state when no transaction coordination modules are authorized', () => {
    render(
      <TransactionCoordinationWorkspacePresenter
        workspace={{ ...TC_WORKSPACE, modules: [] }}
        workspaces={[{ ...TC_WORKSPACE, modules: [] }]}
        primaryWorkspaceKey={null}
        moduleLinks={[]}
        quickLinks={[]}
        oversightWorkspace={null}
      />,
    );
    expect(
      screen.getByText('No transaction coordination modules are available for your access.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('transaction-personal-scope')).toBeNull();
    expect(screen.queryByTestId('transaction-oversight')).toBeNull();
  });
});
