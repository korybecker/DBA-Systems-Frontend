/**
 * frontend/src/components/presenters/MarketingWizard.test.tsx
 *
 * The Marketing create form is multi-step with typed parameter inputs — the old
 * single-page JSON textarea is gone. This pins the buyer-broadcast flow:
 * step navigation, required-field validation, and that the "Flier Details"
 * step serializes structured params (numbers coerced, empties dropped).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { MarketingWizard } from './MarketingWizard';

function renderWizard(onSave = vi.fn().mockResolvedValue(undefined)) {
  render(
    <MarketingWizard
      entry={null}
      defaultKind="buyer_broadcast"
      isSaving={false}
      saveError={null}
      onSave={onSave}
      onClose={vi.fn()}
    />,
  );
  return onSave;
}

describe('MarketingWizard — buyer broadcast', () => {
  it('walks the steps and serializes structured flier params', async () => {
    const onSave = renderWizard();

    // Step 1: Property & Market. No free-form JSON params control anywhere.
    expect(screen.getByText('Property & Market')).toBeTruthy();
    expect(screen.queryByTestId('marketing-params-input')).toBeNull();

    // Next -> Step 2: Flier Details.
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText('Offering')).toBeTruthy();
    expect(screen.getByTestId('marketing-param-asking_price')).toBeTruthy();

    // Advancing without the required asking price surfaces a field error.
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Asking price is required/i)).toBeTruthy();

    // Fill the required number + a text field, then advance.
    fireEvent.input(screen.getByTestId('marketing-param-asking_price'), { target: { value: '525000' } });
    fireEvent.input(screen.getByTestId('marketing-param-zoning_code'), { target: { value: 'RM15A' } });
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Attach the flier/i)).toBeTruthy();

    // Submit -> onSave receives the structured params.
    fireEvent.click(screen.getByTestId('marketing-wizard-submit'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const [payload, editingId, file] = onSave.mock.calls[0];
    expect(editingId).toBeNull();
    expect(file).toBeNull();
    expect(payload.kind).toBe('buyer_broadcast');
    expect(payload.params).toEqual({ asking_price: 525000, zoning_code: 'RM15A' });
  });

  it('returns to step 1 when going Back', async () => {
    renderWizard();
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText('Offering')).toBeTruthy();
    fireEvent.click(screen.getByText('Back'));
    expect(await screen.findByText('Property & Market')).toBeTruthy();
  });
});
