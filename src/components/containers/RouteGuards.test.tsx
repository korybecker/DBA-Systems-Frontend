/**
 * frontend/src/components/containers/RouteGuards.test.tsx
 *
 * Phase 5E.5/5E.6 route admission regressions: /deals and /leads/:id honor
 * authoritative workspace context when Phase 5E is enabled, preserve legacy
 * prospect/buyer behavior when disabled, route deal-only deep links into the
 * authorized deal context, and never mount pages while context is unresolved.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

const state = vi.hoisted(() => ({
  prospects: { value: false },
  buyers: { value: false },
  phase4: { value: { loaded: true, enabled: true } },
  workspace: {
    status: 'ready',
    loaded: true,
    hasData: true,
    data: { enabled: true, workspaces: [], personal_modules: [] } as any,
    error: null as string | null,
    loading: false,
    retry: vi.fn(async () => {}),
  },
}));

vi.mock('wouter-preact', () => ({
  Redirect: ({ to }: any) => <div data-testid={`redirect-${to}`} />,
}));

vi.mock('../../lib/auth', () => ({
  canAccessProspects: state.prospects,
  canAccessBuyers: state.buyers,
}));

vi.mock('../../hooks/usePhase4Config', () => ({
  phase4Config: state.phase4,
}));

vi.mock('../../hooks/useWorkspaceContext', () => ({
  useWorkspaceContext: () => state.workspace,
}));

vi.mock('../../pages/Deals', () => ({
  Deals: () => <div data-testid="deals-page" />,
}));

vi.mock('../../pages/LeadDetail', () => ({
  LeadDetail: ({ params }: any) => <div data-testid="lead-detail-page">{params.id}</div>,
}));

vi.mock('./AuthorizedDealContextContainer', () => ({
  AuthorizedDealContextContainer: ({ leadId }: any) => (
    <div data-testid="authorized-deal-context">{leadId}</div>
  ),
}));

vi.mock('../presenters/WorkspaceContextErrorState', () => ({
  WorkspaceContextErrorState: ({ error, onRetry }: any) => (
    <div data-testid="workspace-context-error">
      {error}
      <button type="button" onClick={() => onRetry()}>Retry</button>
    </div>
  ),
}));

vi.mock('../ui', () => ({
  LoadingBlock: ({ message }: any) => <div data-testid="loading-block">{message}</div>,
}));

import { DealsRoute } from './DealsRoute';
import { LeadRoute } from './LeadRoute';

function moduleContext(moduleKeys: string[], enabled = true) {
  return {
    enabled,
    organization_id: 'org-1',
    organization_name: 'Org',
    primary_department: 'dispositions',
    primary_workspace_key: 'dispositions',
    workspaces: moduleKeys.length ? [{
      key: 'dispositions',
      label: 'Dispositions',
      description: 'Dispositions work',
      href: '/workspaces/dispositions',
      scope: 'personal',
      is_primary: true,
      modules: moduleKeys.map((key) => ({
        key,
        label: key,
        description: key,
        href: '/deals',
        workspace: 'dispositions',
      })),
    }] : [],
    personal_modules: [],
  };
}

describe('Phase 5E route guards', () => {
  beforeEach(() => {
    state.prospects.value = false;
    state.buyers.value = false;
    state.phase4.value = { loaded: true, enabled: true };
    state.workspace.status = 'ready';
    state.workspace.loaded = true;
    state.workspace.hasData = true;
    state.workspace.loading = false;
    state.workspace.error = null;
    state.workspace.data = moduleContext([]);
    state.workspace.retry = vi.fn(async () => {});
  });

  it('shows loading and recoverable error states before mounting Deals', () => {
    state.workspace.loaded = false;
    state.workspace.status = 'loading';
    const { rerender } = render(<DealsRoute />);
    expect(screen.getByTestId('loading-block')).toBeInTheDocument();
    expect(screen.queryByTestId('deals-page')).toBeNull();

    state.workspace.status = 'error';
    state.workspace.hasData = false;
    state.workspace.error = 'context unavailable';
    rerender(<DealsRoute />);
    expect(screen.getByTestId('workspace-context-error')).toHaveTextContent('context unavailable');
    expect(screen.queryByTestId('deals-page')).toBeNull();
  });

  it('admits capability-only deal participants when Phase 5E is enabled', () => {
    state.workspace.data = moduleContext(['dispositions.deal_financials']);
    render(<DealsRoute />);
    expect(screen.getByTestId('deals-page')).toBeInTheDocument();
  });

  it('restores legacy prospect/buyer admission and rejects agent-only when Phase 5E is disabled', () => {
    state.workspace.data = moduleContext(['acquisitions.release'], false);
    state.buyers.value = true;
    const { rerender } = render(<DealsRoute />);
    expect(screen.getByTestId('deals-page')).toBeInTheDocument();

    state.buyers.value = false;
    state.prospects.value = false;
    rerender(<DealsRoute />);
    expect(screen.queryByTestId('deals-page')).toBeNull();
    expect(screen.getByTestId('redirect-/dashboard')).toBeInTheDocument();
  });

  it('rejects contexts without any deal module without mounting Deals', () => {
    state.workspace.data = moduleContext(['dispositions.buyer_relationships']);
    render(<DealsRoute />);
    expect(screen.queryByTestId('deals-page')).toBeNull();
    expect(screen.getByTestId('redirect-/dashboard')).toBeInTheDocument();
  });

  it('keeps ordinary Lead Detail for authorized prospect users immediately', () => {
    state.prospects.value = true;
    state.workspace.loaded = false;
    state.workspace.status = 'loading';
    render(<LeadRoute params={{ id: 'lead-1' }} />);
    expect(screen.getByTestId('lead-detail-page')).toHaveTextContent('lead-1');
    expect(screen.queryByTestId('authorized-deal-context')).toBeNull();
  });

  it('routes authorized deal-only deep links into deal context without mounting Lead Detail', () => {
    state.workspace.data = moduleContext(['transaction_coordination.tasks']);
    render(<LeadRoute params={{ id: 'lead-9' }} />);
    expect(screen.getByTestId('authorized-deal-context')).toHaveTextContent('lead-9');
    expect(screen.queryByTestId('lead-detail-page')).toBeNull();
  });

  it('keeps legacy redirect behavior for deal-only users when Phase 5E is disabled', () => {
    state.workspace.data = moduleContext(['dispositions.deals'], false);
    render(<LeadRoute params={{ id: 'lead-1' }} />);
    expect(screen.getByTestId('redirect-/dashboard')).toBeInTheDocument();
    expect(screen.queryByTestId('authorized-deal-context')).toBeNull();
  });

  it('redirects non-authorized users and honors Phase 4 disabled', () => {
    state.workspace.data = moduleContext(['dispositions.buyer_relationships']);
    const { rerender } = render(<LeadRoute params={{ id: 'lead-1' }} />);
    expect(screen.getByTestId('redirect-/dashboard')).toBeInTheDocument();

    state.phase4.value = { loaded: true, enabled: false };
    state.workspace.data = moduleContext(['dispositions.deals']);
    rerender(<LeadRoute params={{ id: 'lead-1' }} />);
    expect(screen.getByTestId('redirect-/dashboard')).toBeInTheDocument();
    expect(screen.queryByTestId('authorized-deal-context')).toBeNull();
  });
});
