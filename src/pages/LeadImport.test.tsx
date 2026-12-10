/**
 * frontend/src/pages/LeadImport.test.tsx
 *
 * Route-level wiring for the shared import page: `/import?mode=buyers` is the
 * Buyers-page entry point and must lock the import to buyer mode, while plain
 * `/import` stays the seller/prospect flow.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/preact';

import { LeadImport } from './LeadImport';

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('LeadImport route mode', () => {
  it('starts in locked buyer mode when launched from Buyers', () => {
    window.history.replaceState({}, '', '/import?mode=buyers');
    render(<LeadImport />);

    expect(screen.getByText('Bulk Buyer Import')).toBeInTheDocument();
    expect((screen.getByTestId('buyer-list-toggle') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('default-source') as HTMLSelectElement).value).toBe(
      'Propwire Buyer',
    );
  });

  it('keeps the generic seller/prospect flow on /import', () => {
    window.history.replaceState({}, '', '/import');
    render(<LeadImport />);

    expect(screen.getByText('Bulk Lead Import')).toBeInTheDocument();
    expect((screen.getByTestId('buyer-list-toggle') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByTestId('default-source') as HTMLSelectElement).value).toBe('');
  });
});
