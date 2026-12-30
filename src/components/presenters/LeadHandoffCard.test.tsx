/**
 * frontend/src/components/presenters/LeadHandoffCard.test.tsx
 *
 * Phase 5C focused presenter coverage: explicit opportunity responsibility vs
 * relationship ownership, pending incoming handoff actions, and distinct
 * appointment/relationship messaging.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

const apiMocks = vi.hoisted(() => ({
  apiGetHandoffs: vi.fn(),
  apiGetEligibleHandoffRecipients: vi.fn(),
  apiGetLeadEvents: vi.fn(),
  apiCreateHandoff: vi.fn(),
  apiAcceptHandoff: vi.fn(),
  apiDeclineHandoff: vi.fn(),
  apiWithdrawHandoff: vi.fn(),
  apiReturnHandoff: vi.fn(),
  apiReassignHandoff: vi.fn(),
  apiSelfAssignOpportunity: vi.fn(),
  apiManagerAssignOpportunity: vi.fn(),
}));

vi.mock('../../api/client', () => apiMocks);

import { LeadHandoffCard } from './LeadHandoffCard';
import { authState } from '../../lib/auth';

const BASE_LEAD = {
  id: 'lead-1',
  address: '123 Test Ave',
  agent_id: 'agent-1',
  opportunity_owner_operator_id: 'op-setter',
  opportunity_owner_name: 'Setter Rep',
  assigned_representative_id: null,
  assigned_representative_name: null,
  agent_owner_name: 'Setter Rep',
} as any;

const PENDING_TO_ME = {
  id: 'handoff-1',
  organization_id: 'org-1',
  lead_id: 'lead-1',
  status: 'pending',
  from_operator_id: 'op-setter',
  to_operator_id: 'op-full',
  from_operator: { operator_id: 'op-setter', name: 'Setter Rep' },
  to_operator: { operator_id: 'op-full', name: 'Full-Cycle Rep' },
  appointment_id: 'evt-1',
  appointment_time: '2026-12-31T15:00:00+00:00',
  appointment_status: 'Pending',
  appointment_assignee: { operator_id: 'op-setter', name: 'Setter Rep' },
  appointment_pending: true,
  appointment_overdue: false,
  appointment_soon: false,
  transfer_relationship: false,
  request_note: 'Qualified listing',
  response_reason: null,
  manager_assignment: false,
  created_at: '2026-12-30T12:00:00+00:00',
  updated_at: '2026-12-30T12:00:00+00:00',
  closed_at: null,
  accepted_at: null,
  pending_age_hours: 2,
  time_sensitive: false,
  is_agent_originated: true,
  lead_address: '123 Test Ave',
  lead_agent_id: 'agent-1',
} as any;

describe('LeadHandoffCard (Phase 5C)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.value = {
      isAuthenticated: true,
      token: 't',
      username: 'full',
      profile: { id: 'op-full', role: 'employee', username: 'full' } as any,
    };
    apiMocks.apiGetLeadEvents.mockResolvedValue([]);
    apiMocks.apiGetEligibleHandoffRecipients.mockResolvedValue({ items: [] });
    apiMocks.apiAcceptHandoff.mockResolvedValue({ handoff: PENDING_TO_ME, history: [] });
  });

  it('labels opportunity responsibility and relationship owner distinctly for Direct-to-Agent', async () => {
    apiMocks.apiGetHandoffs.mockResolvedValue({
      items: [], total: 0, page: 1, per_page: 100, pages: 0,
    });
    render(<LeadHandoffCard lead={BASE_LEAD} />);
    expect(screen.getByTestId('lead-origin-type-badge')).toHaveTextContent('Direct-to-Agent');
    await waitFor(() => {
      expect(screen.getByTestId('lead-opportunity-responsible')).toHaveTextContent('Setter Rep');
      expect(screen.getByTestId('lead-relationship-owner')).toHaveTextContent('Setter Rep');
    });
  });

  it('renders a pending incoming appointment as proposed and accepts explicitly', async () => {
    apiMocks.apiGetHandoffs
      .mockResolvedValueOnce({ items: [PENDING_TO_ME], total: 1, page: 1, per_page: 100, pages: 1 })
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, per_page: 100, pages: 0 });
    render(<LeadHandoffCard lead={BASE_LEAD} />);
    await waitFor(() => expect(screen.getByTestId('lead-handoff-active-pending')).toBeTruthy());
    expect(screen.getByTestId('lead-handoff-appointment-context')).toHaveTextContent('Proposed incoming appointment');
    expect(screen.getByText(/Current responsible: Setter Rep/)).toBeTruthy();
    expect(screen.getByText(/Relationship ownership stays with its current owner/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('handoff-accept-btn'));
    await waitFor(() => expect(apiMocks.apiAcceptHandoff).toHaveBeenCalledWith('handoff-1'));
  });
});
