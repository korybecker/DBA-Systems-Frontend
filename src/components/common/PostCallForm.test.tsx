/**
 * frontend/src/components/common/PostCallForm.test.tsx
 *
 * Phase 2D unified post-call form tests: outcome ordering, meaningful rules,
 * callback resolution, DNC confirmation, notes preservation, and the single
 * coordinated submission payload with an idempotency key.
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostCallContext } from '../../lib/postCall';
import { apiSubmitPostCallOutcome } from '../../api/client';
import { PostCallForm } from './PostCallForm';

vi.mock('../../api/client', () => ({
  apiSubmitPostCallOutcome: vi.fn(),
}));

const mockedSubmit = apiSubmitPostCallOutcome as unknown as ReturnType<typeof vi.fn>;

const operators = [
  { id: 'op-a', username: 'rep-a', display_name: 'Rep A' },
  { id: 'op-b', username: 'rep-b', display_name: 'Rep B' },
] as any;

function makeContext(overrides: Partial<PostCallContext> = {}): PostCallContext {
  return {
    call_id: 'call-1',
    call_sid: 'CA-1',
    direction: 'outbound',
    call_context: 'direct',
    contact_type: 'agent',
    contact_id: 'agent-1',
    contact_name: 'Agent One',
    contact_phone: '(615) 555-0100',
    contact_phone_key: '6155550100',
    relationship_status: 'Nurture',
    relationship_owner_id: 'op-a',
    relationship_owner_name: 'Rep A',
    is_unknown: false,
    lead_kanban_stage: null,
    lead_assigned_representative_id: null,
    business_outcome: null,
    business_outcome_source: null,
    outcome_state: 'required',
    outcome_recorded_at: null,
    outcome_recorded_by_operator_id: null,
    can_record_outcome: true,
    can_correct_outcome: false,
    meaningful_interaction: false,
    open_obligation: null,
    candidates: [],
    allowed_outcomes: [],
    guidance: {
      brief_contact: 'Brief Contact guidance',
      productive_conversation: 'Productive Conversation guidance',
    },
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  mockedSubmit.mockReset();
  mockedSubmit.mockResolvedValue({
    call_id: 'call-1',
    call_sid: 'CA-1',
    previous_outcome: null,
    business_outcome: 'productive_conversation',
    business_outcome_label: 'Productive Conversation',
    business_outcome_source: 'employee',
    outcome_state: 'recorded',
    outcome_recorded_at: '2026-12-27T00:00:00+00:00',
    outcome_recorded_by_operator_id: 'op-a',
    meaningful_interaction: true,
    meaningful_interaction_id: 'mi-1',
    meaningful_created: true,
    idempotent_replay: false,
    actions: {},
  });
});

afterEach(() => {
  localStorage.clear();
});

describe('PostCallForm', () => {
  it('submits a productive conversation with notes, no extra clicks, and a stable idempotency key', async () => {
    const onSubmitted = vi.fn();
    render(
      <PostCallForm
        context={makeContext()}
        surface="direct"
        operators={operators}
        initialNote="Drafted during the call"
        onSubmitted={onSubmitted}
      />,
    );

    // Notes drafted during the call are preserved in the form.
    const note = screen.getByTestId('post-call-note') as HTMLTextAreaElement;
    expect(note.value).toBe('Drafted during the call');

    fireEvent.click(screen.getByTestId('outcome-btn-productive_conversation'));
    expect(screen.getByTestId('meaningful-auto-note')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('post-call-submit'));
    await waitFor(() => expect(mockedSubmit).toHaveBeenCalledTimes(1));

    const [payload, submissionId] = mockedSubmit.mock.calls[0];
    expect(payload.business_outcome).toBe('productive_conversation');
    expect(payload.meaningful_confirmed).toBe(false);
    expect(payload.note).toBe('Drafted during the call');
    expect(payload.actions).toEqual([]);
    expect(typeof submissionId).toBe('string');
    expect(submissionId.length).toBeGreaterThan(5);
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
  });

  it('requires explicit confirmation for Requested Callback meaningful interaction', async () => {
    const onSubmitted = vi.fn();
    render(
      <PostCallForm
        context={makeContext()}
        surface="direct"
        operators={operators}
        onSubmitted={onSubmitted}
      />,
    );

    fireEvent.click(screen.getByTestId('outcome-btn-requested_callback'));
    expect(screen.getByTestId('requested-callback-section')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('post-call-submit'));
    await waitFor(() => expect(mockedSubmit).toHaveBeenCalledTimes(1));
    let [payload] = mockedSubmit.mock.calls[0];
    expect(payload.meaningful_confirmed).toBe(false);

    // Re-render a fresh form to confirm explicit confirmation flips the flag.
    cleanup();
    mockedSubmit.mockClear();
    render(
      <PostCallForm
        context={makeContext({ call_id: 'call-2', call_sid: 'CA-2' })}
        surface="direct"
        operators={operators}
        onSubmitted={onSubmitted}
      />,
    );
    const forms = screen.getAllByTestId('post-call-form');
    const second = forms[forms.length - 1];
    fireEvent.click(second.querySelector('[data-testid="outcome-btn-requested_callback"]')!);
    fireEvent.click(second.querySelector('[data-testid="meaningful-confirm"]')!);
    fireEvent.click(second.querySelector('[data-testid="post-call-submit"]')!);
    await waitFor(() => expect(mockedSubmit).toHaveBeenCalledTimes(1));
    [payload] = mockedSubmit.mock.calls[0];
    expect(payload.meaningful_confirmed).toBe(true);
    expect(onSubmitted).toHaveBeenCalled();
  });

  it('requires an explicit callback resolution choice for connected callback calls', async () => {
    render(
      <PostCallForm
        context={makeContext({
          call_context: 'callback',
          open_obligation: {
            id: 'ob-1',
            state: 'needs_callback',
            attempt_count: 1,
          },
        })}
        surface="direct"
        operators={operators}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('outcome-btn-productive_conversation'));
    expect(screen.getByTestId('callback-resolution-section')).toBeInTheDocument();
    // Productive suggests Resolve without silently submitting before click.
    expect(screen.getByTestId('callback-resolution-resolve').className).toContain('btn-primary');

    fireEvent.click(screen.getByTestId('post-call-submit'));
    await waitFor(() => expect(mockedSubmit).toHaveBeenCalledTimes(1));
    const [payload] = mockedSubmit.mock.calls[0];
    expect(payload.actions).toEqual([
      expect.objectContaining({
        type: 'callback_resolution',
        obligation_id: 'ob-1',
        resolution: 'resolve',
      }),
    ]);
  });

  it('blocks Do Not Contact until the explicit consequences confirmation is checked', async () => {
    render(
      <PostCallForm
        context={makeContext()}
        surface="direct"
        operators={operators}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('outcome-btn-do_not_contact'));
    expect(screen.getByTestId('dnc-confirmation')).toBeInTheDocument();
    expect(screen.getByTestId('post-call-submit')).toBeDisabled();

    fireEvent.click(screen.getByTestId('dnc-confirm-checkbox'));
    expect(screen.getByTestId('post-call-submit')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('post-call-submit'));
    await waitFor(() => expect(mockedSubmit).toHaveBeenCalledTimes(1));
    const [payload] = mockedSubmit.mock.calls[0];
    expect(payload.business_outcome).toBe('do_not_contact');
    expect(payload.actions).toEqual([
      expect.objectContaining({ type: 'do_not_contact', confirmed: true }),
    ]);
  });

  it('books an appointment for another employee and updates relationship explicitly', async () => {
    render(
      <PostCallForm
        context={makeContext()}
        surface="dialer"
        operators={operators}
        onSubmitted={vi.fn()}
        allowCallAgainQueue
      />,
    );

    fireEvent.click(screen.getByTestId('outcome-btn-productive_conversation'));
    fireEvent.click(screen.getByTestId('schedule-toggle'));
    fireEvent.change(screen.getByTestId('schedule-purpose'), {
      target: { value: 'appointment' },
    });
    fireEvent.input(screen.getByTestId('schedule-time'), {
      target: { value: '2026-12-28T15:00' },
    });
    fireEvent.change(screen.getByTestId('schedule-assignee'), {
      target: { value: 'op-b' },
    });
    fireEvent.click(screen.getByTestId('relationship-toggle'));
    fireEvent.change(screen.getByTestId('relationship-status'), {
      target: { value: 'Active' },
    });
    fireEvent.click(screen.getByTestId('call-again-queue-checkbox'));

    expect(screen.getByTestId('post-call-submit')).toHaveTextContent('Save & Next');
    fireEvent.click(screen.getByTestId('post-call-submit'));
    await waitFor(() => expect(mockedSubmit).toHaveBeenCalledTimes(1));
    const [payload] = mockedSubmit.mock.calls[0];
    expect(payload.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'schedule_event',
          purpose: 'appointment',
          assigned_operator_id: 'op-b',
        }),
        expect.objectContaining({
          type: 'relationship_update',
          contact_type: 'agent',
          status: 'Active',
        }),
      ]),
    );
  });

  it('preserves fields and shows an error when submission fails', async () => {
    mockedSubmit.mockRejectedValueOnce({ detail: 'Server unavailable' });
    render(
      <PostCallForm
        context={makeContext()}
        surface="direct"
        operators={operators}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('outcome-btn-brief_contact'));
    fireEvent.input(screen.getByTestId('post-call-note'), {
      target: { value: 'Keep this draft' },
    });
    fireEvent.click(screen.getByTestId('post-call-submit'));
    await waitFor(() => expect(screen.getByTestId('post-call-error')).toBeInTheDocument());
    expect((screen.getByTestId('post-call-note') as HTMLTextAreaElement).value).toBe(
      'Keep this draft',
    );
    expect(screen.getByTestId('outcome-btn-brief_contact').className).toContain('btn-primary');
  });
});
