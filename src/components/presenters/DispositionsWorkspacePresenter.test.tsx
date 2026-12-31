/**
 * frontend/src/components/presenters/DispositionsWorkspacePresenter.test.tsx
 *
 * Phase 5E.6 Dispositions workspace hub: composes only server-authorized
 * canonical links, separates personal operations from oversight, and renders
 * nothing unauthorized (buyer directory, financials, corrections).
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/preact';
import type { WorkspaceDescriptor } from '../../api/client';
import {
  buildDispositionModuleLinks,
  dispositionOversightWorkspace,
  dispositionQuickLinks,
} from '../../lib/dispositions';
import { DispositionsWorkspacePresenter } from './DispositionsWorkspacePresenter';

const TEAM: WorkspaceDescriptor = {
  key: 'team_oversight',
  label: 'Team Oversight',
  description: 'Managerial team attention, workload, and handoff oversight.',
  href: '/workspaces/team',
  scope: 'team',
  modules: [
    {
      key: 'team_oversight.deal_corrections',
      label: 'Deal corrections',
      description: 'Audited corrections.',
      href: '/workspaces/team#deal-corrections',
      workspace: 'team_oversight',
    },
  ],
};

const DISPO: WorkspaceDescriptor = {
  key: 'dispositions',
  label: 'Dispositions',
  description: 'Buyer relationships, disposition deals, and handoffs.',
  href: '/workspaces/dispositions',
  scope: 'personal',
  modules: [
    {
      key: 'dispositions.deals',
      label: 'Disposition deals',
      description: 'Released deals and buyer engagement work.',
      href: '/deals?scope=mine&responsibility=dispositions',
      workspace: 'dispositions',
    },
    {
      key: 'dispositions.marketing',
      label: 'Buyer marketing',
      description: 'Buyer marketing preparation and approval work.',
      href: '/deals?scope=mine&responsibility=dispositions',
      workspace: 'dispositions',
    },
    {
      key: 'dispositions.assignment_agreements',
      label: 'Assignment agreements',
      description: 'Assignment agreement dispatch and execution work.',
      href: '/deals?scope=mine&responsibility=dispositions',
      workspace: 'dispositions',
    },
    {
      key: 'dispositions.deal_financials',
      label: 'Deal financials',
      description: 'Deal pricing, fees, and receipts you are authorized to view.',
      href: '/deals?scope=mine',
      workspace: 'dispositions',
    },
  ],
};

describe('DispositionsWorkspacePresenter', () => {
  it('renders authorized personal links and oversight corrections separately', () => {
    const links = buildDispositionModuleLinks(DISPO, []);
    const oversight = dispositionOversightWorkspace([DISPO, TEAM]);
    render(
      <DispositionsWorkspacePresenter
        workspace={DISPO}
        workspaces={[DISPO, TEAM]}
        primaryWorkspaceKey="dispositions"
        moduleLinks={links}
        quickLinks={dispositionQuickLinks(links)}
        oversightWorkspace={oversight}
      />,
    );
    expect(screen.getByTestId('workspace-hub-dispositions')).toBeInTheDocument();
    expect(screen.getByTestId('disposition-module-open-dispositions.deals').getAttribute('href'))
      .toBe('/deals?scope=mine&responsibility=dispositions');
    expect(screen.getByTestId('disposition-module-open-dispositions.deal_financials').getAttribute('href'))
      .toBe('/deals?scope=mine');
    expect(screen.getByTestId('disposition-oversight-open-team_oversight.deal_corrections')).toBeInTheDocument();
    expect(screen.queryByTestId('disposition-module-open-dispositions.buyer_relationships')).toBeNull();
    expect(screen.queryByTestId('disposition-quick-buyers')).toBeNull();
  });

  it('includes buyer directory and buyer work queue only when authorized', () => {
    const withBuyer: WorkspaceDescriptor = {
      ...DISPO,
      modules: [
        ...DISPO.modules,
        {
          key: 'dispositions.buyer_relationships',
          label: 'Buyer relationships',
          description: 'Buyer directory.',
          href: '/buyers',
          workspace: 'dispositions',
        },
      ],
    };
    const links = buildDispositionModuleLinks(withBuyer, [{
      key: 'personal.buyer_work',
      label: 'Buyer work queue',
      description: 'Assigned buyers.',
      href: '/work?domain=buyer',
      workspace: 'dispositions',
    }]);
    render(
      <DispositionsWorkspacePresenter
        workspace={withBuyer}
        workspaces={[withBuyer]}
        primaryWorkspaceKey="dispositions"
        moduleLinks={links}
        quickLinks={dispositionQuickLinks(links)}
        oversightWorkspace={null}
      />,
    );
    expect(screen.getByTestId('disposition-quick-buyers').getAttribute('href')).toBe('/buyers');
    expect(screen.getByTestId('disposition-quick-buyer_work').getAttribute('href')).toBe('/work?domain=buyer');
    expect(screen.getByTestId('disposition-personal-open-personal.buyer_work')).toBeInTheDocument();
    expect(screen.queryByTestId('disposition-oversight')).toBeNull();
  });

  it('renders explicit empty state when no modules are authorized', () => {
    const empty = { ...DISPO, modules: [] };
    render(
      <DispositionsWorkspacePresenter
        workspace={empty}
        workspaces={[empty]}
        primaryWorkspaceKey="dispositions"
        moduleLinks={[]}
        quickLinks={[]}
        oversightWorkspace={null}
      />,
    );
    expect(screen.getByText('No disposition modules are available for your access.')).toBeInTheDocument();
  });
});
