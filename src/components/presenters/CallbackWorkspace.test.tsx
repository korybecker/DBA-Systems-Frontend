/**
 * frontend/src/components/presenters/CallbackWorkspace.test.tsx
 *
 * Pure presenter checks for the Phase 2C callback workspace: restricted rows
 * hide prohibited call actions, primary row actions delegate to the hook, and
 * lifecycle sub-tabs are rendered.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/preact';
import { CallbackWorkspace } from './CallbackWorkspace';
import type { UseCallbackWorkspaceResult } from '../../hooks/useCallbackWorkspace';
import type { CallbackItem } from '../../lib/calls';

function makeItem(overrides: Partial<CallbackItem> = {}): CallbackItem {
  return {
    id: 'cb-1',
    state: 'needs_callback',
    origin: 'missed_inbound_call',
    phone_key: '6155559001',
    contact_phone: '(615) 555-9001',
    contact_type: 'lead',
    contact_type_label: 'Seller',
    contact_id: 'lead-1',
    contact_name: 'Seller One',
    context_key: 'lead:lead-1',
    source_count: 2,
    first_source_at: '2026-12-01T10:00:00Z',
    last_source_at: '2026-12-02T10:00:00Z',
    first_required_attention_at: '2026-12-01T10:00:00Z',
    last_activity_at: '2026-12-02T10:00:00Z',
    attempt_count: 0,
    last_attempt_at: null,
    assigned_operator_id: 'op-1',
    assigned_operator_name: 'Rita Rep',
    relationship_owner_id: 'op-1',
    relationship_owner_name: 'Rita Rep',
    relationship_status: 'Active',
    scheduled_for: null,
    is_overdue: false,
    is_restricted: false,
    restriction_reasons: [],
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

function makeWorkspace(items: CallbackItem[], overrides: Partial<UseCallbackWorkspaceResult> = {}): UseCallbackWorkspaceResult {
  return {
    tab: 'needs_callback',
    setTab: vi.fn(),
    responsibility: 'all',
    setResponsibility: vi.fn(),
    contactType: '',
    setContactType: vi.fn(),
    searchInput: '',
    setSearchInput: vi.fn(),
    page: 1,
    setPage: vi.fn(),
    perPage: 25,
    data: { items, total: items.length, page: 1, per_page: 25, pages: 1 },
    legacyData: null,
    isLoading: false,
    error: null,
    errorStatus: null,
    summary: {
      badge: 1, personal: 1, unassigned: 0, scheduled: 0, overdue: 0,
      restricted: 0, needs_callback: 1, actionable: 1, open_total: items.length,
    },
    refresh: vi.fn(),
    selectedId: null,
    selectObligation: vi.fn(),
    clearSelection: vi.fn(),
    detail: null,
    timeline: null,
    detailLoading: false,
    detailError: null,
    detailErrorStatus: null,
    modal: null,
    openModal: vi.fn(),
    closeModal: vi.fn(),
    openScheduleForObligation: vi.fn(),
    pendingScheduleEvents: [],
    scheduleEventsLoading: false,
    scheduleEventsError: null,
    actionBusy: false,
    actionError: null,
    actionSuccess: null,
    clearActionMessages: vi.fn(),
    operators: [],
    callBack: vi.fn(),
    claim: vi.fn(),
    assign: vi.fn(),
    release: vi.fn(),
    addNote: vi.fn(),
    schedule: vi.fn(),
    cancelSchedule: vi.fn(),
    resolve: vi.fn(),
    dismiss: vi.fn(),
    reopen: vi.fn(),
    associateContact: vi.fn(),
    createContact: vi.fn(),
    classify: vi.fn(),
    clearClassification: vi.fn(),
    reviewForwardedCall: vi.fn(),
    resolveLegacy: vi.fn(),
    ...overrides,
  };
}

describe('CallbackWorkspace', () => {
  it('renders primary row actions and delegates Call Back to the hook', () => {
    const item = makeItem();
    const ws = makeWorkspace([item]);
    const { getByTestId, queryByTestId } = render(<CallbackWorkspace workspace={ws} />);
    expect(getByTestId('callback-summary-cards').textContent).toContain('Personal actionable');
    fireEvent.click(getByTestId('callback-call-cb-1'));
    expect(ws.callBack).toHaveBeenCalledWith(item);
    expect(queryByTestId('callback-claim-cb-1')).toBeNull();
  });

  it('hides prohibited call actions for restricted callbacks', () => {
    const item = makeItem({
      is_restricted: true,
      restriction_reasons: ['eligibility:do_not_contact'],
      permissions: {
        ...makeItem().permissions!,
        can_call: false,
        can_claim: false,
        can_schedule: false,
        can_resolve: false,
        can_dismiss: true,
      },
    });
    const ws = makeWorkspace([item], { tab: 'restricted' });
    const { queryByTestId, getByText } = render(<CallbackWorkspace workspace={ws} />);
    expect(queryByTestId('callback-call-cb-1')).toBeNull();
    expect(queryByTestId('callback-schedule-cb-1')).toBeNull();
    expect(getByText('Contact Restricted')).toBeTruthy();
  });

  it('renders lifecycle tabs and switches via hook', () => {
    const ws = makeWorkspace([]);
    const { getByRole } = render(<CallbackWorkspace workspace={ws} />);
    fireEvent.click(getByRole('button', { name: 'Overdue' }));
    expect(ws.setTab).toHaveBeenCalledWith('overdue');
  });
});
