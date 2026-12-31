/**
 * frontend/src/components/presenters/AcquisitionsWorkspacePresenter.test.tsx
 *
 * Phase 5E.5 Acquisitions workspace rendering and URL-backed track state.
 */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { AcquisitionsWorkspaceContainer } from '../containers/AcquisitionsWorkspaceContainer';
import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../../api/client';

function module(key: string, label: string, href: string): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace: null };
}

function workspace(
  key: string,
  label: string,
  scope: 'personal' | 'team' | 'company',
  modules: WorkspaceModuleDescriptor[],
): WorkspaceDescriptor {
  return {
    key,
    label,
    description: `${label} description`,
    scope,
    href: `/workspaces/${key}`,
    modules,
  };
}

function context(
  workspaces: WorkspaceDescriptor[],
  personalModules: WorkspaceModuleDescriptor[] = [],
): WorkspaceContextResponse {
  return {
    enabled: true,
    default_route: '/workspaces/acquisitions',
    primary_workspace_key: 'acquisitions',
    workspaces,
    personal_modules: personalModules,
  };
}

describe('AcquisitionsWorkspaceContainer', () => {
  it('renders only the Direct-to-Agent track for an agent-only representative', () => {
    const acq = workspace('acquisitions', 'Acquisitions', 'personal', [
      module('acquisitions.direct_to_agent', 'Direct to Agent', '/agents'),
      module('acquisitions.offers', 'Offers', '/leads'),
    ]);
    const ctx = context([acq], [
      module('personal.agent_work', 'Agent Work Queue', '/work?domain=agent'),
    ]);
    render(
      <AcquisitionsWorkspaceContainer
        workspace={acq}
        workspaces={[acq]}
        primaryWorkspaceKey="acquisitions"
        context={ctx}
      />,
    );

    expect(screen.getByTestId('acquisition-track-agent')).toBeInTheDocument();
    expect(screen.queryByTestId('acquisition-track-seller')).not.toBeInTheDocument();
    expect(screen.queryByTestId('acquisition-module-acquisitions.direct_to_seller'))
      .not.toBeInTheDocument();
    expect(screen.getByTestId('acquisition-directory-agent').getAttribute('href'))
      .toBe('/agents?owner=mine');
    expect(screen.getByTestId('acquisition-module-open-acquisitions.offers').getAttribute('href'))
      .toBe('/agents?owner=mine');
    expect(screen.getByTestId('acquisition-work-queue-agent').getAttribute('href'))
      .toBe('/work?domain=agent');
    expect(screen.queryByTestId('acquisition-work-queue-seller')).not.toBeInTheDocument();
  });

  it('renders only the Direct-to-Seller track for a seller-only representative', () => {
    const acq = workspace('acquisitions', 'Acquisitions', 'personal', [
      module('acquisitions.direct_to_seller', 'Direct to Seller', '/leads'),
      module('acquisitions.handoffs', 'Opportunity Handoffs', '/work?view=acquisition_handoffs'),
    ]);
    const ctx = context([acq], [
      module('personal.seller_work', 'Seller Work Queue', '/work?domain=lead'),
    ]);
    render(
      <AcquisitionsWorkspaceContainer
        workspace={acq}
        workspaces={[acq]}
        primaryWorkspaceKey="acquisitions"
        context={ctx}
      />,
    );

    expect(screen.getByTestId('acquisition-track-seller')).toBeInTheDocument();
    expect(screen.queryByTestId('acquisition-track-agent')).not.toBeInTheDocument();
    expect(screen.queryByTestId('acquisition-module-acquisitions.direct_to_agent'))
      .not.toBeInTheDocument();
    expect(screen.getByTestId('acquisition-directory-seller').getAttribute('href'))
      .toBe('/leads?view=list&opportunity_owner=mine');
    expect(screen.getByTestId('acquisition-module-open-acquisitions.handoffs').getAttribute('href'))
      .toBe('/work?view=acquisition_handoffs');
    expect(screen.getByTestId('acquisition-work-queue-seller').getAttribute('href'))
      .toBe('/work?domain=lead');
  });

  it('switches tracks through the URL and restores them on popstate', async () => {
    window.history.replaceState(null, '', '/workspaces/acquisitions?track=seller');
    const acq = workspace('acquisitions', 'Acquisitions', 'personal', [
      module('acquisitions.direct_to_agent', 'Direct to Agent', '/agents'),
      module('acquisitions.direct_to_seller', 'Direct to Seller', '/leads'),
      module('acquisitions.release', 'Release to Dispositions', '/deals?scope=mine&responsibility=acquisitions'),
    ]);
    const ctx = context([acq]);
    render(
      <AcquisitionsWorkspaceContainer
        workspace={acq}
        workspaces={[acq]}
        primaryWorkspaceKey="acquisitions"
        context={ctx}
      />,
    );

    expect(window.location.search).toBe('?track=seller');
    expect(screen.getByTestId('acquisition-track-panel-seller')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('acquisition-track-agent'));
    expect(window.location.search).toBe('?track=agent');
    expect(screen.getByTestId('acquisition-track-panel-agent')).toBeInTheDocument();
    expect(screen.queryByTestId('acquisition-track-panel-seller')).not.toBeInTheDocument();

    window.history.replaceState(null, '', '/workspaces/acquisitions?track=seller');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => {
      expect(screen.getByTestId('acquisition-track-panel-seller')).toBeInTheDocument();
    });
  });

  it('canonicalizes an unauthorized or missing track without rendering it', async () => {
    window.history.replaceState(null, '', '/workspaces/acquisitions?track=seller');
    const acq = workspace('acquisitions', 'Acquisitions', 'personal', [
      module('acquisitions.direct_to_agent', 'Direct to Agent', '/agents'),
    ]);
    const ctx = context([acq]);
    render(
      <AcquisitionsWorkspaceContainer
        workspace={acq}
        workspaces={[acq]}
        primaryWorkspaceKey="acquisitions"
        context={ctx}
      />,
    );

    expect(screen.getByTestId('acquisition-track-panel-agent')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.search).toBe('?track=agent');
    });
  });

  it('separates personal operational links from managerial oversight links', () => {
    const acq = workspace('acquisitions', 'Acquisitions', 'personal', [
      module('acquisitions.direct_to_seller', 'Direct to Seller', '/leads'),
    ]);
    const oversight = workspace('team_oversight', 'Team Oversight', 'team', [
      module('team_oversight.acquisition_handoffs', 'Team Acquisition Handoffs',
        '/work?view=acquisition_handoffs&scope=team'),
    ]);
    const ctx = context([acq, oversight]);
    render(
      <AcquisitionsWorkspaceContainer
        workspace={acq}
        workspaces={[acq, oversight]}
        primaryWorkspaceKey="acquisitions"
        context={ctx}
      />,
    );

    expect(screen.getByText('Personal operational scope')).toBeInTheDocument();
    expect(screen.getByText('Managerial oversight')).toBeInTheDocument();
    expect(screen.getByTestId('acquisition-oversight')).toBeInTheDocument();
    expect(screen.getByTestId('acquisition-oversight-open-team_oversight.acquisition_handoffs')
      .getAttribute('href')).toBe('/work?view=acquisition_handoffs&scope=team');
  });
});
