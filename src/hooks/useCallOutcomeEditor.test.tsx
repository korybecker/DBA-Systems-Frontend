/**
 * frontend/src/hooks/useCallOutcomeEditor.test.tsx
 *
 * Phase 2D correction-workflow regression tests: DNC requires explicit
 * confirmation and submits the Do Not Contact action atomically; Requested
 * Callback correction passes optional schedule/assignee fields; corrections
 * reuse a stable idempotency key.
 */

import { act, renderHook, waitFor } from '@testing-library/preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallItem } from '../lib/calls';

const mocks = vi.hoisted(() => ({
  apiCorrectPostCallOutcome: vi.fn(),
  apiGetPostCallContext: vi.fn(),
  notifyPostCallChanged: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiCorrectPostCallOutcome: mocks.apiCorrectPostCallOutcome,
  apiGetPostCallContext: mocks.apiGetPostCallContext,
}));

vi.mock('../lib/postCallQueue', () => ({
  notifyPostCallChanged: mocks.notifyPostCallChanged,
}));

vi.mock('./useOrgOperators', () => ({
  useOrgOperators: () => ({
    operators: [
      { id: 'op-a', username: 'rep-a', display_name: 'Rep A' },
      { id: 'op-b', username: 'rep-b', display_name: 'Rep B' },
    ],
    isLoadingOperators: false,
    operatorsError: null,
  }),
}));

import { useCallOutcomeEditor } from './useCallOutcomeEditor';

function makeCall(overrides: Partial<CallItem> = {}): CallItem {
  return {
    id: 'call-1',
    call_sid: 'CA-1',
    direction: 'outbound',
    direction_label: 'Outbound',
    contact_type: 'buyer',
    contact_id: 'buyer-1',
    contact_name: 'Buyer One',
    contact_phone: '(615) 555-0100',
    contact_phone_key: '6155550100',
    relationship_status: 'Active',
    relationship_owner_id: 'op-a',
    relationship_owner_name: 'Rep A',
    campaign_name: null,
    list_id: null,
    list_name: null,
    result_code: 'productive_conversation',
    result_label: 'Productive Conversation',
    is_answered: true,
    meaningful_interaction: true,
    open_obligation_state: null,
    open_obligation_id: null,
    created_at: '2026-12-27T00:00:00+00:00',
    duration: 60,
    recording_sid: null,
    notes_preview: null,
    business_outcome: 'productive_conversation',
    business_outcome_label: 'Productive Conversation',
    ...overrides,
  } as CallItem;
}

const contextFixture = {
  call_id: 'call-1',
  call_sid: 'CA-1',
  direction: 'outbound',
  call_context: 'direct',
  contact_type: 'buyer',
  contact_id: 'buyer-1',
  contact_name: 'Buyer One',
  contact_phone: '(615) 555-0100',
  contact_phone_key: '6155550100',
  relationship_status: 'Active',
  relationship_owner_id: 'op-a',
  relationship_owner_name: 'Rep A',
  is_unknown: false,
  lead_kanban_stage: null,
  lead_assigned_representative_id: null,
  business_outcome: 'productive_conversation',
  business_outcome_source: 'employee',
  outcome_state: 'recorded',
  outcome_recorded_at: '2026-12-27T00:00:00+00:00',
  outcome_recorded_by_operator_id: 'op-a',
  can_record_outcome: false,
  can_correct_outcome: true,
  meaningful_interaction: true,
  open_obligation: null,
  candidates: [],
  allowed_outcomes: [],
  guidance: {},
};

beforeEach(() => {
  mocks.apiCorrectPostCallOutcome.mockReset();
  mocks.apiGetPostCallContext.mockReset();
  mocks.notifyPostCallChanged.mockReset();
  mocks.apiGetPostCallContext.mockResolvedValue(contextFixture);
  mocks.apiCorrectPostCallOutcome.mockResolvedValue({
    call_id: 'call-1',
    call_sid: 'CA-1',
    previous_outcome: 'productive_conversation',
    business_outcome: 'do_not_contact',
    business_outcome_label: 'Do Not Contact',
    business_outcome_source: 'employee',
    outcome_state: 'recorded',
    outcome_recorded_at: '2026-12-27T01:00:00+00:00',
    outcome_recorded_by_operator_id: 'op-a',
    meaningful_interaction: false,
    meaningful_interaction_id: null,
    meaningful_created: false,
    idempotent_replay: false,
    actions: { suppression_id: 'sup-1', dismissed_obligation_ids: ['ob-1'] },
  });
});

