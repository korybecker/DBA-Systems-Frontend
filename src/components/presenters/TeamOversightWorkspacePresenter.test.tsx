/**
 * frontend/src/components/presenters/TeamOversightWorkspacePresenter.test.tsx
 *
 * Phase 5E.8 Team Oversight workspace: canonical authorized oversight modules,
 * manager team scope vs administrator company scope, reuse of existing
 * oversight inboxes in management-only mode, personal/oversight separation,
 * no mounting of hidden modules, and live module/scope updates.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';
import type { WorkspaceDescriptor, WorkspaceModuleDescriptor } from '../../api/client';
import {
  buildTeamOversightModuleLinks,
  teamOversightHasModule,
  teamOversightModuleHref,
} from '../../lib/teamOversight';

vi.mock('./DealHandoffInbox', () => ({
  DealHandoffInbox: (props: any) => (
    <div
      data-testid="mock-deal-handoff-inbox"
      data-box={String(props.initialBox || '')}
      data-lock={String(Boolean(props.lockBox))}
      data-title={String(props.title || '')}
      data-refresh={String(props.refreshSignal ?? '')}
    />
  ),
}));

vi.mock('../containers/HandoffInbox', () => ({
  HandoffInbox: (props: any) => (
    <div
      data-testid="mock-acquisition-handoff-inbox"
      data-box={String(props.initialBox || '')}
      data-lock={String(Boolean(props.lockBox))}
      data-title={String(props.title || '')}
      data-refresh={String(props.refreshSignal ?? '')}
    />
  ),
}));

import { TeamOversightWorkspacePresenter } from './TeamOversightWorkspacePresenter';

function mod(key: string, label: string, href = '/unused'): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace: 'team_oversight' };
}

const TEAM_MODULES = [
  mod('team_oversight.workload', 'Team Workload', '/workload'),
  mod('team_oversight.calendar', 'Team Calendar', '/calendar?scope=all'),
  mod('team_oversight.attention', 'Attention Queue', '/performance?view=team'),
  mod('team_oversight.deal_handoffs', 'Deal Handoff Oversight', '/workspaces/team#handoffs'),
  mod('team_oversight.deal_corrections', 'Deal Corrections', '/deals?scope=team'),
];

const COMPANY_MODULES = [
  ...TEAM_MODULES,
  mod('team_oversight.acquisition_handoffs', 'Acquisition Handoff Oversight', '/work?view=acquisition_handoffs&scope=team'),
];

const TEAM_WORKSPACE: WorkspaceDescriptor = {
  key: 'team_oversight',
  label: 'Team Oversight',
  description: 'Oversight of team workload, calendar, attention and handoffs.',
  href: '/workspaces/team',
  scope: 'team',
  modules: TEAM_MODULES,
};

const COMPANY_WORKSPACE: WorkspaceDescriptor = {
  ...TEAM_WORKSPACE,
  scope: 'company',
  modules: COMPANY_MODULES,
};

function renderPresenter(
  workspace: WorkspaceDescriptor,
  workspaces: WorkspaceDescriptor[] = [workspace],
  refreshSignal?: number,
) {
  const moduleLinks = buildTeamOversightModuleLinks(workspace);
  return render(
    <TeamOversightWorkspacePresenter
      workspace={workspace}
      workspaces={workspaces}
      primaryWorkspaceKey={workspace.key}
      moduleLinks={moduleLinks}
      showDealHandoffs={teamOversightHasModule(workspace, 'team_oversight.deal_handoffs')}
      showAcquisitionHandoffs={teamOversightHasModule(workspace, 'team_oversight.acquisition_handoffs')}
      refreshSignal={refreshSignal}
    />,
  );
}

describe('Team Oversight workspace helpers', () => {
  it('maps manager team scope links to team-scoped destinations', () => {
    expect(teamOversightModuleHref(mod('team_oversight.workload', 'W'), 'team')).toBe('/workload');
    expect(teamOversightModuleHref(mod('team_oversight.calendar', 'C'), 'team')).toBe('/calendar?scope=all');
    expect(teamOversightModuleHref(mod('team_oversight.attention', 'A'), 'team')).toBe('/performance?view=team');
    expect(teamOversightModuleHref(mod('team_oversight.deal_handoffs', 'D'), 'team')).toBe('#deal-handoff-oversight');
    expect(teamOversightModuleHref(mod('team_oversight.acquisition_handoffs', 'H'), 'team')).toBe(
      '/work?view=acquisition_handoffs&box=managed',
    );
    expect(teamOversightModuleHref(mod('team_oversight.deal_corrections', 'R'), 'team')).toBe('/deals?scope=team');
  });

  it('maps administrator company scope links to company-scoped destinations', () => {
    expect(teamOversightModuleHref(mod('team_oversight.attention', 'A'), 'company')).toBe('/performance?view=company');
    expect(teamOversightModuleHref(mod('team_oversight.deal_corrections', 'R'), 'company')).toBe('/deals?scope=company');
  });

  it('orders module links canonically and drops unauthorized modules', () => {
    const workspace: WorkspaceDescriptor = {
      ...TEAM_WORKSPACE,
      modules: [
        mod('team_oversight.deal_corrections', 'Deal Corrections'),
        mod('team_oversight.calendar', 'Team Calendar'),
        mod('team_oversight.workload', 'Team Workload'),
      ],
    };
    expect(buildTeamOversightModuleLinks(workspace).map((link) => link.module.key)).toEqual([
      'team_oversight.workload',
      'team_oversight.calendar',
      'team_oversight.deal_corrections',
    ]);
   expect(teamOversightHasModule(workspace, 'team_oversight.deal_handoffs')).toBe(false);
  });
});

describe('TeamOversightWorkspacePresenter', () => {
  it('renders manager team-scoped oversight with team filters and management-only handoffs', () => {
    renderPresenter(TEAM_WORKSPACE, [TEAM_WORKSPACE], 7);
    expect(screen.getByTestId('workspace-hub-team_oversight')).toBeInTheDocument();
    expect(screen.getByTestId('team-oversight-scope').textContent).toBe('Team workspace');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.workload').getAttribute('href'),
    ).toBe('/workload');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.calendar').getAttribute('href'),
    ).toBe('/calendar?scope=all');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.attention').getAttribute('href'),
    ).toBe('/performance?view=team');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.deal_corrections').getAttribute('href'),
    ).toBe('/deals?scope=team');

    const dealInbox = screen.getByTestId('mock-deal-handoff-inbox');
    expect(dealInbox.getAttribute('data-box')).toBe('all');
    expect(dealInbox.getAttribute('data-lock')).toBe('true');
    expect(dealInbox.getAttribute('data-refresh')).toBe('7');
    // Acquisition handoff oversight is not authorized for this workspace.
    expect(screen.queryByTestId('mock-acquisition-handoff-inbox')).toBeNull();
    expect(screen.queryByTestId('team-oversight-module-team_oversight.acquisition_handoffs')).toBeNull();
    // Oversight workspace never renders personal operational handoff surfaces.
    expect(screen.queryByTestId('transaction-personal-module-personal.deal_handoffs')).toBeNull();
  });

  it('renders administrator company-scoped oversight and mounts both authorized oversight inboxes', () => {
    renderPresenter(COMPANY_WORKSPACE, [TEAM_WORKSPACE, COMPANY_WORKSPACE], 9);
    expect(screen.getByTestId('team-oversight-scope').textContent).toBe('Company workspace');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.attention').getAttribute('href'),
    ).toBe('/performance?view=company');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.deal_corrections').getAttribute('href'),
    ).toBe('/deals?scope=company');
    expect(
      screen.getByTestId('team-oversight-module-open-team_oversight.acquisition_handoffs').getAttribute('href'),
    ).toBe('/work?view=acquisition_handoffs&box=managed');
    const acquisitionInbox = screen.getByTestId('mock-acquisition-handoff-inbox');
    expect(acquisitionInbox.getAttribute('data-box')).toBe('managed');
    expect(acquisitionInbox.getAttribute('data-lock')).toBe('true');
    expect(acquisitionInbox.getAttribute('data-refresh')).toBe('9');
    expect(screen.getByTestId('mock-deal-handoff-inbox').getAttribute('data-refresh')).toBe('9');
  });

  it('renders no module cards or inboxes for capability-restricted or training-restricted access', () => {
    const emptyWorkspace = { ...TEAM_WORKSPACE, modules: [] };
    renderPresenter(emptyWorkspace);
    expect(
      screen.getByText('No team oversight modules are available for your access.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('mock-deal-handoff-inbox')).toBeNull();
    expect(screen.queryByTestId('mock-acquisition-handoff-inbox')).toBeNull();
  });

  it('updates live when workspace scope and authorized modules change', () => {
    const { rerender } = render(
      <TeamOversightWorkspacePresenter
        workspace={TEAM_WORKSPACE}
        workspaces={[TEAM_WORKSPACE]}
        primaryWorkspaceKey="team_oversight"
        moduleLinks={buildTeamOversightModuleLinks(TEAM_WORKSPACE)}
        showDealHandoffs
        showAcquisitionHandoffs={false}
        refreshSignal={1}
      />,
    );
    expect(screen.getByTestId('mock-deal-handoff-inbox')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-acquisition-handoff-inbox')).toBeNull();

    // Live role/capability change: removed modules unmount, company scope and
    // newly authorized acquisition handoff oversight update immediately.
    rerender(
      <TeamOversightWorkspacePresenter
        workspace={COMPANY_WORKSPACE}
        workspaces={[COMPANY_WORKSPACE]}
        primaryWorkspaceKey="team_oversight"
        moduleLinks={buildTeamOversightModuleLinks(COMPANY_WORKSPACE)}
        showDealHandoffs={false}
        showAcquisitionHandoffs
        refreshSignal={2}
      />,
    );
    expect(screen.queryByTestId('mock-deal-handoff-inbox')).toBeNull();
    const acquisition = screen.getByTestId('mock-acquisition-handoff-inbox');
    expect(acquisition.getAttribute('data-refresh')).toBe('2');
    expect(screen.getByTestId('team-oversight-scope').textContent).toBe('Company workspace');
  });
});
