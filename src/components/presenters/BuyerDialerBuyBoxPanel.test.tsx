/**
 * frontend/src/components/presenters/BuyerDialerBuyBoxPanel.test.tsx
 *
 * Task 1.2 compact buy box panel for the buyer power dialer: at-a-glance
 * active/inactive boxes, quick-add progressive form (essentials + collapsed
 * optional details, no ZIP/county/advanced fields), client validation,
 * deactivate/reactivate callbacks, loading/error/empty states.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { BuyerDialerBuyBoxPanel } from './BuyerDialerBuyBoxPanel';
import type { BuyerBuyBox, BuyerBuyBoxPayload } from '../../lib/types';

function makeBox(overrides: Partial<BuyerBuyBox> = {}): BuyerBuyBox {
  return {
    id: 'bb-a',
    organization_id: 'org-1',
    buyer_id: 'b-1',
    name: 'Nashville Fix & Flip',
    is_active: true,
    is_archived: false,
    archived_at: null,
    investment_strategy: 'fix_and_flip',
    coverage_scope: 'local',
    preferred_markets: [{ id: 'm-a', city: 'Nashville', state: 'TN' }],
    preferred_zip_codes: [],
    excluded_zip_codes: [],
    counties: [],
    min_acquisition_price: 150000,
    max_acquisition_price: 300000,
    min_arv: null,
    max_arv: null,
    max_renovation_budget: null,
    max_percent_of_arv: null,
    min_projected_profit: null,
    min_bedrooms: null,
    max_bedrooms: null,
    min_bathrooms: null,
    max_bathrooms: null,
    min_square_feet: null,
    max_square_feet: null,
    min_year_built: null,
    max_year_built: null,
    min_lot_size_sqft: null,
    max_lot_size_sqft: null,
    property_types: ['single_family'],
    renovation_severities: ['moderate', 'heavy'],
    occupancy_preferences: [],
    funding_preferences: [],
    additional_notes: null,
    last_confirmed_date: null,
    hard_requirements: ['geography', 'investment_strategy', 'acquisition_price', 'property_types'],
    preference_criteria: ['renovation_severity'],
    specified_criteria: [],
    created_at: '2026-12-20T12:00:00+00:00',
    updated_at: '2026-12-20T12:00:00+00:00',
    created_by_operator_id: 'op-1',
    created_by_username: 'rep@example.com',
    updated_by_operator_id: 'op-1',
    updated_by_username: 'rep@example.com',
    ...overrides,
  };
}

function makeProps(overrides: Record<string, unknown> = {}) {
  return {
    buyBoxes: [
      makeBox(),
      makeBox({
        id: 'bb-b',
        name: 'Macon Buy & Hold',
        is_active: false,
        investment_strategy: 'buy_and_hold',
        preferred_markets: [{ id: 'm-b', city: 'Macon', state: 'GA' }],
        min_acquisition_price: 40000,
        max_acquisition_price: 100000,
        renovation_severities: ['cosmetic'],
      }),
      makeBox({
        id: 'bb-archived',
        name: 'Archived Box',
        is_archived: true,
        is_active: false,
        archived_at: '2026-12-01T00:00:00+00:00',
      }),
    ],
    loading: false,
    error: null as string | null,
    isSaving: false,
    actionError: null as string | null,
    onClearActionError: vi.fn(),
    onCreate: vi.fn(async (_payload: BuyerBuyBoxPayload) => makeBox({ id: 'bb-new' })),
    onDeactivate: vi.fn(async (_boxId: string) => makeBox({ is_active: false })),
    onReactivate: vi.fn(async (_boxId: string) => makeBox({ is_active: true })),
    ...overrides,
  };
}

describe('BuyerDialerBuyBoxPanel', () => {
  it('lists non-archived boxes compactly with independent criteria and toggles', () => {
    render(<BuyerDialerBuyBoxPanel {...makeProps()} />);
    const active = screen.getByTestId('dialer-buy-box-bb-a');
    expect(active).toHaveTextContent('Nashville Fix & Flip');
    expect(active).toHaveTextContent('Active');
    expect(active).toHaveTextContent('Fix and flip');
    expect(active).toHaveTextContent('Nashville, TN');
    expect(active).toHaveTextContent('$150,000 - $300,000');
    expect(active).toHaveTextContent('Renovation: Moderate, Heavy');
    expect(active).toHaveTextContent('Types: Single-family');

    const inactive = screen.getByTestId('dialer-buy-box-bb-b');
    expect(inactive).toHaveTextContent('Macon Buy & Hold');
    expect(inactive).toHaveTextContent('Inactive');
    expect(inactive).toHaveTextContent('Macon, GA');
    expect(inactive).toHaveTextContent('$40,000 - $100,000');
    expect(inactive).toHaveTextContent('Renovation: Cosmetic');

    // Archived boxes never appear in the compact dialer surface.
    expect(screen.queryByTestId('dialer-buy-box-bb-archived')).not.toBeInTheDocument();
  });

  it('calls deactivate/reactivate for the clicked box', async () => {
    const props = makeProps();
    render(<BuyerDialerBuyBoxPanel {...props} />);
    fireEvent.click(screen.getByTestId('dialer-buy-box-toggle-bb-a'));
    await waitFor(() => expect(props.onDeactivate).toHaveBeenCalledWith('bb-a'));
    fireEvent.click(screen.getByTestId('dialer-buy-box-toggle-bb-b'));
    await waitFor(() => expect(props.onReactivate).toHaveBeenCalledWith('bb-b'));
  });

  it('quick-adds a buy box with essential criteria only and collapsed optional details', async () => {
    const onCreate = vi.fn(async (_payload: BuyerBuyBoxPayload) =>
      makeBox({ id: 'bb-new', name: 'Quick Macon' }));
    const props = makeProps({ onCreate });
    render(<BuyerDialerBuyBoxPanel {...props} />);

    // The compact form is closed until the caller opens it.
    expect(screen.queryByTestId('dialer-buy-box-quick-add-form')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('dialer-buy-box-open-quick-add'));
    expect(screen.getByTestId('dialer-buy-box-quick-add-form')).toBeInTheDocument();

    // Essential fields visible; profile-only advanced fields absent.
    expect(document.getElementById('dialer-buy-box-name')).toBeTruthy();
    expect(document.getElementById('dialer-buy-box-strategy')).toBeTruthy();
    expect(document.getElementById('dialer-buy-box-min_acquisition_price')).toBeTruthy();
    expect(document.getElementById('dialer-buy-box-max_acquisition_price')).toBeTruthy();
    expect(screen.getByLabelText('Single-family')).toBeTruthy();
    expect(screen.getByLabelText('Cosmetic')).toBeTruthy();
    expect(document.getElementById('dialer-buy-box-preferred-zips')).toBeNull();
    expect(document.getElementById('dialer-buy-box-counties')).toBeNull();
    expect(screen.queryByTestId('dialer-buy-box-advanced-details')).not.toBeInTheDocument();

    // Optional details stay behind a collapsed disclosure.
    const details = screen.getByTestId('buy-box-compact-details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(document.getElementById('dialer-buy-box-min_arv')).toBeTruthy();
    expect(document.getElementById('dialer-buy-box-notes')).toBeTruthy();

    // Validation runs before the API call.
    fireEvent.click(screen.getByTestId('dialer-buy-box-save'));
    expect(screen.getByTestId('dialer-buy-box-form-error')).toHaveTextContent(
      'Buy box name is required.',
    );
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.input(document.getElementById('dialer-buy-box-name') as HTMLInputElement, {
      target: { value: 'Quick Macon' },
    });
    fireEvent.change(document.getElementById('dialer-buy-box-strategy') as HTMLSelectElement, {
      target: { value: 'buy_and_hold' },
    });
    fireEvent.input(screen.getByLabelText('Preferred market 1 city'), {
      target: { value: 'Macon' },
    });
    fireEvent.input(screen.getByLabelText('Preferred market 1 state'), {
      target: { value: 'GA' },
    });
    fireEvent.input(document.getElementById('dialer-buy-box-min_acquisition_price') as HTMLInputElement, {
      target: { value: '40000' },
    });
    fireEvent.input(document.getElementById('dialer-buy-box-max_acquisition_price') as HTMLInputElement, {
      target: { value: '100000' },
    });
    fireEvent.click(screen.getByLabelText('Single-family'));
    fireEvent.click(screen.getByLabelText('Cosmetic'));
    fireEvent.click(screen.getByTestId('dialer-buy-box-save'));

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const payload = onCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      name: 'Quick Macon',
      investment_strategy: 'buy_and_hold',
      coverage_scope: 'local',
      preferred_markets: [{ city: 'Macon', state: 'GA' }],
      min_acquisition_price: 40000,
      max_acquisition_price: 100000,
      property_types: ['single_family'],
      renovation_severities: ['cosmetic'],
    });
    expect(payload.min_arv).toBeNull();
    expect(payload.max_renovation_budget).toBeNull();
    expect(payload.preferred_zip_codes).toEqual([]);
    expect(payload.hard_requirements).toEqual([
      'geography', 'investment_strategy', 'acquisition_price', 'property_types',
    ]);

    await waitFor(() =>
      expect(screen.queryByTestId('dialer-buy-box-quick-add-form')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('dialer-buy-box-notice')).toHaveTextContent('added');
  });

  it('shows a problem-detail error when creation fails and stays open', async () => {
    const onCreate = vi.fn(async () => {
      throw new Error(JSON.stringify({
        detail: { detail: 'Minimum ARV cannot exceed maximum ARV.' },
      }));
    });
    render(<BuyerDialerBuyBoxPanel {...makeProps({ onCreate })} />);
    fireEvent.click(screen.getByTestId('dialer-buy-box-open-quick-add'));
    fireEvent.input(document.getElementById('dialer-buy-box-name') as HTMLInputElement, {
      target: { value: 'Bad Box' },
    });
    fireEvent.click(screen.getByTestId('dialer-buy-box-save'));
    await waitFor(() =>
      expect(screen.getByTestId('dialer-buy-box-form-error')).toHaveTextContent(
        'Minimum ARV cannot exceed maximum ARV.',
      ),
    );
    expect(screen.getByTestId('dialer-buy-box-quick-add-form')).toBeInTheDocument();
  });

  it('renders empty, loading, error and action-error states', () => {
    const { rerender } = render(
      <BuyerDialerBuyBoxPanel {...makeProps({ buyBoxes: [], loading: true })} />,
    );
    expect(screen.getByText('Loading buy boxes...')).toBeInTheDocument();

    rerender(
      <BuyerDialerBuyBoxPanel
        {...makeProps({ buyBoxes: [], error: 'Network down', actionError: 'Conflict' })}
      />,
    );
    expect(screen.getByTestId('dialer-buy-box-list-error')).toHaveTextContent('Network down');
    expect(screen.getByTestId('dialer-buy-box-action-error')).toHaveTextContent('Conflict');
    expect(screen.getByTestId('dialer-buy-boxes-empty')).toHaveTextContent(
      'No buy boxes captured yet',
    );
  });
});
