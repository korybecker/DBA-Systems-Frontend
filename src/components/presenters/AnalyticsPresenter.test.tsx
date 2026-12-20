/**
 * frontend/src/components/presenters/AnalyticsPresenter.test.tsx
 *
 * Task 0.5 analytics reconciliation: buyer dials, mutually-exclusive outbound
 * breakdown, separated conversation rates, buyer qualification period vs
 * inventory, and ROI-free source performance labels.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

import { AnalyticsPresenter } from './AnalyticsPresenter';

const ACTIVITY = {
  period: 'daily',
  period_start: '2026-01-01T00:00:00Z',
  period_end: '2026-01-02T00:00:00Z',
  calls: {
    total_dials: 335,
    total_outbound_dials: 335,
    prospect_dials: 2,
    agent_dials: 281,
    buyer_dials: 52,
    inbound_calls: 72,
    combined_calls: 407,
    outbound_conversations: 202,
    inbound_conversations: 9,
    conversations: 211,
    inbound_answered: 9,
    contact_rate: 211 / 407,
    outbound_contact_rate: 202 / 335,
    inbound_answer_rate: 9 / 72,
    combined_conversation_rate: 211 / 407,
    avg_conversation_seconds: 62.5,
    conversation_metric_basis: 'duration_and_disposition_estimate',
    missed_inbound: 0,
    vm_drops: 0,
  },
  offers: {
    offers_submitted: 0,
    drafts_sent: 0,
    offers_sent: 0,
    verbal_offers_given: 0,
    contracts_signed: 0,
  },
  sourcing: { agents_scraped: 0, prospects_imported: 0, sms_sent: 0, sms_failed: 0 },
  scheduling: { followups_scheduled: 0, followups_completed: 0, followups_overdue: 0 },
};

const FUNNEL = {
  period: 'daily',
  period_start: '2026-01-01T00:00:00Z',
  period_end: '2026-01-02T00:00:00Z',
  lead_funnel: [],
  lead_transitions: [],
  agent_funnel: [],
  pocket_listings_per_active_agent: 0,
  speed: {
    median_hours_to_first_call: null,
    median_days_to_draft: null,
    median_days_draft_to_offer: null,
    median_days_to_offer: null,
    median_days_offer_to_contract: null,
  },
};

const SOURCES = {
  period: 'daily',
  period_start: '2026-01-01T00:00:00Z',
  period_end: '2026-01-02T00:00:00Z',
  seller_sources: [],
  listing_sources: [],
  buyer_sources: [
    {
      lead_source: 'Propwire Buyer',
      buyer_contacts: 3,
      dials: 2,
      inbound_calls: 1,
      conversations: 1,
      contact_rate: 1 / 3,
      qualified_buyers: 1,
      qualified_in_period: 1,
      qualification_rate: 1 / 3,
    },
  ],
  agent_sources: [],
  buyer_pipeline: {
    total_buyers: 9,
    qualified_buyers: 6,
    unqualified_buyers: 3,
    qualified_in_period: 6,
  },
};

const OPERATORS = {
  operators: [
    {
      operator_id: 'admin',
      dials: 335,
      buyer_dials: 52,
      conversations: 211,
      contact_rate: 211 / 407,
      combined_conversation_rate: 211 / 407,
      avg_conversation_seconds: 62.5,
      followups_scheduled: 0,
      offers_submitted: 0,
      contracts_signed: 0,
    },
  ],
};

function renderPresenter() {
  return render(
    <AnalyticsPresenter
      period="daily"
      setPeriod={vi.fn()}
      activity={ACTIVITY}
      funnel={FUNNEL}
      sources={SOURCES}
      operators={OPERATORS}
      error={null}
      isLoading={false}
    />,
  );
}

describe('AnalyticsPresenter reconciliation', () => {
  it('shows buyer dials and the three mutually exclusive outbound categories', () => {
    renderPresenter();
    expect(screen.getByText('2 prospects · 281 agents · 52 buyers')).toBeInTheDocument();
    expect(screen.getAllByText('335').length).toBeGreaterThan(0);
  });

  it('separates outbound contact, inbound answer, combined conversation rate and duration', () => {
    renderPresenter();
    expect(screen.getByText('Combined Calls')).toBeInTheDocument();
    expect(screen.getByText('202 of 335 outbound dials')).toBeInTheDocument();
    expect(screen.getByText('9 of 72 inbound calls')).toBeInTheDocument();
    expect(screen.getByText('211 of 407 combined calls')).toBeInTheDocument();
    expect(screen.getAllByText('51.8%').length).toBeGreaterThan(0);
    expect(screen.getByText('Outbound Contact Rate')).toBeInTheDocument();
    expect(screen.getByText('Inbound Answer Rate')).toBeInTheDocument();
    expect(screen.getByText('Combined Conversation Rate')).toBeInTheDocument();
    expect(screen.getAllByText('Avg Conversation Duration').length).toBeGreaterThan(0);
    expect(screen.getAllByText('duration-based estimate').length).toBeGreaterThan(0);
  });

  it('uses Source Performance labels instead of ROI', () => {
    renderPresenter();
    expect(screen.getByText('Seller Source Performance — Today')).toBeInTheDocument();
    expect(screen.getByText('Listing Source Performance — Today')).toBeInTheDocument();
    expect(screen.getByText('Buyer Source Performance — Today')).toBeInTheDocument();
    expect(screen.getByText('Agent Source Performance — Today')).toBeInTheDocument();
    expect(screen.queryByText(/ROI/)).toBeNull();
  });

  it('distinguishes buyer qualification inventory from period events', () => {
    renderPresenter();
    expect(screen.getByText('Active Buyers (inventory)')).toBeInTheDocument();
    expect(screen.getByText('Qualified This Period')).toBeInTheDocument();
    expect(screen.getByText('Qualified in Period')).toBeInTheDocument();
    expect(screen.getByText('Propwire Buyer')).toBeInTheDocument();
  });

  it('shows buyer dials on the operator leaderboard with metric tooltips', () => {
    renderPresenter();
    expect(screen.getByText('Buyer Dials')).toBeInTheDocument();
    expect(
      screen.getByTitle(/Total outbound dials in the period/),
    ).toBeInTheDocument();
  });
});
