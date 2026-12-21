/**
 * frontend/src/components/presenters/BuyerBuyBoxForm.test.tsx
 *
 * Progressive-disclosure buy box form (Task 1.2): essential criteria always
 * visible, optional/advanced criteria inside collapsed <details> panels,
 * compact dialer variant, controlled updates for markets, property types,
 * renovation severity, strategy and prices.
 */
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { BuyerBuyBoxForm } from './BuyerBuyBoxForm';
import {
  emptyBuyBoxDraft,
  type BuyBoxFormDraft,
} from '../../lib/buyBoxForm';

function Harness({
  initial,
  compact = false,
}: {
  initial?: BuyBoxFormDraft;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState<BuyBoxFormDraft>(initial ?? emptyBuyBoxDraft());
  return (
    <div>
      <BuyerBuyBoxForm draft={draft} onChange={setDraft} compact={compact} />
      <pre data-testid="draft-json">{JSON.stringify(draft)}</pre>
    </div>
  );
}

function currentDraft(): BuyBoxFormDraft {
  return JSON.parse(screen.getByTestId('draft-json').textContent || '{}');
}

describe('BuyerBuyBoxForm', () => {
  it('shows essential criteria immediately and collapses optional details', () => {
    render(<Harness />);
    const nameInput = document.getElementById('buy-box-name') as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    expect(document.getElementById('buy-box-strategy')).toBeTruthy();
    expect(document.getElementById('buy-box-coverage')).toBeTruthy();
    expect(document.getElementById('buy-box-min_acquisition_price')).toBeTruthy();
    expect(document.getElementById('buy-box-max_acquisition_price')).toBeTruthy();

    // All required property types and renovation severities are available.
    for (const label of [
      'Single-family', 'Duplex', 'Triplex', 'Fourplex', 'Multifamily',
      'Townhouse', 'Condominium', 'Manufactured home', 'Vacant land',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    // "Other" appears in property types and funding preferences.
    expect(screen.getAllByLabelText('Other').length).toBeGreaterThanOrEqual(2);
    for (const label of ['Turnkey', 'Cosmetic', 'Moderate', 'Heavy', 'Full gut', 'Teardown']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }

    const more = screen.getByTestId('buy-box-more-details') as HTMLDetailsElement;
    const advanced = screen.getByTestId('buy-box-advanced-details') as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(advanced.open).toBe(false);
    // Optional fields exist in the DOM but are disclosed only when expanded.
    expect(document.getElementById('buy-box-max_arv')).toBeTruthy();
    expect(document.getElementById('buy-box-max_renovation_budget')).toBeTruthy();
    expect(document.getElementById('buy-box-preferred-zips')).toBeTruthy();
    expect(document.getElementById('buy-box-counties')).toBeTruthy();
  });

  it('compact dialer variant hides advanced criteria and notes profile-only fields', () => {
    render(<Harness compact />);
    expect(screen.getByTestId('buy-box-compact-details')).toBeInTheDocument();
    expect(screen.queryByTestId('buy-box-more-details')).not.toBeInTheDocument();
    expect(screen.queryByTestId('buy-box-advanced-details')).not.toBeInTheDocument();
    expect(document.getElementById('buy-box-preferred-zips')).toBeNull();
    expect(document.getElementById('buy-box-counties')).toBeNull();
    expect(document.getElementById('buy-box-notes')).toBeTruthy();
    expect(screen.getByText(/ZIP codes, counties, occupancy\/funding preferences/)).toBeInTheDocument();
  });

  it('updates name, strategy, coverage, price range and preferred markets', () => {
    render(<Harness />);
    fireEvent.input(document.getElementById('buy-box-name') as HTMLInputElement, {
      target: { value: 'Nashville Fix & Flip' },
    });
    fireEvent.change(document.getElementById('buy-box-strategy') as HTMLSelectElement, {
      target: { value: 'fix_and_flip' },
    });
    fireEvent.change(document.getElementById('buy-box-coverage') as HTMLSelectElement, {
      target: { value: 'statewide' },
    });
    fireEvent.input(document.getElementById('buy-box-min_acquisition_price') as HTMLInputElement, {
      target: { value: '150000' },
    });
    fireEvent.input(document.getElementById('buy-box-max_acquisition_price') as HTMLInputElement, {
      target: { value: '300000' },
    });
    fireEvent.input(screen.getByLabelText('Preferred market 1 city'), {
      target: { value: 'Nashville' },
    });
    fireEvent.input(screen.getByLabelText('Preferred market 1 state'), {
      target: { value: 'tn' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add market/i }));
    fireEvent.input(screen.getByLabelText('Preferred market 2 state'), {
      target: { value: 'ky' },
    });

    const draft = currentDraft();
    expect(draft.name).toBe('Nashville Fix & Flip');
    expect(draft.investment_strategy).toBe('fix_and_flip');
    expect(draft.coverage_scope).toBe('statewide');
    expect(draft.min_acquisition_price).toBe('150000');
    expect(draft.max_acquisition_price).toBe('300000');
    expect(draft.preferred_markets).toEqual([
      { city: 'Nashville', state: 'TN' },
      { city: '', state: 'KY' },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Remove preferred market 2' }));
    expect(currentDraft().preferred_markets).toHaveLength(1);
  });

  it('toggles property types, renovation severities and hard requirements', () => {
    render(<Harness />);
    fireEvent.click(screen.getByLabelText('Single-family'));
    fireEvent.click(screen.getByLabelText('Duplex'));
    fireEvent.click(screen.getByLabelText('Moderate'));
    fireEvent.click(screen.getByLabelText('Heavy'));

    let draft = currentDraft();
    expect(draft.property_types).toEqual(['single_family', 'duplex']);
    expect(draft.renovation_severities).toEqual(['moderate', 'heavy']);

    fireEvent.click(screen.getByLabelText('Single-family'));
    draft = currentDraft();
    expect(draft.property_types).toEqual(['duplex']);

    // Hard requirement checkboxes live in the advanced disclosure.
    const hardGeo = screen.getByLabelText('Geography (markets, ZIPs, counties)') as HTMLInputElement;
    expect(hardGeo.checked).toBe(true);
    fireEvent.click(hardGeo);
    expect(currentDraft().hard_requirements).not.toContain('geography');
    const renovation = screen.getByLabelText('Renovation severity') as HTMLInputElement;
    fireEvent.click(renovation);
    expect(currentDraft().hard_requirements).toContain('renovation_severity');
  });

  it('updates optional ARV, notes, date, ZIPs, counties and active status', () => {
    render(<Harness />);
    fireEvent.input(document.getElementById('buy-box-min_arv') as HTMLInputElement, {
      target: { value: '250000' },
    });
    fireEvent.input(document.getElementById('buy-box-max_arv') as HTMLInputElement, {
      target: { value: '450000' },
    });
    fireEvent.input(document.getElementById('buy-box-max_renovation_budget') as HTMLInputElement, {
      target: { value: '75000' },
    });
    fireEvent.input(document.getElementById('buy-box-max_percent_of_arv') as HTMLInputElement, {
      target: { value: '72.5' },
    });
    fireEvent.input(document.getElementById('buy-box-last-confirmed') as HTMLInputElement, {
      target: { value: '2026-12-20' },
    });
    fireEvent.input(document.getElementById('buy-box-notes') as HTMLTextAreaElement, {
      target: { value: 'Off-market only' },
    });
    fireEvent.input(document.getElementById('buy-box-preferred-zips') as HTMLInputElement, {
      target: { value: '37201, 37203' },
    });
    fireEvent.input(document.getElementById('buy-box-excluded-zips') as HTMLInputElement, {
      target: { value: '37299' },
    });
    fireEvent.input(document.getElementById('buy-box-counties') as HTMLTextAreaElement, {
      target: { value: 'Davidson County, TN' },
    });
    fireEvent.click(screen.getByTestId('buy-box-active-toggle'));
    fireEvent.click(screen.getByLabelText('Vacant'));
    fireEvent.click(screen.getByLabelText('Cash'));

    const draft = currentDraft();
    expect(draft.min_arv).toBe('250000');
    expect(draft.max_arv).toBe('450000');
    expect(draft.max_renovation_budget).toBe('75000');
    expect(draft.max_percent_of_arv).toBe('72.5');
    expect(draft.last_confirmed_date).toBe('2026-12-20');
    expect(draft.additional_notes).toBe('Off-market only');
    expect(draft.preferred_zip_codes).toBe('37201, 37203');
    expect(draft.excluded_zip_codes).toBe('37299');
    expect(draft.counties).toBe('Davidson County, TN');
    expect(draft.is_active).toBe(false);
    expect(draft.occupancy_preferences).toEqual(['vacant']);
    expect(draft.funding_preferences).toEqual(['cash']);
  });
});
