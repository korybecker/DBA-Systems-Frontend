/**
 * frontend/src/components/presenters/OwnerCard.test.tsx
 *
 * Presenter contract for the off-market Owner card: name + click-to-call phone,
 * with graceful fallbacks when the Meta/website ingest has not populated one of
 * them. useVoice is mocked (the card renders a CallButton).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => ({
    status: 'ready',
    isMuted: false,
    activeContact: null,
    makeCall: vi.fn(),
    hangup: vi.fn(),
    toggleMute: vi.fn(),
  }),
}));

import { OwnerCard } from './OwnerCard';
import type { Lead } from '../../lib/types';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-1',
    source_url: null,
    address: '[Address Pending - Meta Lead]',
    listed_price: null,
    arv_override: null,
    owner_name: 'John Smith',
    owner_phone: '+13145550111',
    owner_email: null,
    lead_source: 'Facebook',
    agent_id: null,
    list_id: 'prospect-facebook-list',
    beds: null,
    baths: null,
    sqft: null,
    year_built: null,
    dom: null,
    price_cuts: null,
    raw_description: null,
    notes: null,
    kanban_stage: 'Ingested',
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

describe('OwnerCard', () => {
  it('shows the owner name and a click-to-call phone button', () => {
    render(<OwnerCard lead={makeLead()} />);

    expect(screen.getByTestId('owner-card')).toBeInTheDocument();
    expect(screen.getByTestId('owner-name')).toHaveTextContent('John Smith');
    expect(
      screen.getByRole('button', { name: /\+13145550111/ }),
    ).toBeInTheDocument();
  });

  it('falls back to a generic label when only a phone is present', () => {
    render(<OwnerCard lead={makeLead({ owner_name: null })} />);

    expect(screen.getByTestId('owner-name')).toHaveTextContent('Unknown owner');
    expect(
      screen.getByRole('button', { name: /\+13145550111/ }),
    ).toBeInTheDocument();
  });

  it('notes a missing phone when only the name is present', () => {
    render(<OwnerCard lead={makeLead({ owner_phone: null })} />);

    expect(screen.getByTestId('owner-name')).toHaveTextContent('John Smith');
    expect(screen.getByText('No phone number on file')).toBeInTheDocument();
  });

  it('shows the empty state when no owner contact exists', () => {
    render(<OwnerCard lead={makeLead({ owner_name: null, owner_phone: null })} />);

    expect(screen.getByTestId('owner-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('owner-name')).not.toBeInTheDocument();
  });
});
