/**
 * frontend/src/components/presenters/DashboardPresenter.test.tsx
 *
 * The activity strip is timeframe-scoped: it renders the selected activity
 * bucket and no longer labels Dials as "Today" when Monthly/Yearly is active.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

import { DashboardPresenter } from './DashboardPresenter';
import type { AnalyticsActivityResponse } from '../../api/client';

const METRICS = {
  offers: {
    daily: { count: 1, target: 10, progress_percent: 10 },
    monthly: { count: 2, target: 10, progress_percent: 20 },
    yearly: { count: 3, target: 10, progress_percent: 30 },
  },
  contracts: {
    daily: { count: 0, target: 1, progress_percent: 0 },
    monthly: { count: 0, target: 1, progress_percent: 0 },
    yearly: { count: 0, target: 1, progress_percent: 0 },
  },
  reset_at: '2026-10-19T00:00:00Z',
};

const YEARLY_ACTIVITY: AnalyticsActivityResponse = {
  period: 'yearly',
  period_start: '2026-01-01T00:00:00Z',
  period_end: '2026-10-18T15:00:00Z',
  calls: {
    total_dials: 120,
    total_outbound_dials: 120,
    prospect_dials: 85,
    agent_dials: 20,
    buyer_dials: 15,
    inbound_calls: 30,
    combined_calls: 150,
    outbound_conversations: 35,
    inbound_conversations: 10,
    conversations: 45,
    inbound_answered: 10,
    contact_rate: 0.3,
    outbound_contact_rate: 35 / 120,
    inbound_answer_rate: 10 / 30,
    combined_conversation_rate: 0.3,
    avg_conversation_seconds: 300,
    conversation_metric_basis: 'duration_and_disposition_estimate',
    missed_inbound: 2,
    vm_drops: 1,
  },
  offers: {
    offers_submitted: 4,
    drafts_sent: 7,
    offers_sent: 2,
    contracts_signed: 1,
  },
  sourcing: {
    agents_scraped: 0,
    prospects_imported: 0,
    sms_sent: 0,
    sms_failed: 0,
  },
  scheduling: {
    followups_scheduled: 9,
    followups_completed: 3,
    followups_overdue: 2,
  },
};

describe('DashboardPresenter activity strip', () => {
  it('renders the selected timeframe activity without a "Dials Today" label', () => {
    render(
      <DashboardPresenter
        data={METRICS}
        error={null}
        isLoading={false}
        timeframe="yearly"
        setTimeframe={vi.fn()}
        todaysFollowUps={[]}
        recentActivity={[]}
        activity={YEARLY_ACTIVITY}
      />,
    );

    expect(screen.getByText('Dials')).toBeInTheDocument();
    expect(screen.queryByText('Dials Today')).toBeNull();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('45')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('85 prospects · 20 agents · 15 buyers')).toBeInTheDocument();
    expect(screen.getByText('150')).toBeInTheDocument();
    expect(screen.getByText('120 outbound · 30 inbound')).toBeInTheDocument();
    expect(screen.getByText('30.0% combined conversation rate')).toBeInTheDocument();
    expect(screen.getByText('2 overdue')).toBeInTheDocument();
  });
});
