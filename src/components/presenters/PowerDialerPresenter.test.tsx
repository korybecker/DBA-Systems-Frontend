/**
 * frontend/src/components/presenters/PowerDialerPresenter.test.tsx
 *
 * Presenter contracts for the Agent No-Answer cleanup plan:
 *   1. showOfferTools=false (the employee scope) hides Send Cash Offer,
 *      Verbal Offer Given, and Qualify to Lead/Buyer — leaving only Follow-up,
 *      No Answer, and Dead.
 *   2. The No Answer action is hidden once an agent reaches the monotonic
 *      attempt cap (no_answer_count >= AGENT_NO_ANSWER_COUNT_CAP); it stays
 *      visible below the cap and for prospect lists (no count).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

import { PowerDialerPresenter } from './PowerDialerPresenter';
import type { Lead } from '../../lib/types';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-1',
    call_count: 0,
    answered_count: 0,
    no_answer_count: 0,
    source_url: null,
    address: '123 Main St',
    listed_price: 250000,
    arv_override: null,
    owner_name: 'John Smith',
    owner_phone: '+13145550111',
    owner_email: null,
    lead_source: 'Zillow',
    agent_id: null,
    list_id: 'prospect-callbacks-list',
    facebook_ad_id: null,
    facebook_adset_id: null,
    facebook_adset_name: null,
    facebook_ad_name: null,
    ad_creative_media_type: null,
    ad_creative_label: null,
    beds: 3,
    baths: 2,
    sqft: 1500,
    year_built: 1990,
    dom: 5,
    price_cuts: null,
    raw_description: null,
    notes: null,
    kanban_stage: 'Prospect',
    estimated_repairs: null,
    hvac_condition: null,
    roof_condition: null,
    motivation_level: null,
    offer_type: null,
    loi_pdf_path: null,
    offer_submitted_at: null,
    contract_signed_at: null,
    verbal_offer_given_at: null,
    verbal_offer_given_by: null,
    next_follow_up_at: null,
    potential_contacts: null,
    last_inbound_call_at: null,
    created_at: '2026-09-15T00:00:00.000Z',
    updated_at: '2026-09-15T00:00:00.000Z',
    ...overrides,
  };
}

function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    currentLead: makeLead(),
    queueLength: 1,
    currentIndex: 0,
    progressPercent: 100,
    loading: false,
    notesDraft: '',
    autoDialEnabled: false,
    onToggleAutoDial: vi.fn(),
    countdown: null,
    onPauseCountdown: vi.fn(),
    onNotesChange: vi.fn(),
    onDisposition: vi.fn(),
    onBack: vi.fn(),
    onOpenFollowUpModal: vi.fn(),
    onNoAnswer: vi.fn(),
    onDead: vi.fn(),
    onOpenOfferModal: vi.fn(),
    onRecordVerbalOffer: vi.fn(),
    canGoBack: false,
    onGoBack: vi.fn(),
    canGoForward: true,
    onGoForward: vi.fn(),
    ...overrides,
  };
}

describe('PowerDialerPresenter offer-tool scoping', () => {
  it('hides every offer/qualify action when showOfferTools is false', () => {
    render(<PowerDialerPresenter {...(baseProps({ showOfferTools: false }) as any)} />);

    expect(screen.queryByRole('button', { name: /Send Cash Offer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Verbal Offer Given/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Qualify to Lead' })).toBeNull();
    // The three actions the cold caller keeps.
    expect(screen.getByRole('button', { name: 'Follow-up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No Answer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dead' })).toBeInTheDocument();
  });

  it('shows the offer/qualify actions when showOfferTools is true', () => {
    render(<PowerDialerPresenter {...(baseProps({ showOfferTools: true }) as any)} />);

    expect(screen.getByRole('button', { name: /Send Cash Offer/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Verbal Offer Given/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qualify to Lead' })).toBeInTheDocument();
  });
});

describe('PowerDialerPresenter No Answer cap', () => {
  it('hides No Answer for an agent at the cap', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isAgentList: true,
          currentLead: makeLead({ no_answer_count: 2, list_id: 'agent-no-answer-list' }),
        }) as any)}
      />,
    );

    expect(screen.queryByRole('button', { name: 'No Answer' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Follow-up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dead' })).toBeInTheDocument();
  });

  it('keeps No Answer for an agent below the cap', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isAgentList: true,
          currentLead: makeLead({ no_answer_count: 1, list_id: 'agent-no-answer-list' }),
        }) as any)}
      />,
    );

    expect(screen.getByRole('button', { name: 'No Answer' })).toBeInTheDocument();
  });

  it('keeps No Answer for a prospect list (no count)', () => {
    render(<PowerDialerPresenter {...(baseProps() as any)} />);
    expect(screen.getByRole('button', { name: 'No Answer' })).toBeInTheDocument();
  });
});
