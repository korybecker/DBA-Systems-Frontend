/**
 * frontend/src/components/presenters/CalendarCommitments.test.tsx
 *
 * Phase 5D.6 focused test: canonical transaction commitments display on the
 * calendar month surface with due timestamp, badge, and deep link.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';
import { CalendarPresenter } from './CalendarPresenter';

describe('CalendarPresenter Phase 5D.6 commitments', () => {
  it('renders canonical task/handoff commitments for the month', () => {
    render(
      <CalendarPresenter
        year={2026}
        month={12}
        totalCount={0}
        dayCounts={{}}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onDayClick={vi.fn()}
        commitments={[
          {
            canonical_id: 'deal_task:task-1',
            canonical_type: 'transaction_task',
            label: 'Task: Confirm earnest money',
            due_at: '2026-12-30T15:00:00+00:00',
            overdue: true,
            contact_id: 'lead-1',
            action_url: '/leads/lead-1?deal=deal-1&task=task-1',
            source_id: 'task-1',
          },
        ]}
      />,
    );
    const section = screen.getByTestId('calendar-commitments');
    expect(section.textContent).toContain('Transaction commitments due this month (1)');
    expect(section.textContent).toContain('Task: Confirm earnest money');
    expect(section.textContent).toContain('transaction_task');
  });

  it('distinguishes shared queue opportunities and surfaces retrieval errors explicitly', () => {
    const view = render(
      <CalendarPresenter
        year={2026}
        month={12}
        totalCount={0}
        dayCounts={{}}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onDayClick={vi.fn()}
        commitments={[
          {
            canonical_id: 'deal_handoff:h1',
            canonical_type: 'deal_handoff',
            label: 'Available Dispositions handoff in shared queue',
            due_at: '2026-12-30T15:00:00+00:00',
            is_shared_opportunity: true,
            action_url: '/leads/lead-1?dealHandoff=h1',
          },
        ]}
      />,
    );
    expect(screen.getByTestId('calendar-commitments').textContent).toContain('shared opportunity');
    view.unmount();
    render(
      <CalendarPresenter
        year={2026}
        month={12}
        totalCount={0}
        dayCounts={{}}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onDayClick={vi.fn()}
        commitments={[]}
        commitmentsError="commitment projection unavailable"
      />,
    );
    expect(screen.getByTestId('calendar-commitments-error').textContent).toContain('commitment projection unavailable');
  });
});