describe('useCallOutcomeEditor corrections', () => {
  it('requires explicit DNC confirmation and submits the confirmed Do Not Contact action', async () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useCallOutcomeEditor(onChanged));

    act(() => result.current.openCorrect(makeCall()));
    await waitFor(() => expect(result.current.context).not.toBeNull());

    act(() => result.current.setCorrectionOutcome('do_not_contact'));
    act(() => result.current.setCorrectionReason('Buyer asked to stop contact'));

    // Blocked until the explicit consequence confirmation is checked.
    expect(result.current.canSubmitCorrection).toBe(false);
    await act(async () => {
      await result.current.submitCorrection();
    });
    expect(mocks.apiCorrectPostCallOutcome).not.toHaveBeenCalled();

    act(() => result.current.setCorrectionDncConfirmed(true));
    act(() => result.current.setCorrectionDncReason('Asked to stop calling'));
    expect(result.current.canSubmitCorrection).toBe(true);

    await act(async () => {
      await result.current.submitCorrection();
    });
    await waitFor(() => expect(mocks.apiCorrectPostCallOutcome).toHaveBeenCalledTimes(1));

    const [callId, payload, submissionId] = mocks.apiCorrectPostCallOutcome.mock.calls[0];
    expect(callId).toBe('call-1');
    expect(payload).toEqual({
      business_outcome: 'do_not_contact',
      reason: 'Buyer asked to stop contact',
      actions: [
        { type: 'do_not_contact', confirmed: true, reason: 'Asked to stop calling' },
      ],
    });
    expect(typeof submissionId).toBe('string');
    expect(submissionId.length).toBeGreaterThan(5);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(mocks.notifyPostCallChanged).toHaveBeenCalledTimes(1);
  });

  it('resets DNC confirmation when switching to another corrected outcome', async () => {
    const { result } = renderHook(() => useCallOutcomeEditor(vi.fn()));
    act(() => result.current.openCorrect(makeCall()));
    await waitFor(() => expect(result.current.context).not.toBeNull());

    act(() => result.current.setCorrectionOutcome('do_not_contact'));
    act(() => result.current.setCorrectionDncConfirmed(true));
    expect(result.current.correctionDncConfirmed).toBe(true);

    act(() => result.current.setCorrectionOutcome('requested_callback'));
    expect(result.current.correctionDncConfirmed).toBe(false);
    expect(result.current.correctionDncReason).toBe('');
  });

  it('submits Requested Callback correction with optional schedule, timezone, and assignee', async () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useCallOutcomeEditor(onChanged));
    act(() => result.current.openCorrect(makeCall({ business_outcome: 'brief_contact' })));
    await waitFor(() => expect(result.current.context).not.toBeNull());

    act(() => result.current.setCorrectionOutcome('requested_callback'));
    act(() => result.current.setCorrectionReason('Buyer asked for callback'));
    act(() => result.current.setCorrectionMeaningful(true));
    act(() => result.current.setCorrectionCallbackTime('2026-12-29T15:30'));
    act(() => result.current.setCorrectionCallbackAssignee('op-b'));
    expect(result.current.canSubmitCorrection).toBe(true);

    await act(async () => {
      await result.current.submitCorrection();
    });
    await waitFor(() => expect(mocks.apiCorrectPostCallOutcome).toHaveBeenCalledTimes(1));
    const [, payload, submissionId] = mocks.apiCorrectPostCallOutcome.mock.calls[0];
    expect(payload.business_outcome).toBe('requested_callback');
    expect(payload.reason).toBe('Buyer asked for callback');
    expect(payload.meaningful_confirmed).toBe(true);
    expect(payload.requested_callback_assignee_id).toBe('op-b');
    expect(typeof payload.requested_callback_scheduled_for).toBe('string');
    expect(payload.requested_callback_scheduled_for).toMatch(/Z$/);
    expect(typeof payload.requested_callback_timezone).toBe('string');
    expect(payload.actions).toBeUndefined();
    expect(typeof submissionId).toBe('string');
  });

  it('allows an unscheduled Requested Callback correction with assignee only', async () => {
    const { result } = renderHook(() => useCallOutcomeEditor(vi.fn()));
    act(() => result.current.openCorrect(makeCall({ business_outcome: 'brief_contact' })));
    await waitFor(() => expect(result.current.context).not.toBeNull());

    act(() => result.current.setCorrectionOutcome('requested_callback'));
    act(() => result.current.setCorrectionReason('Callback requested'));
    act(() => result.current.setCorrectionCallbackAssignee('op-b'));
    await act(async () => {
      await result.current.submitCorrection();
    });
    await waitFor(() => expect(mocks.apiCorrectPostCallOutcome).toHaveBeenCalledTimes(1));
    const [, payload] = mocks.apiCorrectPostCallOutcome.mock.calls[0];
    expect(payload.requested_callback_scheduled_for).toBeUndefined();
    expect(payload.requested_callback_timezone).toBeUndefined();
    expect(payload.requested_callback_assignee_id).toBe('op-b');
    expect(payload.actions).toBeUndefined();
  });

  it('reuses the same idempotency key when retrying a failed correction and preserves fields', async () => {
    mocks.apiCorrectPostCallOutcome.mockRejectedValueOnce({ detail: 'Temporary failure' });
    const { result } = renderHook(() => useCallOutcomeEditor(vi.fn()));
    act(() => result.current.openCorrect(makeCall()));
    await waitFor(() => expect(result.current.context).not.toBeNull());

    act(() => result.current.setCorrectionOutcome('requested_callback'));
    act(() => result.current.setCorrectionReason('Callback requested'));
    await act(async () => {
      await result.current.submitCorrection();
    });
    expect(result.current.correctionError).toContain('Temporary failure');
    expect(result.current.correctionOutcome).toBe('requested_callback');
    expect(result.current.correctionReason).toBe('Callback requested');
    await act(async () => {
      await result.current.submitCorrection();
    });
    await waitFor(() => expect(mocks.apiCorrectPostCallOutcome).toHaveBeenCalledTimes(2));
    const firstKey = mocks.apiCorrectPostCallOutcome.mock.calls[0][2];
    const secondKey = mocks.apiCorrectPostCallOutcome.mock.calls[1][2];
    expect(firstKey).toBe(secondKey);
  });
});
