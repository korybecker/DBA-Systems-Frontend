/**
 * frontend/src/components/presenters/BuyerDialerQualificationPanel.test.tsx
 *
 * Task 1.1 compact in-call qualification form: saves compact payload without
 * queue/call mutation callbacks, opens the buyer profile in a new tab, and
 * keeps verification behind an explicit confirmed action.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { BuyerDialerQualificationPanel } from './BuyerDialerQualificationPanel';
import { buyerQualificationDraftFromBuyer } from './BuyerQualificationForm';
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

describe('BuyerDialerQualificationPanel', () => {
  it('renders the compact form with current status and a new-tab profile link', () => {
    const profile = buyerQualificationDraftFromBuyer(
      makeBuyer({
        qualification_status: 'contacted',
        purchasing_availability: 'unknown',
        investment_strategies: ['fix_and_flip'],
        qualification_notes: 'Left voicemail',
      }),
    );
    render(
      <BuyerDialerQualificationPanel
        buyerId="b-1"
        profile={profile}
        onSave={vi.fn(async () => {})}
        onVerify={vi.fn(async () => {})}
      />,
    );
    expect(screen.getByTestId('dialer-buyer-qualification')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-buyer-saved-status')).toHaveTextContent('Contacted');
    expect(screen.getByTestId('dialer-buyer-saved-availability')).toHaveTextContent('Unknown');
    const toggle = screen.getByTestId('dialer-buyer-qualification-toggle');
    expect(toggle).toHaveTextContent('Show');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('dialer-qualification-status')).toBeNull();
    expect(screen.queryByTestId('dialer-qualification-availability')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent('Hide');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('dialer-qualification-status')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-qualification-availability')).toBeInTheDocument();

    const link = screen.getByTestId('dialer-buyer-profile-link');
    expect(link).toHaveAttribute('href', '/buyers/b-1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('saves qualification changes compactly without requiring detailed fields', async () => {
    const onSave = vi.fn(async () => {});
    const profile = buyerQualificationDraftFromBuyer(makeBuyer());
    render(
      <BuyerDialerQualificationPanel
        buyerId="b-1"
        profile={profile}
        onSave={onSave}
        onVerify={vi.fn(async () => {})}
      />,
    );

    fireEvent.click(screen.getByTestId('dialer-buyer-qualification-toggle'));
    fireEvent.change(screen.getByTestId('dialer-qualification-status'), {
      target: { value: 'qualified' },
    });
    fireEvent.change(screen.getByTestId('dialer-qualification-availability'), {
      target: { value: 'temporarily_paused' },
    });
    fireEvent.click(screen.getByTestId('dialer-qualification-strategy-fix_and_flip'));
    fireEvent.click(screen.getByTestId('dialer-qualification-strategy-buy_and_hold'));
    fireEvent.input(screen.getByTestId('dialer-qualification-status-reason'), {
      target: { value: 'Traveling until February' },
    });
    fireEvent.click(screen.getByTestId('dialer-qualification-save'));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        qualification_status: 'qualified',
        purchasing_availability: 'temporarily_paused',
        investment_strategies: ['fix_and_flip', 'buy_and_hold'],
        status_reason: 'Traveling until February',
      }),
    );
    const payload = (onSave as any).mock.calls[0][0];
    expect(payload.funding_methods).toBeUndefined();
    expect(payload.proof_of_funds_status).toBeUndefined();
    expect(payload.typical_closing_timeframe).toBeUndefined();
    await screen.findByTestId('dialer-qualification-notice');
  });

  it('requires explicit confirmation before invoking verification', async () => {
    const onVerify = vi.fn(async () => {});
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <BuyerDialerQualificationPanel
        buyerId="b-1"
        profile={buyerQualificationDraftFromBuyer(makeBuyer())}
        onSave={vi.fn(async () => {})}
        onVerify={onVerify}
      />,
    );

    fireEvent.click(screen.getByTestId('dialer-buyer-qualification-toggle'));
    fireEvent.click(screen.getByTestId('dialer-qualification-verify'));
    expect(confirmSpy).toHaveBeenCalled();
    expect(onVerify).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByTestId('dialer-qualification-verify'));
    await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(1));
    confirmSpy.mockRestore();
  });

  it('shows validation errors returned by the save mutation', async () => {
    const onSave = vi.fn(async () => {
      throw new Error(
        JSON.stringify({ detail: { detail: 'Verification requires the explicit authorized verification action.' } }),
      );
    });
    render(
      <BuyerDialerQualificationPanel
        buyerId="b-1"
        profile={buyerQualificationDraftFromBuyer(makeBuyer())}
        onSave={onSave}
        onVerify={vi.fn(async () => {})}
      />,
    );
    fireEvent.click(screen.getByTestId('dialer-buyer-qualification-toggle'));
    fireEvent.click(screen.getByTestId('dialer-qualification-save'));
    expect(await screen.findByTestId('dialer-qualification-error')).toHaveTextContent(
      'Verification requires the explicit authorized verification action.',
    );
  });
});
