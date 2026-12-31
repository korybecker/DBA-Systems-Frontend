/**
 * frontend/src/components/presenters/WorkspaceHubPresenter.test.tsx
 *
 * Workspace shell hub contract: workspace switcher links use canonical
 * context hrefs, module cards link directly to canonical record surfaces, and
 * the primary/scope indicators reflect the server contract without requesting
 * module data.
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/preact';
import type { WorkspaceDescriptor } from '../../api/client';
import { WorkspaceHubPresenter } from './WorkspaceHubPresenter';

const ACQ: WorkspaceDescriptor = {
  key: 'acquisitions',
  label: 'Acquisitions',
  description: 'Seller acquisition workflow',
  href: '/workspaces/acquisitions',
  scope: 'personal',
  modules: [
    {
      key: 'acquisitions.direct_to_seller',
      label: 'Direct-to-Seller',
      description: 'Call and work seller leads.',
      href: '/leads',
      workspace: 'acquisitions',
    },
    {
      key: 'acquisitions.direct_to_agent',
      label: 'Direct-to-Agent',
      description: 'Call agent relationships.',
      href: '/agents',
      workspace: 'acquisitions',
    },
  ],
};

const TC: WorkspaceDescriptor = {
  key: 'transaction_coordination',
  label: 'Transaction Coordination',
  description: 'Coordinate active deals.',
  href: '/workspaces/transaction-coordination',
  scope: 'personal',
  modules: [
    {
      key: 'transaction_coordination.tasks',
      label: 'Transaction Tasks',
      description: 'Assigned deal tasks.',
      href: '/work?view=transaction_tasks',
      workspace: 'transaction_coordination',
    },
  ],
};

describe('WorkspaceHubPresenter', () => {
  it('renders a workspace hub with switcher and canonical module links', () => {
    render(
      <WorkspaceHubPresenter
        workspace={TC}
        workspaces={[ACQ, TC]}
        primaryWorkspaceKey="acquisitions"
      />,
    );
    expect(screen.getByTestId('workspace-hub-transaction_coordination')).toBeInTheDocument();
    expect(screen.getByTestId('workspace-switcher')).toBeInTheDocument();
    expect(screen.getByTestId('workspace-switch-acquisitions').getAttribute('href')).toBe('/workspaces/acquisitions');
    expect(screen.getByTestId('workspace-switch-transaction_coordination').getAttribute('href')).toBe('/workspaces/transaction-coordination');
    expect(screen.getByTestId('workspace-module-open-transaction_coordination.tasks').getAttribute('href')).toBe('/work?view=transaction_tasks');
    expect(screen.getByTestId('workspace-home-link').getAttribute('href')).toBe('/dashboard');
    expect(screen.getByText('Personal workspace')).toBeInTheDocument();
  });

  it('shows primary emphasis and no switcher for a single workspace', () => {
    render(
      <WorkspaceHubPresenter
        workspace={ACQ}
        workspaces={[ACQ]}
        primaryWorkspaceKey="acquisitions"
      />,
    );
    expect(screen.getByText('Primary')).toBeInTheDocument();
    expect(screen.queryByTestId('workspace-switcher')).toBeNull();
    expect(screen.getByTestId('workspace-module-open-acquisitions.direct_to_seller').getAttribute('href')).toBe('/leads');
    expect(screen.getByTestId('workspace-module-open-acquisitions.direct_to_agent').getAttribute('href')).toBe('/agents');
  });

  it('renders team scope label and empty module state', () => {
    const team: WorkspaceDescriptor = {
      key: 'team_oversight',
      label: 'Team Oversight',
      description: 'Team view',
      href: '/workspaces/team',
      scope: 'team',
      modules: [],
    };
    render(<WorkspaceHubPresenter workspace={team} workspaces={[ACQ, team]} primaryWorkspaceKey="acquisitions" />);
    expect(screen.getByText('Team workspace')).toBeInTheDocument();
    expect(screen.getByText('No modules are available in this workspace.')).toBeInTheDocument();
  });
});
