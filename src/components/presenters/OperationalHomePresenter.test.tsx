/**
 * frontend/src/components/presenters/OperationalHomePresenter.test.tsx
 *
 * Operational Home contract: workspace shortcuts (with primary emphasis),
 * personal module shortcuts, distinct appointment and canonical commitment
 * cards with partial failures surfaced, personally scoped seller leads only
 * when passed, capability/task-only contracts render their returned modules,
 * and no historical performance scorecard is shown.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import type {
  WorkspaceContextResponse,
  WorkspaceModuleDescriptor,
} from '../../api/client';
import type { CalendarCommitment } from '../../lib/types';
import { OperationalHomePresenter, type OperationalHomePresenterProps } from './OperationalHomePresenter';

function mod(
  key: string,
  label: string,
  href: string,
  workspace: string | null = null,
): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace };
}

const SELLER_CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/dashboard',
  primary_workspace_key: 'acquisitions',
  workspaces: [
    {
      key: 'acquisitions',
      label: 'Acquisitions',
      description: 'Acquisitions workflow hub',
      href: '/workspaces/acquisitions',
      scope: 'personal',
      modules: [mod('acquisitions.direct_to_seller', 'Direct-to-Seller', '/leads', 'acquisitions')],
    },
    {
      key: 'dispositions',
      label: 'Dispositions',
      description: 'Dispositions workflow hub',
      href: '/workspaces/dispositions',
      scope: 'personal',
      modules: [mod('dispositions.deal_financials', 'Deal Financials', '/deals?scope=mine', 'dispositions')],
    },
  ],
  personal_modules: [
    mod('personal.calendar', 'Calendar', '/calendar'),
    mod('personal.commitments', 'Commitments', '/work?view=commitments'),
    mod('personal.seller_work', 'Seller Work', '/work?domain=lead'),
  ],
};

const COMMITMENTS: CalendarCommitment[] = [
  {
    canonical_id: 'deal_handoff:deal-1',
    canonical_type: 'deal_handoff',
    label: 'Send purchase agreement',
    due_at: '2026-12-31T15:00:00+00:00',
    overdue: false,
    action_url: '/deals/1',
  },
  {
    canonical_id: 'transaction_task:task-1',
    canonical_type: 'transaction_task',
    label: 'Order title search',
    due_at: '2026-12-30T15:00:00+00:00',
    overdue: true,
    is_shared_opportunity: true,
    action_url: '/deals/1?tab=tasks',
  },
];

const BASE_PROPS: OperationalHomePresenterProps = {
  context: SELLER_CONTEXT,
  displayName: 'Rep One',
  todaysFollowUps: [],
  calendarCommitments: COMMITMENTS,
  commitmentsError: null,
  calendarLoading: false,
  calendarError: null,
  recentLeads: [],
  leadsLoading: false,
  leadsError: null,
  onRefresh: vi.fn(),
  onViewDetails: vi.fn(),
};

function personalContext(keys: string[]): WorkspaceContextResponse {
  return {
    enabled: true,
    default_route: '/dashboard',
    primary_workspace_key: null,
    workspaces: [],
    personal_modules: keys.map((key) => mod(key, key, `/module/${key}`)),
  };
}

describe('OperationalHomePresenter', () => {
  it('renders workspace shortcuts with the primary badge and contextual module links', () => {
    render(<OperationalHomePresenter {...BASE_PROPS} />);

    expect(screen.getByTestId('operational-home')).toBeInTheDocument();
    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('Welcome back, Rep One. Your daily operational overview.')).toBeInTheDocument();
    const acq = screen.getByTestId('home-workspace-acquisitions');
    expect(acq.textContent).toContain('Acquisitions');
    expect(acq.textContent).toContain('Primary');
    expect(screen.getByTestId('home-workspace-open-dispositions').getAttribute('href')).toBe('/workspaces/dispositions');
    expect(screen.getByTestId('home-module-personal.calendar').getAttribute('href')).toBe('/calendar');
    expect(screen.getByTestId('home-module-personal.seller_work').getAttribute('href')).toBe('/work?domain=lead');
    expect(screen.queryByText('Dashboard')).toBeNull();
    expect(screen.queryByText(/Dials|Conversation Rate|Offers Submitted/)).toBeNull();
  });

  it('renders appointments and canonical commitments in distinct cards and surfaces partial failure', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        todaysFollowUps={[
          {
            id: 'evt-1',
            event_time: '2026-12-30T15:00:00Z',
            event_purpose: 'appointment',
            lead_id: 'lead-1',
            address: '123 Main St',
            buyer_id: null,
            buyer_name: null,
            agent_id: null,
            agent_name: null,
          } as never,
        ]}
        recentLeads={[
          {
            id: 'lead-1',
            address: '123 Main St',
            owner_name: 'John Smith',
            kanban_stage: 'Ingested',
          } as never,
        ]}
      />,
    );

    expect(screen.getByTestId('home-calendar-card')).toBeInTheDocument();
    expect(screen.getByTestId('home-event-evt-1').textContent).toContain('123 Main St');
    expect(screen.getByTestId('home-commitments-card')).toBeInTheDocument();
    expect(screen.getByTestId('home-commitments-card').textContent).toContain('Commitments due this month (2)');
    expect(screen.getByTestId('home-commitment-deal_handoff:deal-1').textContent).toContain('Send purchase agreement');
    expect(screen.getByTestId('home-commitment-transaction_task:task-1').textContent).toContain('shared opportunity');
    expect(screen.getByTestId('home-leads-card')).toBeInTheDocument();
    expect(screen.getByText('Your recent seller leads')).toBeInTheDocument();
    expect(screen.getByText(/John Smith/)).toBeInTheDocument();
    expect(screen.queryByTestId('home-commitment-summary')).toBeNull();
  });

  it('surfaces a commitments_error Alert without pretending there are zero commitments', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        calendarCommitments={[]}
        commitmentsError="Transaction commitments are temporarily unavailable. Please try again."
      />,
    );
    expect(screen.getByTestId('home-commitments-error').textContent).toContain(
      'Transaction commitments are temporarily unavailable. Please try again.',
    );
    expect(screen.queryByText('No commitments due this month.')).toBeNull();
  });

  it('omits calendar cards when the calendar request itself failed', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        calendarError="Calendar unavailable."
        calendarCommitments={null}
      />,
    );
    expect(screen.getByTestId('home-calendar-error').textContent).toContain('Calendar unavailable.');
    expect(screen.queryByTestId('home-commitments-card')).toBeNull();
  });

  it('omits commitments and leads for a financial-only capability contract', () => {
    const context: WorkspaceContextResponse = {
      enabled: true,
      default_route: '/dashboard',
      primary_workspace_key: 'dispositions',
      workspaces: [
        {
          key: 'dispositions',
          label: 'Dispositions',
          description: 'Dispositions workflow hub',
          href: '/workspaces/dispositions',
          scope: 'personal',
          modules: [mod('dispositions.deal_financials', 'Deal Financials', '/deals?scope=mine', 'dispositions')],
        },
      ],
      personal_modules: [mod('personal.calendar', 'Calendar', '/calendar')],
    };
    render(<OperationalHomePresenter {...BASE_PROPS} context={context} />);
    expect(screen.getByTestId('home-workspace-dispositions')).toBeInTheDocument();
    expect(screen.getByTestId('home-workspace-open-dispositions').getAttribute('href')).toBe('/workspaces/dispositions');
    expect(screen.getByTestId('home-calendar-card')).toBeInTheDocument();
    expect(screen.getByTestId('home-commitments-card')).toBeInTheDocument();
    expect(screen.queryByTestId('home-leads-card')).toBeNull();
  });

  it('shows task-only and correction-only shortcuts from the context', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        context={{
          enabled: true,
          default_route: '/dashboard',
          primary_workspace_key: 'transaction_coordination',
          workspaces: [
            {
              key: 'transaction_coordination',
              label: 'Transaction Coordination',
              description: 'TC hub',
              href: '/workspaces/transaction-coordination',
              scope: 'personal',
              modules: [mod('transaction_coordination.tasks', 'Transaction Tasks', '/work?view=transaction_tasks', 'transaction_coordination')],
            },
            {
              key: 'team_oversight',
              label: 'Team Oversight',
              description: 'Team hub',
              href: '/workspaces/team',
              scope: 'team',
              modules: [mod('team_oversight.deal_corrections', 'Deal Corrections', '/deals?scope=team', 'team_oversight')],
            },
          ],
          personal_modules: [
            mod('personal.calendar', 'Calendar', '/calendar'),
            mod('transaction_coordination.tasks', 'Transaction Tasks', '/work?view=transaction_tasks'),
          ],
        }}
      />,
    );
    expect(screen.getByTestId('home-workspace-transaction_coordination')).toBeInTheDocument();
    expect(screen.getByTestId('home-workspace-team_oversight')).toBeInTheDocument();
    expect(screen.getByTestId('home-module-transaction_coordination.tasks').getAttribute('href')).toBe('/work?view=transaction_tasks');
    expect(screen.getByTestId('home-commitments-card')).toBeInTheDocument();
    expect(screen.queryByTestId('home-leads-card')).toBeNull();
  });

  it('triggers refresh and view details callbacks', () => {
    const onRefresh = vi.fn();
    const onViewDetails = vi.fn();
    const event = {
      id: 'evt-1',
      event_time: '2026-12-30T15:00:00Z',
      event_purpose: 'appointment',
      lead_id: 'lead-1',
      address: '123 Main St',
      buyer_id: null,
      buyer_name: null,
      agent_id: null,
      agent_name: null,
    } as never;
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        todaysFollowUps={[event]}
        onRefresh={onRefresh}
        onViewDetails={onViewDetails}
      />,
    );
    fireEvent.click(screen.getByTestId('home-refresh'));
    fireEvent.click(screen.getByText('View'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onViewDetails).toHaveBeenCalledWith(event);
  });

  it('renders empty states safely when only calendar is available', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        context={personalContext(['personal.calendar'])}
        todaysFollowUps={null}
        calendarCommitments={null}
        recentLeads={null}
      />,
    );
    expect(screen.getByText('No events scheduled for today.')).toBeInTheDocument();
    expect(screen.queryByTestId('home-leads-card')).toBeNull();
  });
});
