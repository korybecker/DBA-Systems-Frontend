/**
 * frontend/src/components/presenters/LeadImportPresenter.test.tsx
 *
 * Bulk CSV import presenter: the buyer-list toggle, the Buyers-page buyer
 * import mode (locked flag + Propwire Buyer default), and success routing.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

import { LeadImportPresenter } from './LeadImportPresenter';

function renderPresenter(overrides: Partial<Parameters<typeof LeadImportPresenter>[0]> = {}) {
  const props = {
    listName: 'Propwire Buyers',
    isBuyerList: false,
    isBuyerMode: false,
    sourceOptions: ['Propwire', 'Other'] as readonly string[],
    defaultSource: '',
    fileName: 'buyers.csv',
    parsedColumns: [{ name: 'Buyer First Name', sample: 'MOHAMMED' }],
    parsedRowCount: 1,
    isImporting: false,
    importResult: null,
    error: null,
    backHref: '/prospects',
    backLabel: 'Back to Prospects',
    onListNameChange: vi.fn(),
    onBuyerListChange: vi.fn(),
    onDefaultSourceChange: vi.fn(),
    onFileSelect: vi.fn(),
    onImport: vi.fn(),
    ...overrides,
  };
  render(<LeadImportPresenter {...props} />);
  return props;
}

describe('LeadImportPresenter buyer-list toggle', () => {
  it('renders an unchecked buyer-list toggle and reports changes', () => {
    const props = renderPresenter();

    const toggle = screen.getByTestId('buyer-list-toggle') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(false);

    fireEvent.click(toggle);
    expect(props.onBuyerListChange).toHaveBeenCalledWith(true);
  });

  it('reflects an already-selected buyer list', () => {
    renderPresenter({ isBuyerList: true });
    expect((screen.getByTestId('buyer-list-toggle') as HTMLInputElement).checked).toBe(true);
  });
});

describe('LeadImportPresenter buyer import mode', () => {
  it('locks the buyer flag and defaults to the Propwire Buyer source', () => {
    renderPresenter({
      isBuyerList: true,
      isBuyerMode: true,
      sourceOptions: ['Propwire', 'Propwire Buyer', 'Other'],
      defaultSource: 'Propwire Buyer',
      backHref: '/buyers',
      backLabel: 'Back to Buyers',
    });

    expect(screen.getByText('Bulk Buyer Import')).toBeInTheDocument();
    const toggle = screen.getByTestId('buyer-list-toggle') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(true);

    const source = screen.getByTestId('default-source') as HTMLSelectElement;
    expect(source.value).toBe('Propwire Buyer');
    expect(screen.getByText('Propwire Buyer')).toBeInTheDocument();
    expect(screen.getByText(/Propwire cash-buyer exports/i)).toBeInTheDocument();
  });

  it('links buyer import success to the Buyers page', () => {
    renderPresenter({
      isBuyerList: true,
      isBuyerMode: true,
      defaultSource: 'Propwire Buyer',
      importResult: { imported_count: 12 },
    });

    expect(screen.getByText(/Successfully imported 12 buyers/i)).toBeInTheDocument();
    const link = screen.getByText('open the Buyers page').closest('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/buyers');
  });

  it('renders created, enriched, duplicate and invalid buyer counts', () => {
    renderPresenter({
      isBuyerList: true,
      isBuyerMode: true,
      defaultSource: 'Propwire Buyer',
      importResult: {
        imported_count: 3,
        created_count: 3,
        enriched_count: 2,
        duplicate_count: 1,
        invalid_count: 4,
        skipped_count: 5,
      },
    });

    const counts = screen.getByTestId('import-counts').textContent ?? '';
    expect(counts).toContain('3 new buyers');
    expect(counts).toContain('2 enriched existing buyers');
    expect(counts).toContain('1 duplicates');
    expect(counts).toContain('4 invalid or skipped rows');
  });
});

describe('LeadImportPresenter investment market selection (Task 0.4)', () => {
  it('shows the optional investment-market picker only for buyer-list imports', () => {
    renderPresenter({ isBuyerList: true, isBuyerMode: true });
    expect(screen.getByTestId('investment-markets-picker')).toBeInTheDocument();
    expect(screen.getByTestId('investment-markets-empty').textContent).toContain(
      'unclassified',
    );
    expect(screen.getByTestId('add-investment-market')).toBeInTheDocument();
  });

  it('does not show the investment-market picker for seller lead imports', () => {
    renderPresenter({ isBuyerList: false, isBuyerMode: false });
    expect(screen.queryByTestId('investment-markets-picker')).toBeNull();
  });

  it('edits multiple markets and supports whole-state selection', () => {
    const onAddInvestmentMarket = vi.fn();
    const onUpdateInvestmentMarket = vi.fn();
    const onRemoveInvestmentMarket = vi.fn();
    renderPresenter({
      isBuyerList: true,
      isBuyerMode: true,
      investmentMarkets: [
        { city: 'Nashville', state: 'TN', entireState: false },
        { city: '', state: 'AL', entireState: true },
      ],
      onAddInvestmentMarket,
      onUpdateInvestmentMarket,
      onRemoveInvestmentMarket,
    });

    expect((screen.getByTestId('investment-market-city-0') as HTMLInputElement).value).toBe(
      'Nashville',
    );
    expect((screen.getByTestId('investment-market-all-1') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('investment-market-city-1') as HTMLInputElement).disabled).toBe(true);

    fireEvent.input(screen.getByTestId('investment-market-city-0'), {
      target: { value: 'Macon' },
    });
    expect(onUpdateInvestmentMarket).toHaveBeenCalledWith(0, { city: 'Macon' });
    fireEvent.click(screen.getByTestId('investment-market-remove-1'));
    expect(onRemoveInvestmentMarket).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByTestId('add-investment-market'));
    expect(onAddInvestmentMarket).toHaveBeenCalledTimes(1);
  });
});
