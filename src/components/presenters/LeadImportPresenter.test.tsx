/**
 * frontend/src/components/presenters/LeadImportPresenter.test.tsx
 *
 * The buyer-list toggle: the batch import can flag the new campaign list as a
 * buyer list so the power dialer offers "Qualify to Buyer" for its members.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

import { LeadImportPresenter } from './LeadImportPresenter';

function renderPresenter(overrides: Partial<Parameters<typeof LeadImportPresenter>[0]> = {}) {
  const props = {
    listName: 'Propwire Buyers',
    isBuyerList: false,
    defaultSource: 'Propwire Buyer',
    fileName: 'buyers.csv',
    parsedColumns: [{ name: 'Buyer First Name', sample: 'MOHAMMED' }],
    parsedRowCount: 1,
    isImporting: false,
    importResult: null,
    error: null,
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

    fireEvent.click(toggle);
    expect(props.onBuyerListChange).toHaveBeenCalledWith(true);
  });

  it('reflects an already-selected buyer list', () => {
    renderPresenter({ isBuyerList: true });
    expect((screen.getByTestId('buyer-list-toggle') as HTMLInputElement).checked).toBe(true);
  });
});
