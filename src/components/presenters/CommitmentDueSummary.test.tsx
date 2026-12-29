/**
 * frontend/src/components/presenters/CommitmentDueSummary.test.tsx
 *
 * Focused Phase 5B presenter tests for the compact Dashboard commitment
 * summary and Calendar callback resolution link.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { Router } from 'wouter-preact';

vi.mock('../common/CallButton', () => ({ CallButton: () => <button type="button">Call</button> }));

import { CommitmentDueSummary } from './CommitmentDueSummary';
import { DayLeadsModal } from './DayLeadsModal';
import { CalendarPresenter } from './CalendarPresenter';
import type { CommitmentSummary } from '../../lib/timeline';

const summary: CommitmentSummary = {
  operator_id: 'op-1',
  generated_at: '2026-12-29T12:00:00+00:00',
  timezone: 'UTC',
  definitions: {
    due_today: 'Open commitments due later today or immediate callbacks.',
    overdue: 'Open commitments past deadline.',
  },
  due_today: 2,
  overdue: 1,
  total_open: 5,
  by_domain: {
    agent: { due_today: 1, overdue: 0 },
    buyer: { due_today: 1, overdue: 1 },
    lead: { due_today: 0, overdue: 0 },
  },
  domains: ['agent', 'buyer', 'lead'],
};

function withRouter(node: any) {
  return render(<Router>{node}</Router>);
}

describe('CommitmentDueSummary', () => {
  it('shows compact due-today/overdue counts with My Work navigation and definitions', () => {
    withRouter(<CommitmentDueSummary summary={summary} isLoading={false} error={null} />);
    expect(screen.getByTestId('dashboard-commitment-summary')).toHaveAttribute(
      'title',
      'Open commitments due later today or immediate callbacks. Open commitments past deadline.',
    );
    expect(screen.getByTestId('dashboard-due-today-link')).toHaveAttribute(
      'href',
      '/work?domain=agent&queue=followups_due',
    );
    expect(screen.getByTestId('dashboard-overdue-link')).toHaveAttribute(
      'href',
      '/work?domain=agent&queue=overdue',
    );
    expect(screen.getByTestId('dashboard-due-today-link')).toHaveTextContent('2');
    expect(screen.getByTestId('dashboard-overdue-link')).toHaveTextContent('1');
    expect(screen.getByTestId('dashboard-due-today-link-buyer')).toHaveAttribute('href', '/work?domain=buyer&queue=followups_due');
    expect(screen.getByTestId('dashboard-overdue-link-buyer')).toHaveTextContent('1 overdue');
  });

  it('renders independent loading and error states without blocking scheduled activities', () => {
    const { rerender } = withRouter(
      <CommitmentDueSummary summary={null} isLoading={true} error={null} />,
    );
    expect(screen.getByTestId('dashboard-commitment-summary')).toHaveTextContent('Loading commitments');
    rerender(
      <Router>
        <CommitmentDueSummary summary={null} isLoading={false} error="boom" />
      </Router>,
    );
    expect(screen.getByTestId('dashboard-commitment-summary')).toHaveTextContent(
      'Commitments unavailable.',
    );
  });
});

describe('Calendar Phase 5B integration', () => {
  it('offers an authorized Resolve Callback link into the Calls workflow', () => {
    const event: any = {
      id: 'ev-1',
      event_time: '2026-12-29T15:00:00+00:00',
      status: 'Pending',
      lead_id: 'lead-1',
      agent_id: null,
      buyer_id: null,
      address: '123 Main St',
      kanban_stage: 'Nurture',
      owner_name: 'Jane',
      owner_phone: '6155550100',
      owner_email: null,
      event_purpose: 'callback',
      callback_obligation_id: 'ob-1',
      callback_obligation_state: 'needs_callback',
      assigned_operator_id: 'op-1',
      assigned_operator_name: 'Rep A',
      operator_id: 'rep-a',
    };
    withRouter(
      <DayLeadsModal
        date="2026-12-29"
        leads={[event]}
        onClose={() => {}}
        onReschedule={() => {}}
        onDeleteEvent={() => {}}
        onSetEventStatus={() => {}}
        currentOperatorId="op-1"
        currentUsername="rep-a"
      />,
    );
    expect(screen.getByTestId('event-resolve-callback-ev-1')).toHaveAttribute(
      'href',
      '/calls?obligation=ob-1',
    );
    expect(screen.getByTestId('event-callback-state-ev-1')).toHaveTextContent(
      'Callback needs callback',
    );
  });

  it('does not show callback resolution when the callback context is not authorized', () => {
    const event: any = {
      id: 'ev-2',
      event_time: '2026-12-29T15:00:00+00:00',
      status: 'Pending',
      lead_id: 'lead-1',
      agent_id: null,
      buyer_id: null,
      address: '123 Main St',
      event_purpose: 'callback',
      callback_obligation_id: null,
      assigned_operator_id: 'op-1',
      assigned_operator_name: 'Rep A',
    };
    withRouter(
      <DayLeadsModal
        date="2026-12-29"
        leads={[event]}
        onClose={() => {}}
        onReschedule={() => {}}
        onDeleteEvent={() => {}}
        onSetEventStatus={() => {}}
      />,
    );
    expect(screen.queryByTestId('event-resolve-callback-ev-2')).toBeNull();
  });

  it('keeps existing personal/team Calendar filters and links to My Work', () => {
    withRouter(
      <CalendarPresenter
        year={2026}
        month={12}
        totalCount={0}
        dayCounts={{}}
        onPrevMonth={() => {}}
        onNextMonth={() => {}}
        onDayClick={() => {}}
        canFilter
        viewValue="mine"
        viewOptions={[{ value: 'mine', label: 'My appointments' }, { value: 'all', label: 'All appointments' }]}
        onViewChange={() => {}}
      />,
    );
    expect(screen.getByTestId('calendar-view-filter')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-my-work-link')).toHaveAttribute('href', '/work');
    fireEvent.click(screen.getByTestId('calendar-view-filter'));
  });
});
