/**
 * frontend/src/components/presenters/CallbackActionModals.test.tsx
 *
 * Regression tests for timezone-authoritative rescheduling form population and
 * explicit successful-contact confirmation defaults in callback modals.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/preact';
import { CallbackActionModals } from './CallbackActionModals';

function localInputFromIso(iso: string): string {
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function makeCallbacks(modal: any, overrides: any = {}) {
  return {
    modal,
    actionBusy: false,
    actionError: null,
    operators: [],
    pendingScheduleEvents: [],
    scheduleEventsLoading: false,
    scheduleEventsError: null,
    closeModal: vi.fn(),
    schedule: vi.fn(),
    assign: vi.fn(),
    dismiss: vi.fn(),
    resolve: vi.fn(),
    associateContact: vi.fn(),
    createContact: vi.fn(),
    classify: vi.fn(),
    ...overrides,
  } as any;
}

const baseItem = {
  id: 'cb-1',
  state: 'scheduled',
  contact_type: 'lead',
  contact_id: 'lead-1',
  contact_name: 'Seller One',
  contact_type_label: 'Seller',
  contact_phone: '(615) 555-8401',
  phone_key: '6155558401',
  // Deliberately different naive wall-clock value from scheduled_for; the
  // form must use the authoritative UTC deadline.
  scheduled_for: '2026-12-15T15:00:00+00:00',
  scheduled_event_time: '2026-12-15T09:00:00',
  scheduled_event_notes: 'Existing follow-up note',
  assigned_operator_id: 'op-1',
  permissions: { can_assign: true, can_schedule: true },
};

describe('CallbackActionModals', () => {
  it('populates reschedule form from authoritative scheduled_for in the viewer timezone', () => {
    const callbacks = makeCallbacks({
      type: 'schedule', item: baseItem, reschedule: true, successfulContact: false,
    });
    const { getByTestId } = render(
      <CallbackActionModals callbacks={callbacks} candidates={[]} />,
    );
    const input = getByTestId('callback-schedule-time') as HTMLInputElement;
    expect(input.value).toBe(localInputFromIso('2026-12-15T15:00:00+00:00'));
    expect(input.value).not.toBe('2026-12-15T09:00');
  });

  it('reschedule submit uses browser timezone and does not mark successful contact by default', () => {
    const callbacks = makeCallbacks({
      type: 'schedule', item: baseItem, reschedule: true, successfulContact: false,
    });
    const { getByTestId } = render(
      <CallbackActionModals callbacks={callbacks} candidates={[]} />,
    );
    const successBox = getByTestId('callback-schedule-successful-contact') as HTMLInputElement;
    expect(successBox.checked).toBe(false);
    fireEvent.click(getByTestId('callback-modal-submit'));
    expect(callbacks.schedule).toHaveBeenCalledTimes(1);
    const payload = callbacks.schedule.mock.calls[0][1];
    expect(payload.scheduled_for).toBe('2026-12-15T15:00:00.000Z');
    expect(payload.successful_contact).toBeUndefined();
  });

  it('prefills preserved prompt note and submits supporting call SID for confirmed contact', () => {
    const callbacks = makeCallbacks({
      type: 'schedule',
      item: baseItem,
      reschedule: false,
      successfulContact: true,
      initialNote: 'Internal note from resolution prompt',
      successfulContactCallSid: 'CAsid123',
    });
    const { getByTestId } = render(
      <CallbackActionModals callbacks={callbacks} candidates={[]} />,
    );
    const notes = getByTestId('callback-schedule-notes') as HTMLTextAreaElement;
    expect(notes.value).toBe('Internal note from resolution prompt');
    expect((getByTestId('callback-schedule-successful-contact') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(getByTestId('callback-modal-submit'));
    const payload = callbacks.schedule.mock.calls[0][1];
    expect(payload.notes).toBe('Internal note from resolution prompt');
    expect(payload.successful_contact).toBe(true);
    expect(payload.successful_contact_call_sid).toBe('CAsid123');
  });

  it('resolve modal defaults successful contact false and requires future-schedule confirmation', async () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    const item = { ...baseItem, scheduled_for: future };
    const callbacks = makeCallbacks({
      type: 'resolve', item, reschedule: false, successfulContact: false,
    });
    const { getByTestId, container } = render(
      <CallbackActionModals callbacks={callbacks} candidates={[]} />,
    );
    const submit = getByTestId('callback-modal-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(getByTestId('callback-resolve-confirm-future'));
    expect(submit.disabled).toBe(false);
    const successCheckbox = Array.from(container.querySelectorAll('input[type="checkbox"]')).find(
      (el) => !el.hasAttribute('data-testid'),
    ) as HTMLInputElement;
    expect(successCheckbox.checked).toBe(false);
    fireEvent.click(submit);
    expect(callbacks.resolve).toHaveBeenCalledWith(
      item,
      expect.objectContaining({ successful_contact: false }),
    );
  });
});
