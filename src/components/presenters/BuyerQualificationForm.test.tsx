/**
 * frontend/src/components/presenters/BuyerQualificationForm.test.tsx
 *
 * Task 1.1: compact vs full qualification form, multi-select strategies,
 * unknown defaults, and the hard rule that verified status is never
 * selectable or sent by the generic PATCH payload builder.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import {
  BuyerQualificationForm,
  buyerQualificationDraftFromBuyer,
  buyerQualificationDraftToPayload,
} from './BuyerQualificationForm';
import type { Buyer } from '../../lib/types';

function makeBuyer(overrides: Partial<Buyer> = {}): Buyer {
  return {
    id: 'b-1',
    organization_id: 'org-1',
    full_name: 'Jane Investor',
    phone: '555-0100',
    email: 'jane@example.com',
    source: 'manual',
    buyer_type: 'buyer',
    is_nationwide: false,
    facebook_url: null,
    list_id: 'buyer-active-deals-list',
    no_answer_count: 0,
    last_contacted_at: null,
    last_inbound_call_at: null,
    call_count: 0,
    answered_count: 0,
    markets: [],
    created_at: '2026-01-01T00:00:00+00:00',
    updated_at: '2026-01-01T00:00:00+00:00',
    ...overrides,
  };
}

describe('BuyerQualificationForm', () => {
  it('defaults missing legacy fields to explicit unknown values', () => {
    const draft = buyerQualificationDraftFromBuyer(makeBuyer());
    expect(draft.qualification_status).toBe('unqualified');
    expect(draft.purchasing_availability).toBe('unknown');
    expect(draft.proof_of_funds_status).toBe('unknown');
    expect(draft.investment_strategies).toEqual([]);
    expect(draft.funding_methods).toEqual([]);
  });

  it('compact mode shows core qualification fields and hides detailed criteria', () => {
    const draft = buyerQualificationDraftFromBuyer(makeBuyer());
    render(
      <BuyerQualificationForm
        draft={draft}
        onChange={vi.fn()}
        compact
        idPrefix="compact"
      />,
    );

    expect(screen.getByTestId('compact-status')).toBeInTheDocument();
    expect(screen.getByTestId('compact-availability')).toBeInTheDocument();
    expect(screen.getByTestId('compact-strategy-fix_and_flip')).toBeInTheDocument();
    expect(screen.getByTestId('compact-notes')).toBeInTheDocument();
    expect(screen.getByTestId('compact-status-reason')).toBeInTheDocument();

    // Detailed fields stay out of the compact dialer form.
    expect(screen.queryByTestId('compact-funding')).not.toBeInTheDocument();
    expect(screen.queryByTestId('compact-proof-of-funds')).not.toBeInTheDocument();
    expect(screen.queryByTestId('compact-closing-timeframe')).not.toBeInTheDocument();
    expect(screen.queryByTestId('compact-last-qualification-date')).not.toBeInTheDocument();
  });

  it('allows selecting multiple strategies at once and emits patches', () => {
    const onChange = vi.fn();
    const draft = buyerQualificationDraftFromBuyer(
      makeBuyer({ investment_strategies: ['fix_and_flip'] }),
    );
    render(
      <BuyerQualificationForm draft={draft} onChange={onChange} compact idPrefix="multi" />,
    );
    fireEvent.click(screen.getByTestId('multi-strategy-buy_and_hold'));
    expect(onChange).toHaveBeenCalledWith({
      investment_strategies: ['fix_and_flip', 'buy_and_hold'],
    });
  });

  it('never allows verified to be selected in status or proof-of-funds selects', () => {
    const draft = buyerQualificationDraftFromBuyer(makeBuyer());
    render(
      <BuyerQualificationForm draft={draft} onChange={vi.fn()} idPrefix="verify" />,
    );
    const statusSelect = screen.getByTestId('verify-status') as HTMLSelectElement;
    const statusVerified = Array.from(statusSelect.options).find(
      (opt) => opt.value === 'verified',
    );
    expect(statusVerified).toBeDefined();
    expect(statusVerified?.disabled).toBe(true);

    const pofSelect = screen.getByTestId('verify-proof-of-funds') as HTMLSelectElement;
    const pofVerified = Array.from(pofSelect.options).find((opt) => opt.value === 'verified');
    expect(pofVerified).toBeDefined();
    expect(pofVerified?.disabled).toBe(true);
  });

  it('compact payload omits detailed fields and never sends verified', () => {
    const draft = buyerQualificationDraftFromBuyer(
      makeBuyer({
        qualification_status: 'verified',
        proof_of_funds_status: 'verified',
        purchasing_availability: 'temporarily_paused',
        funding_methods: ['cash'],
        typical_closing_timeframe: 'within_14_days',
      }),
    );
    const payload = buyerQualificationDraftToPayload(draft, false);
    expect(payload.qualification_status).toBeUndefined();
    expect(payload.proof_of_funds_status).toBeUndefined();
    expect(payload.funding_methods).toBeUndefined();
    expect(payload.typical_closing_timeframe).toBeUndefined();
    expect(payload.purchasing_availability).toBe('temporarily_paused');
    expect(payload.investment_strategies).toEqual([]);
  });

  it('full payload carries all structured qualification fields but still omits verified', () => {
    const draft = {
      ...buyerQualificationDraftFromBuyer(makeBuyer()),
      qualification_status: 'qualified' as const,
      purchasing_availability: 'selectively_buying' as const,
      investment_strategies: ['fix_and_flip' as const, 'buy_and_hold' as const],
      funding_methods: ['cash' as const],
      typical_closing_timeframe: 'within_30_days' as const,
      purchase_frequency: 'three_to_five_per_year' as const,
      proof_of_funds_status: 'pending' as const,
      last_confirmed_acquisition_date: '2026-10-01',
      last_qualification_date: '2026-12-20',
      expected_capital_availability_date: '2027-01-15',
      qualification_notes: '  Ready in January  ',
      status_reason: '  Traveling  ',
    };
    const payload = buyerQualificationDraftToPayload(draft, true);
    expect(payload.qualification_status).toBe('qualified');
    expect(payload.investment_strategies).toEqual(['fix_and_flip', 'buy_and_hold']);
    expect(payload.funding_methods).toEqual(['cash']);
    expect(payload.typical_closing_timeframe).toBe('within_30_days');
    expect(payload.purchase_frequency).toBe('three_to_five_per_year');
    expect(payload.proof_of_funds_status).toBe('pending');
    expect(payload.last_confirmed_acquisition_date).toBe('2026-10-01');
    expect(payload.expected_capital_availability_date).toBe('2027-01-15');
    expect(payload.qualification_notes).toBe('Ready in January');
    expect(payload.status_reason).toBe('Traveling');

    const verifiedDraft = {
      ...draft,
      qualification_status: 'verified' as const,
      proof_of_funds_status: 'verified' as const,
    };
    const verifiedPayload = buyerQualificationDraftToPayload(verifiedDraft, true);
    expect(verifiedPayload.qualification_status).toBeUndefined();
    expect(verifiedPayload.proof_of_funds_status).toBeUndefined();
  });
});
