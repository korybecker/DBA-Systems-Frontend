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
