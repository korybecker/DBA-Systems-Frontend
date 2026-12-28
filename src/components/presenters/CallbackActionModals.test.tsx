/**
 * frontend/src/components/presenters/CallbackActionModals.test.tsx
 *
 * Regression tests for timezone-authoritative rescheduling form population and
 * explicit successful-contact confirmation defaults in callback modals.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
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


describe('CallbackActionModals contact-scoped SMS evidence picker', () => {
  it('loads contact SMS messages, selects evidence, and submits the message id', async () => {
    const server = setupServer(
      http.get('/api/sms/contact-messages', ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('contact_type')).toBe('lead');
        expect(url.searchParams.get('contact_id')).toBe('lead-1');
        expect(url.searchParams.get('phone_key')).toBe('6155558401');
        return HttpResponse.json({
          items: [
            {
              id: 'msg-in-1', conversation_id: 'conv-1', direction: 'inbound',
              body: 'Can you call me back?', created_at: '2026-12-28T14:00:00.000Z',
              operator_name: null, status: 'sent', classification: 'human', origin: 'inbound',
              from_phone: '+16155558401', to_phone: '+16155559000',
              contact_name: 'Seller One', contact_phone: '+16155558401',
            },
            {
              id: 'msg-out-1', conversation_id: 'conv-1', direction: 'outbound',
              body: 'Calling you now.', created_at: '2026-12-28T14:05:00.000Z',
              operator_name: 'Rep One', status: 'delivered', classification: null, origin: 'manual',
              from_phone: '+16155559000', to_phone: '+16155558401',
              contact_name: 'Seller One', contact_phone: '+16155558401',
            },
          ],
        });
      }),
    );
    server.listen({ onUnhandledRequest: 'error' });
    try {
      const item = { ...baseItem, state: 'needs_callback', scheduled_for: null };
      const callbacks = makeCallbacks({
        type: 'resolve', item, reschedule: false, successfulContact: false,
      });
      const { getByTestId, findByTestId, getByText } = render(
        <CallbackActionModals callbacks={callbacks} candidates={[]} />,
      );
      // Manual supporting-message id input must not be shown for SMS evidence.
      fireEvent.change(getByTestId('callback-resolve-source-type'), { target: { value: 'sms_message' } });
      const msgButton = await findByTestId('callback-sms-evidence-msg-in-1');
      expect(msgButton).toHaveTextContent('Inbound');
      expect(msgButton).toHaveTextContent('Can you call me back?');
      expect(getByTestId('callback-sms-evidence-msg-out-1')).toHaveTextContent('Outbound');
      expect(getByTestId('callback-sms-evidence-msg-out-1')).toHaveTextContent('Rep One');
      expect(getByTestId('callback-sms-evidence-msg-out-1')).toHaveTextContent('Calling you now.');
      expect(getByText(/Contact:/)).toHaveTextContent('Seller One');
      expect(document.querySelector('[data-testid="callback-resolve-source-id"]')).toBeNull();

      fireEvent.click(getByTestId('callback-sms-evidence-msg-out-1'));
      expect(getByTestId('callback-resolve-sms-selected')).toHaveTextContent('Outbound');
      expect(getByTestId('callback-resolve-sms-selected')).toHaveTextContent('Rep One');
      fireEvent.click(getByTestId('callback-modal-submit'));

      await waitFor(() => expect(callbacks.resolve).toHaveBeenCalledTimes(1));
      const payload = callbacks.resolve.mock.calls[0][1];
      expect(payload.source_type).toBe('sms_message');
      expect(payload.source_id).toBe('msg-out-1');
    } finally {
      server.close();
    }
  });
});
