/**
 * frontend/src/components/presenters/OperationalHomePresenter.test.tsx
 *
 * Operational Home contract: workspace shortcuts (with primary emphasis),
 * personal module shortcuts, distinct appointment and canonical personal
 * commitment cards (all permitted domains, capability-only deal/task
 * commitments, due-today/overdue counts, prior-month overdue and immediate
 * callbacks, partial failures surfaced), personally scoped seller leads only
 * when granted, and no historical performance scorecard.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import type {
  WorkspaceContextResponse,
  WorkspaceModuleDescriptor,
} from '../../api/client';
import type { CommitmentItem, CommitmentSummary } from '../../lib/timeline';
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

const PREVIEW: CommitmentItem[] = [
  {
    commitment_id: 'deal_handoff:deal-1',
    type: 'deal_handoff',
    commitment_type: 'deal_handoff',
    label: 'Send purchase agreement',
    status: 'open',
    contact_type: 'lead',
    contact_id: 'lead-1',
    contact_name: '123 Main St',
    due_at: '2026-12-31T15:00:00+00:00',
    deadline: '2026-12-31T15:00:00+00:00',
    due_today: true,
    overdue: false,
    source_entity: 'lead',
    source_record_id: 'deal-1',
    action_url: '/deals/1',
  },
  {
    commitment_id: 'callback:deal-2',
    type: 'callback',
    commitment_type: 'callback',
    label: 'Requested callback',
    status: 'open',
    contact_type: 'buyer',
    contact_id: 'buyer-1',
    contact_name: 'Jane Buyer',
    immediate: true,
    due_at: '2026-12-31T12:00:00+00:00',
    deadline: '2026-12-31T12:00:00+00:00',
    due_today: true,
    overdue: false,
    source_entity: 'buyer',
    source_record_id: 'buyer-1',
    detail_href: '/buyers?buyer=buyer-1',
  },
  {
    commitment_id: 'transaction_task:task-1',
    type: 'transaction_task',
    commitment_type: 'transaction_task',
    label: 'Order title search',
    status: 'open',
    contact_type: 'lead',
    contact_id: 'lead-2',
    due_at: '2026-11-15T15:00:00+00:00',
    deadline: '2026-11-15T15:00:00+00:00',
    due_today: false,
    overdue: true,
    source_entity: 'lead',
    source_record_id: 'task-1',
    action_url: '/leads/lead-2?deal=deal-2&task=task-1',
  },
];

const SUMMARY: CommitmentSummary = {
  operator_id: 'op-1',
  generated_at: '2026-12-31T12:00:00+00:00',
  timezone: 'America/Chicago',
  definitions: {},
  due_today: 2,
  overdue: 1,
  total_open: 5,
  by_domain: { lead: { due_today: 1, overdue: 1 }, buyer: { due_today: 1, overdue: 0 } },
  domains: ['lead', 'buyer'],
  includes_deal_commitments: true,
  preview: PREVIEW,
  errors: [],
};

const BASE_PROPS: OperationalHomePresenterProps = {
  context: SELLER_CONTEXT,
  displayName: 'Rep One',
  todaysFollowUps: [],
  commitmentSummary: SUMMARY,
  commitmentSummaryLoading: false,
  commitmentSummaryError: null,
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
    expect(screen.queryByText(/Dials|Conversation Rate|Offers Submitted/)).toBeNull();
  });

  it('renders appointments and canonical personal commitments in distinct cards with due/overdue distinctions', () => {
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
    const card = screen.getByTestId('home-commitments-card');
    expect(card).toBeInTheDocument();
    expect(card.textContent).toContain('Your commitments (5 open)');
    expect(screen.getByTestId('home-commitment-due-today').textContent).toContain('2');
    expect(screen.getByTestId('home-commitment-overdue').textContent).toContain('1');
    expect(screen.getByTestId('home-commitment-due-today').getAttribute('href')).toBe('/work?view=commitments&status=due_today');
    expect(screen.getByTestId('home-commitment-overdue').getAttribute('href')).toBe('/work?view=commitments&status=overdue');
    expect(screen.getByTestId('home-commitment-deal_handoff:deal-1').textContent).toContain('Send purchase agreement');
    expect(screen.getByTestId('home-commitment-deal_handoff:deal-1').textContent).toContain('Due today');
    expect(screen.getByTestId('home-commitment-callback:deal-2').textContent).toContain('Immediate');
    expect(screen.getByTestId('home-commitment-transaction_task:task-1').textContent).toContain('Overdue');
    expect(screen.getByTestId('home-commitment-transaction_task:task-1').textContent).toContain('Order title search');
    expect(screen.getByTestId('home-leads-card')).toBeInTheDocument();
    expect(screen.getByText('Your recent seller leads')).toBeInTheDocument();
    expect(screen.getByText(/John Smith/)).toBeInTheDocument();
    expect(screen.queryByTestId('home-commitment-summary')).toBeNull();
  });

  it('surfaces partial commitment failures while still showing authorized items', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        commitmentSummary={{
          ...SUMMARY,
          errors: [{ source: 'lead', message: 'The lead commitments could not be loaded.' }],
        }}
      />,
    );
    expect(screen.getByTestId('home-commitments-partial-error').textContent).toContain(
      'The lead commitments could not be loaded.',
    );
    expect(screen.getByTestId('home-commitment-deal_handoff:deal-1')).toBeInTheDocument();
  });

  it('surfaces a full commitment error with retry instead of pretending there are zero commitments', () => {
    const onRefresh = vi.fn();
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        commitmentSummary={null}
        commitmentSummaryError="Commitments service down."
        onRefresh={onRefresh}
      />,
    );
    expect(screen.getByTestId('home-commitments-error').textContent).toContain('Commitments service down.');
    expect(screen.queryByText('No due-today or overdue commitments.')).toBeNull();
    fireEvent.click(screen.getByText('Retry'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('keeps commitments independent when the calendar request fails', () => {
    render(
      <OperationalHomePresenter
        {...BASE_PROPS}
        calendarError="Calendar unavailable."
        todaysFollowUps={null}
      />,
    );
    expect(screen.getByTestId('home-calendar-error').textContent).toContain('Calendar unavailable.');
    expect(screen.getByTestId('home-commitments-card')).toBeInTheDocument();
  });

  it('omits commitments and leads for a calendar-only capability contract', () => {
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
    expect(screen.getByTestId('home-calendar-card')).toBeInTheDocument();
    expect(screen.queryByTestId('home-commitments-card')).toBeNull();
    expect(screen.queryByTestId('home-leads-card')).toBeNull();
  });

  it('shows task-only commitments and shortcuts without seller leads', () => {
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
            mod('personal.commitments', 'Commitments', '/work?view=commitments'),
            mod('transaction_coordination.tasks', 'Transaction Tasks', '/work?view=transaction_tasks'),
          ],
        }}
      />,
    );
    expect(screen.getByTestId('home-workspace-transaction_coordination')).toBeInTheDocument();
    expect(screen.getByTestId('home-workspace-team_oversight')).toBeInTheDocument();
    expect(screen.getByTestId('home-module-transaction_coordination.tasks').getAttribute('href')).toBe('/work?view=transaction_tasks');
    expect(screen.getByTestId('home-commitments-card')).toBeInTheDocument();
    expect(screen.getByTestId('home-commitment-transaction_task:task-1')).toBeInTheDocument();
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
        commitmentSummary={null}
        recentLeads={null}
      />,
    );
    expect(screen.getByText('No events scheduled for today.')).toBeInTheDocument();
    expect(screen.queryByTestId('home-commitments-card')).toBeNull();
    expect(screen.queryByTestId('home-leads-card')).toBeNull();
  });
});
