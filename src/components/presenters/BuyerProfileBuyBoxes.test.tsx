/**
 * frontend/src/components/presenters/BuyerProfileBuyBoxes.test.tsx
 *
 * Task 1.2 investor-profile buy box management: independent per-box cards
 * (never combined criteria), active/inactive/archived visibility, create via
 * progressive-disclosure modal, edit prefill, duplicate, deactivate /
 * reactivate, confirm-gated archive, audit activity and market attribution
 * precedence display.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { BuyerProfileBuyBoxes } from './BuyerProfileBuyBoxes';
import type {
  BuyerBuyBox,
  BuyerBuyBoxHistoryEntry,
  BuyerBuyBoxPayload,
  BuyerMarketAttribution,
} from '../../lib/types';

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
    preferred_zip_codes: ['37201'],
    excluded_zip_codes: ['37299'],
    counties: [],
    min_acquisition_price: 150000,
    max_acquisition_price: 300000,
    min_arv: null,
    max_arv: null,
    max_renovation_budget: 60000,
    max_percent_of_arv: 75,
    min_projected_profit: 30000,
    min_bedrooms: 2,
    max_bedrooms: 5,
    min_bathrooms: 1,
    max_bathrooms: 3,
    min_square_feet: 900,
    max_square_feet: 2500,
    min_year_built: 1950,
    max_year_built: 2010,
    min_lot_size_sqft: 4000,
    max_lot_size_sqft: 12000,
    property_types: ['single_family'],
    renovation_severities: ['moderate', 'heavy'],
    occupancy_preferences: [],
    funding_preferences: ['cash'],
    additional_notes: 'Prefers off-market sellers.',
    last_confirmed_date: '2026-12-20',
    hard_requirements: ['geography', 'investment_strategy', 'acquisition_price', 'property_types'],
    preference_criteria: [
      'arv', 'bedrooms', 'bathrooms', 'square_feet', 'year_built', 'lot_size',
      'renovation_budget', 'renovation_severity', 'funding', 'max_percent_of_arv',
      'min_projected_profit',
    ],
    specified_criteria: [],
    created_at: '2026-12-20T12:00:00+00:00',
    updated_at: '2026-12-20T13:00:00+00:00',
    created_by_operator_id: 'op-1',
    created_by_username: 'rep@example.com',
    updated_by_operator_id: 'op-2',
    updated_by_username: 'lead@example.com',
    ...overrides,
  };
}

const BOX_B: BuyerBuyBox = makeBox({
  id: 'bb-b',
  name: 'Macon Buy & Hold',
  is_active: false,
  investment_strategy: 'buy_and_hold',
  preferred_markets: [{ id: 'm-b', city: 'Macon', state: 'GA' }],
  preferred_zip_codes: [],
  excluded_zip_codes: [],
  min_acquisition_price: 40000,
  max_acquisition_price: 100000,
  max_renovation_budget: null,
  max_percent_of_arv: null,
  min_projected_profit: null,
  property_types: ['single_family', 'duplex'],
  renovation_severities: ['cosmetic'],
  funding_preferences: [],
  additional_notes: null,
  last_confirmed_date: null,
  specified_criteria: [],
});

const ATTRIBUTION: BuyerMarketAttribution = {
  buyer_id: 'b-1',
  source: 'manual_buy_box',
  nationwide: false,
  markets: [
    {
      city: 'Nashville', state: 'TN', provenance: 'manual_confirmation',
      buy_box_id: 'bb-a', buy_box_name: 'Nashville Fix & Flip',
    },
    {
      city: 'Macon', state: 'GA', provenance: 'manual_confirmation',
      buy_box_id: 'bb-b', buy_box_name: 'Macon Buy & Hold',
    },
  ],
  preferred_zip_codes: ['37201'],
  excluded_zip_codes: ['37299'],
  counties: [],
  existing_markets: [
    { id: 'm-legacy', city: 'Atlanta', state: 'GA', provenance: 'legacy_inference' },
  ],
  shadowed_inferred_markets: [
    { id: 'm-legacy', city: 'Atlanta', state: 'GA', provenance: 'legacy_inference' },
  ],
};

const HISTORY: BuyerBuyBoxHistoryEntry[] = [
  {
    id: 'h-1',
    buyer_id: 'b-1',
    buy_box_id: 'bb-a',
    actor_operator_id: 'op-2',
    actor_username: 'lead@example.com',
    actor_display_name: 'Lee Lead',
    action: 'updated',
    changes: { max_acquisition_price: { from: 300000, to: 325000 } },
    summary: 'Maximum acquisition price: 300000 → 325000',
    created_at: '2026-12-20T14:00:00+00:00',
  },
];

function makeProps(overrides: Record<string, unknown> = {}) {
  return {
    buyBoxes: [makeBox(), BOX_B],
    loading: false,
    error: null as string | null,
    isSaving: false,
    actionError: null as string | null,
    onClearActionError: vi.fn(),
    onCreate: vi.fn(async (_payload: BuyerBuyBoxPayload) => makeBox({ id: 'bb-new', name: 'New Box' })),
    onUpdate: vi.fn(async (_boxId: string, _payload: BuyerBuyBoxPayload) => makeBox()),
    onDuplicate: vi.fn(async (_boxId: string, _name?: string) =>
      makeBox({ id: 'bb-copy', name: 'Nashville Fix & Flip (copy)', is_active: false })),
    onDeactivate: vi.fn(async (_boxId: string) => makeBox({ is_active: false })),
    onReactivate: vi.fn(async (_boxId: string) => makeBox({ is_active: true })),
    onArchive: vi.fn(async (_boxId: string) =>
      makeBox({ is_archived: true, is_active: false, archived_at: '2026-12-21T00:00:00+00:00' })),
    marketAttribution: ATTRIBUTION as BuyerMarketAttribution | null,
    marketAttributionLoading: false,
    history: HISTORY,
    historyLoading: false,
    ...overrides,
  };
}

describe('BuyerProfileBuyBoxes', () => {
  it('renders each buy box independently with its own criteria and hard/preference split', () => {
    render(<BuyerProfileBuyBoxes {...makeProps()} />);
    const cardA = screen.getByTestId('buy-box-card-bb-a');
    const cardB = screen.getByTestId('buy-box-card-bb-b');

    expect(cardA).toHaveTextContent('Nashville Fix & Flip');
    expect(cardA).toHaveTextContent('Fix and flip');
    expect(cardA).toHaveTextContent('Nashville, TN');
    expect(cardA).toHaveTextContent('$150,000 - $300,000');
    expect(cardA).toHaveTextContent('Moderate, Heavy');
    expect(cardA).not.toHaveTextContent('Macon, GA');
    expect(cardA).not.toHaveTextContent('$40,000 - $100,000');

    expect(cardB).toHaveTextContent('Macon Buy & Hold');
    expect(cardB).toHaveTextContent('Buy and hold');
    expect(cardB).toHaveTextContent('Macon, GA');
    expect(cardB).toHaveTextContent('$40,000 - $100,000');
    expect(cardB).toHaveTextContent('Cosmetic');
    expect(cardB).not.toHaveTextContent('$150,000 - $300,000');
    expect(cardB).not.toHaveTextContent('Nashville, TN');

    // Hard requirements vs preferences are both visible.
    expect(cardA).toHaveTextContent('Hard requirements:');
    expect(cardA).toHaveTextContent('Geography (markets, ZIPs, counties)');
    expect(cardA).toHaveTextContent('Preferences:');
    expect(cardA).toHaveTextContent('Renovation severity');
    expect(cardA).toHaveTextContent('Excluded ZIP codes are always hard exclusions.');

    // Audit attribution shown per box.
    expect(cardA).toHaveTextContent('rep@example.com');
    expect(cardA).toHaveTextContent('lead@example.com');
    expect(screen.getByTestId('buy-box-activity')).toHaveTextContent('Lee Lead');
    expect(screen.getByTestId('buy-box-activity')).toHaveTextContent(
      'Maximum acquisition price: 300000 → 325000',
    );
  });

  it('shows market attribution precedence and shadowed inferred data', () => {
    render(<BuyerProfileBuyBoxes {...makeProps()} />);
    const attribution = screen.getByTestId('buy-box-market-attribution');
    expect(attribution).toHaveTextContent('Manual buy boxes (highest precedence)');
    expect(attribution).toHaveTextContent('Nashville, TN - Nashville Fix & Flip');
    expect(attribution).toHaveTextContent('Macon, GA - Macon Buy & Hold');
    expect(attribution).toHaveTextContent('Preferred ZIPs: 37201');
    expect(attribution).toHaveTextContent('Excluded ZIPs: 37299');
    expect(screen.getByTestId('buy-box-shadowed-inferred')).toHaveTextContent(
      'Atlanta, GA (legacy_inference)',
    );
  });

  it('hides archived boxes by default and reveals them via the archived toggle', () => {
    const archived = makeBox({
      id: 'bb-old',
      name: 'Old Archived Box',
      is_archived: true,
      is_active: false,
      archived_at: '2026-12-01T00:00:00+00:00',
    });
    render(<BuyerProfileBuyBoxes {...makeProps({ buyBoxes: [makeBox(), archived] })} />);
    expect(screen.getByTestId('buy-box-card-bb-a')).toBeInTheDocument();
    expect(screen.queryByTestId('buy-box-card-bb-old')).not.toBeInTheDocument();
    expect(screen.getByTestId('buy-box-show-archived')).not.toBeChecked();

    fireEvent.click(screen.getByTestId('buy-box-show-archived'));
    const archivedCard = screen.getByTestId('buy-box-card-bb-old');
    expect(archivedCard).toHaveTextContent('Archived');
    expect(archivedCard).toHaveTextContent('read-only historical record');
    // Archived boxes cannot be edited/reactivated in place, but can be duplicated.
    expect(screen.queryByTestId('buy-box-edit-bb-old')).not.toBeInTheDocument();
    expect(screen.queryByTestId('buy-box-reactivate-bb-old')).not.toBeInTheDocument();
    expect(screen.getByTestId('buy-box-duplicate-bb-old')).toBeInTheDocument();
  });

  it('creates a buy box with essential-only criteria through progressive disclosure', async () => {
    const onCreate = vi.fn(async (_payload: BuyerBuyBoxPayload) =>
      makeBox({ id: 'bb-new', name: 'Quick Box' }));
    render(<BuyerProfileBuyBoxes {...makeProps({ onCreate })} />);
    fireEvent.click(screen.getByRole('button', { name: /New buy box/i }));
    expect(screen.getByTestId('buy-box-editor-modal')).toBeInTheDocument();

    // Saving with no name shows a friendly client-side error.
    fireEvent.click(screen.getByTestId('buy-box-save'));
    expect(screen.getByTestId('buy-box-form-error')).toHaveTextContent('Buy box name is required.');
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.input(document.getElementById('profile-buy-box-name') as HTMLInputElement, {
      target: { value: 'Quick Box' },
    });
    fireEvent.change(document.getElementById('profile-buy-box-strategy') as HTMLSelectElement, {
      target: { value: 'fix_and_flip' },
    });
    fireEvent.input(screen.getByLabelText('Preferred market 1 city'), {
      target: { value: 'Macon' },
    });
    fireEvent.input(screen.getByLabelText('Preferred market 1 state'), {
      target: { value: 'GA' },
    });
    fireEvent.input(document.getElementById('profile-buy-box-min_acquisition_price') as HTMLInputElement, {
      target: { value: '40000' },
    });
    fireEvent.input(document.getElementById('profile-buy-box-max_acquisition_price') as HTMLInputElement, {
      target: { value: '100000' },
    });
    fireEvent.click(screen.getByLabelText('Single-family'));
    fireEvent.click(screen.getByLabelText('Cosmetic'));
    fireEvent.click(screen.getByTestId('buy-box-save'));

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const payload = onCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      name: 'Quick Box',
      investment_strategy: 'fix_and_flip',
      coverage_scope: 'local',
      preferred_markets: [{ city: 'Macon', state: 'GA' }],
      min_acquisition_price: 40000,
      max_acquisition_price: 100000,
      property_types: ['single_family'],
      renovation_severities: ['cosmetic'],
      hard_requirements: ['geography', 'investment_strategy', 'acquisition_price', 'property_types'],
    });
    // Optional details were left unspecified (null / []), not defaulted.
    expect(payload.min_arv).toBeNull();
    expect(payload.max_renovation_budget).toBeNull();
    expect(payload.preferred_zip_codes).toEqual([]);
    await waitFor(() =>
      expect(screen.queryByTestId('buy-box-editor-modal')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('buy-box-notice')).toHaveTextContent('created');
  });

  it('validates min/max client-side before calling the API', () => {
    const onCreate = vi.fn(async () => makeBox());
    render(<BuyerProfileBuyBoxes {...makeProps({ onCreate })} />);
    fireEvent.click(screen.getByRole('button', { name: /New buy box/i }));
    fireEvent.input(document.getElementById('profile-buy-box-name') as HTMLInputElement, {
      target: { value: 'Bad Range' },
    });
    fireEvent.input(document.getElementById('profile-buy-box-min_acquisition_price') as HTMLInputElement, {
      target: { value: '300000' },
    });
    fireEvent.input(document.getElementById('profile-buy-box-max_acquisition_price') as HTMLInputElement, {
      target: { value: '150000' },
    });
    fireEvent.click(screen.getByTestId('buy-box-save'));
    expect(screen.getByTestId('buy-box-form-error')).toHaveTextContent(
      'Minimum acquisition price cannot exceed maximum acquisition price.',
    );
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('edits an existing buy box with prefilled criteria and sends the update', async () => {
    const onUpdate = vi.fn(async (_boxId: string, _payload: BuyerBuyBoxPayload) =>
      makeBox({ max_acquisition_price: 325000 }));
    render(<BuyerProfileBuyBoxes {...makeProps({ onUpdate })} />);
    fireEvent.click(screen.getByTestId('buy-box-edit-bb-b'));
    expect(screen.getByTestId('buy-box-editor-modal')).toHaveTextContent('Edit buy box: Macon Buy & Hold');
    const nameInput = document.getElementById('profile-buy-box-name') as HTMLInputElement;
    expect(nameInput.value).toBe('Macon Buy & Hold');
    expect(
      (document.getElementById('profile-buy-box-min_acquisition_price') as HTMLInputElement).value,
    ).toBe('40000');
    expect(
      (document.getElementById('profile-buy-box-max_acquisition_price') as HTMLInputElement).value,
    ).toBe('100000');
    expect((screen.getByLabelText('Cosmetic') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Moderate') as HTMLInputElement).checked).toBe(false);

    fireEvent.input(document.getElementById('profile-buy-box-max_acquisition_price') as HTMLInputElement, {
      target: { value: '120000' },
    });
    fireEvent.click(screen.getByLabelText('Moderate'));
    fireEvent.click(screen.getByTestId('buy-box-save'));

    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(onUpdate.mock.calls[0][0]).toBe('bb-b');
    expect(onUpdate.mock.calls[0][1]).toMatchObject({
      name: 'Macon Buy & Hold',
      investment_strategy: 'buy_and_hold',
      preferred_markets: [{ city: 'Macon', state: 'GA' }],
      min_acquisition_price: 40000,
      max_acquisition_price: 120000,
      property_types: ['single_family', 'duplex'],
      renovation_severities: ['cosmetic', 'moderate'],
    });
  });

  it('duplicates, deactivates, reactivates and confirms archive actions', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const props = makeProps();
    render(<BuyerProfileBuyBoxes {...props} />);

    fireEvent.click(screen.getByTestId('buy-box-duplicate-bb-a'));
    await waitFor(() => expect(props.onDuplicate).toHaveBeenCalledWith('bb-a'));
    await waitFor(() =>
      expect(screen.getByTestId('buy-box-notice')).toHaveTextContent('inactive'),
    );

    fireEvent.click(screen.getByTestId('buy-box-deactivate-bb-a'));
    await waitFor(() => expect(props.onDeactivate).toHaveBeenCalledWith('bb-a'));

    fireEvent.click(screen.getByTestId('buy-box-reactivate-bb-b'));
    await waitFor(() => expect(props.onReactivate).toHaveBeenCalledWith('bb-b'));

    fireEvent.click(screen.getByTestId('buy-box-archive-bb-a'));
    await waitFor(() => expect(props.onArchive).toHaveBeenCalledWith('bb-a'));
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringContaining('excluded from active matching'),
    );

    // Declining the confirm does not archive.
    confirmSpy.mockReturnValue(false);
    fireEvent.click(screen.getByTestId('buy-box-archive-bb-b'));
    expect(props.onArchive).toHaveBeenCalledTimes(1);
    confirmSpy.mockRestore();
  });

  it('shows loading, error and empty states', () => {
    const { rerender } = render(
      <BuyerProfileBuyBoxes {...makeProps({ loading: true, buyBoxes: [] })} />,
    );
    expect(screen.getByTestId('buy-boxes-loading')).toBeInTheDocument();

    rerender(
      <BuyerProfileBuyBoxes {...makeProps({ buyBoxes: [], error: 'Failed to load buy boxes' })} />,
    );
    expect(screen.getByTestId('buy-box-list-error')).toHaveTextContent('Failed to load buy boxes');
    expect(screen.getByTestId('buy-boxes-empty')).toHaveTextContent('No buy boxes yet.');

    rerender(<BuyerProfileBuyBoxes {...makeProps({ buyBoxes: [], actionError: 'Conflict' })} />);
    expect(screen.getByTestId('buy-box-action-error')).toHaveTextContent('Conflict');
  });
});
