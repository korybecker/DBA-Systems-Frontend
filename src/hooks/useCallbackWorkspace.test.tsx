/**
 * frontend/src/hooks/useCallbackWorkspace.test.tsx
 *
 * Phase 2C callback workspace hook contract: lifecycle tab filters, summary
 * loading, authorized action delegation, and auto-advance after terminal work.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    apiListCallbacks: vi.fn(),
    apiGetCallbackSummary: vi.fn(),
    apiGetCallbackDetail: vi.fn(),
    apiGetCallbackTimeline: vi.fn(),
    apiGetCallFilterOptions: vi.fn(),
    apiGetContactPendingEvents: vi.fn(),
    apiClaimCallback: vi.fn(),
    apiResolveCallback: vi.fn(),
    apiDismissCallback: vi.fn(),
    apiListLegacyReview: vi.fn(),
  };
});

import {
  apiClaimCallback,
  apiDismissCallback,
  apiGetCallbackDetail,
  apiGetCallbackSummary,
  apiGetCallbackTimeline,
  apiGetCallFilterOptions,
  apiGetContactPendingEvents,
  apiListCallbacks,
  apiResolveCallback,
} from '../api/client';
import { authState, type OperatorProfile } from '../lib/auth';
import type { CallbackItem } from '../lib/calls';
import { useCallbackWorkspace } from './useCallbackWorkspace';

const listMock = vi.mocked(apiListCallbacks);
const summaryMock = vi.mocked(apiGetCallbackSummary);
const detailMock = vi.mocked(apiGetCallbackDetail);
const timelineMock = vi.mocked(apiGetCallbackTimeline);
const filterMock = vi.mocked(apiGetCallFilterOptions);
const pendingEventsMock = vi.mocked(apiGetContactPendingEvents);
const claimMock = vi.mocked(apiClaimCallback);
const resolveMock = vi.mocked(apiResolveCallback);
const dismissMock = vi.mocked(apiDismissCallback);

const profile: OperatorProfile = {
  username: 'rep',
  id: 'op-1',
  email: null,
  first_name: 'Rita',
  last_name: 'Rep',
  role: 'employee',
  manager_id: null,
  manager_name: null,
  prospect_dialer_access: true,
  agent_dialer_access: true,
  buyer_dialer_access: true,
  receives_inbound_calls: true,
  organization: { id: 'org-1', name: 'Org', is_approved: true },
};

function item(id: string, overrides: Partial<CallbackItem> = {}): CallbackItem {
  return {
    id,
    state: 'needs_callback',
    origin: 'missed_inbound_call',
    phone_key: '6155559001',
    contact_phone: '(615) 555-9001',
    contact_type: 'lead',
    contact_type_label: 'Seller',
    contact_id: 'lead-1',
    contact_name: 'Seller One',
    context_key: 'lead:lead-1',
    source_count: 1,
    first_source_at: '2026-12-01T10:00:00Z',
    last_source_at: '2026-12-01T10:00:00Z',
    first_required_attention_at: '2026-12-01T10:00:00Z',
    last_activity_at: '2026-12-01T10:00:00Z',
    attempt_count: 0,
    last_attempt_at: null,
    assigned_operator_id: 'op-1',
    assigned_operator_name: 'Rita Rep',
    relationship_owner_id: 'op-1',
    relationship_owner_name: 'Rita Rep',
    relationship_status: null,
    scheduled_for: null,
    is_overdue: false,
    permissions: {
      can_call: true,
      can_claim: false,
      can_assign: true,
      can_release: true,
      can_schedule: true,
      can_note: true,
      can_associate: true,
      can_create_contact: true,
      can_classify: true,
      can_resolve: true,
      can_dismiss: true,
      can_reopen: false,
      can_view_history: true,
    },
    ...overrides,
  } as CallbackItem;
}

beforeEach(() => {
  vi.clearAllMocks();
  authState.value = {
    isAuthenticated: true,
    token: 'token',
    username: 'rep',
    profile,
  };
  listMock.mockResolvedValue({ items: [item('cb-1'), item('cb-2')], total: 2, page: 1, per_page: 25, pages: 1 });
  summaryMock.mockResolvedValue({
    badge: 2, personal: 2, unassigned: 0, scheduled: 0, overdue: 0,
    restricted: 0, needs_callback: 2, actionable: 2, open_total: 2,
  });
  detailMock.mockImplementation(async (id: string) => ({
    obligation: item(id),
    calls: [],
    notes: [],
    candidates: [],
  }));
  timelineMock.mockResolvedValue({ sources: [], events: [], notes: [], merged_obligation_ids: [] });
  filterMock.mockResolvedValue({ operators: [], campaigns: [], markets: [], contact_types: [], outcomes: [], resolution_statuses: [], relationship_statuses: [], directions: ['inbound', 'outbound'] } as any);
  pendingEventsMock.mockResolvedValue([]);
  claimMock.mockResolvedValue({ obligation: item('cb-1'), calls: [], notes: [], candidates: [] });
  resolveMock.mockResolvedValue({ obligation: item('cb-1', { state: 'resolved' }), calls: [], notes: [], candidates: [] });
  dismissMock.mockResolvedValue({ obligation: item('cb-1', { state: 'dismissed' }), calls: [], notes: [], candidates: [] });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useCallbackWorkspace', () => {
  it('loads actionable Needs Callback list and filters without future/restricted work', async () => {
    const { result } = renderHook(() => useCallbackWorkspace());
    await waitFor(() => expect(listMock).toHaveBeenCalled());
    expect(listMock.mock.calls[0][0]).toMatchObject({
      state: 'needs_callback',
      restricted: 'false',
      responsibility: 'all',
      page: 1,
    });
    await waitFor(() => expect(result.current.summary?.badge).toBe(2));
    expect(result.current.data?.items).toHaveLength(2);
  });

  it('switches lifecycle tabs and maps backend filters', async () => {
    const { result } = renderHook(() => useCallbackWorkspace());
    await waitFor(() => expect(listMock).toHaveBeenCalled());
    act(() => result.current.setTab('overdue'));
    await waitFor(() => expect(listMock.mock.calls.some((call) => call[0]?.state === 'overdue')).toBe(true));
    act(() => result.current.setTab('restricted'));
    await waitFor(() => expect(listMock.mock.calls.some((call) => call[0]?.restricted === 'true')).toBe(true));
    act(() => result.current.setContactType('agent'));
    await waitFor(() => expect(listMock.mock.calls.some((call) => call[0]?.contact_type === 'agent')).toBe(true));
  });

  it('summary cards request actionable combined needs-callback + overdue queues', async () => {
    const { result } = renderHook(() => useCallbackWorkspace());
    await waitFor(() => expect(listMock).toHaveBeenCalled());
    act(() => result.current.focusCard('mine'));
    await waitFor(() => {
      expect(listMock.mock.calls.some((call) =>
        call[0]?.state === 'actionable' && call[0]?.responsibility === 'assigned_to_me' && call[0]?.restricted === 'false'
      )).toBe(true);
    });
    act(() => result.current.focusCard('unassigned'));
    await waitFor(() => {
      expect(listMock.mock.calls.some((call) =>
        call[0]?.state === 'actionable' && call[0]?.responsibility === 'unassigned'
      )).toBe(true);
    });
  });

  it('claims a callback and auto-advances after resolving a terminal row', async () => {
    const { result } = renderHook(() => useCallbackWorkspace());
    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    await act(async () => {
      await result.current.claim(result.current.data!.items[0]);
    });
    expect(claimMock).toHaveBeenCalledWith('cb-1');

    act(() => result.current.selectObligation('cb-1'));
    await waitFor(() => expect(result.current.detail?.obligation.id).toBe('cb-1'));
    await act(async () => {
      await result.current.resolve(result.current.data!.items[0], {
        channel: 'manual',
        reason: 'Done',
        successful_contact: true,
      });
    });
    expect(resolveMock).toHaveBeenCalledWith('cb-1', expect.objectContaining({
      channel: 'manual',
      successful_contact: true,
    }));
    await waitFor(() => expect(result.current.selectedId).toBe('cb-2'));
  });

  it('loads compatible pending events when Schedule modal opens for a known contact', async () => {
    const { result } = renderHook(() => useCallbackWorkspace());
    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    act(() => {
      result.current.openModal({
        type: 'schedule',
        item: result.current.data!.items[0],
        reschedule: false,
        successfulContact: false,
      });
    });
    await waitFor(() => expect(pendingEventsMock).toHaveBeenCalledWith('lead', 'lead-1'));
  });
});
