/**
 * frontend/src/components/presenters/BuyerFollowUpSurfaces.test.tsx
 *
 * Task 0.6 buyer follow-up surfaces: dashboard reminder opens the buyer
 * profile, calendar day modal renders buyer follow-ups with buyer metadata
 * and view-details navigation, and the calendar Add Event modal can create a
 * buyer follow-up.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { DashboardPresenter } from './DashboardPresenter';
import { DayLeadsModal } from './DayLeadsModal';
import { AddEventModal } from './AddEventModal';
import type { Buyer, CalendarDayItem } from '../../lib/types';

vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => ({
    isMuted: false,
    makeCall: vi.fn(),
    hangup: vi.fn(),
    toggleMute: vi.fn(),
    tagDisposition: vi.fn(),
    sendDTMF: vi.fn(),
    clearSentDigits: vi.fn(),
    sentDigits: [],
    status: 'ready',
  }),
}));

const buyerEvent: CalendarDayItem = {
  id: 'evt-buyer-1',
  event_time: '2026-12-21T10:00:00',
  status: 'Pending',
  lead_id: null,
  agent_id: null,
  buyer_id: 'buyer-1',
  address: null,
  kanban_stage: null,
  owner_name: null,
  owner_phone: null,
  owner_email: null,
  listed_price: null,
  lead_source: null,
  lead_notes: 'Call about financing',
  agent_name: null,
  agent_phone: null,
  agent_email: null,
  buyer_name: 'Jane Buyer',
  buyer_phone: '555-0100',
  buyer_email: 'jane@example.com',
  recurrence_id: null,
  recurrence_start: null,
  recurrence_weekdays: null,
  recurrence_times: null,
  recurrence_until: null,
  recurrence_canceled_at: null,
};

const dashboardData = {
  offers: {
    daily: { count: 0, target: 1, progress_percent: 0 },
    monthly: { count: 0, target: 1, progress_percent: 0 },
    yearly: { count: 0, target: 1, progress_percent: 0 },
  },
  contracts: {
    daily: { count: 0, target: 1, progress_percent: 0 },
    monthly: { count: 0, target: 1, progress_percent: 0 },
    yearly: { count: 0, target: 1, progress_percent: 0 },
  },
  reset_at: '2026-12-21T00:00:00Z',
};

describe('Buyer follow-up surfaces (Task 0.6)', () => {
  it('dashboard reminder shows the buyer and opens the buyer profile', () => {
    const onViewDetails = vi.fn();
    render(
      <DashboardPresenter
        data={dashboardData}
        error={null}
        isLoading={false}
        timeframe="daily"
        setTimeframe={() => {}}
        todaysFollowUps={[buyerEvent]}
        recentActivity={[]}
        activity={null}
        onViewDetails={onViewDetails}
      />,
    );

    expect(screen.getByText('Jane Buyer')).toBeInTheDocument();
    expect(screen.getByText('Buyer')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('dashboard-event-view-details-evt-buyer-1'));
    expect(onViewDetails).toHaveBeenCalledWith(buyerEvent);
  });

  it('calendar day modal renders a buyer follow-up and opens buyer details', () => {
    const onViewDetails = vi.fn();
    const onSendOffer = vi.fn();
    render(
      <DayLeadsModal
        date="2026-12-21"
        leads={[buyerEvent]}
        onClose={() => {}}
        onReschedule={() => {}}
        onDeleteEvent={() => {}}
        onSetEventStatus={() => {}}
        onSendOffer={onSendOffer}
        onViewDetails={onViewDetails}
      />,
    );

    expect(screen.getByTestId('event-buyer-badge-evt-buyer-1')).toHaveTextContent(
      'Buyer Follow-up',
    );
    expect(screen.getByText('555-0100')).toBeInTheDocument();
    expect(screen.getByText('"Call about financing"')).toBeInTheDocument();
    // Buyer events are not seller offers.
    expect(screen.queryByRole('button', { name: 'Send Offer' })).toBeNull();

    fireEvent.click(screen.getByTestId('event-view-details-evt-buyer-1'));
    expect(onViewDetails).toHaveBeenCalledWith(buyerEvent);
  });

  it('calendar Add Event modal can create a buyer follow-up', async () => {
    const buyer = {
      id: 'buyer-1',
      full_name: 'Jane Buyer',
      phone: '555-0100',
      email: 'jane@example.com',
    } as unknown as Buyer;
    const searchBuyers = vi.fn(async () => [buyer]);
    const onSubmit = vi.fn(async () => true);

    render(
      <AddEventModal
        isOpen
        date="2026-12-21"
        searchLeads={vi.fn(async () => [])}
        searchAgents={vi.fn(async () => [])}
        searchBuyers={searchBuyers}
        onClose={() => {}}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buyer Follow-up' }));
    const search = screen.getByTestId('add-event-buyer-search');
    fireEvent.input(search, { target: { value: 'Ja' } });

    const result = await screen.findByText('Jane Buyer', {}, { timeout: 2000 });
    fireEvent.mouseDown(result.closest('button')!);

    fireEvent.input(screen.getByTestId('add-event-time-input'), {
      target: { value: '14:15' },
    });
    fireEvent.input(screen.getByTestId('add-event-notes-textarea'), {
      target: { value: 'Buyer callback' },
    });
    fireEvent.click(screen.getByTestId('add-event-submit-btn'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        null,
        null,
        'buyer-1',
        '2026-12-21T14:15:00',
        'Buyer callback',
        null,
        null,
      ),
    );
  });
});
