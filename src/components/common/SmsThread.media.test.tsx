/**
 * frontend/src/components/common/SmsThread.media.test.tsx
 *
 * MMS image tests for the thread widget:
 *   1. A message with a stored attachment renders an <img> from the (mocked)
 *      authenticated media fetch.
 *   2. A message whose num_media exceeds its loaded media shows a loading
 *      placeholder (inbound attachments land on a later poll).
 *   3. The composer's Attach control stages a valid image and sends it to
 *      onSend(text, files); a non-image file is rejected client-side.
 *
 * The media client is mocked (a real blob fetch would trip jsdom's stream()
 * requirement), so these tests assert the wiring, not the byte transfer.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { SmsThread } from './SmsThread';
import type { SmsConversation, SmsMessage } from '../../lib/types';

vi.mock('../../api/client', () => ({
  apiGetSmsMediaBlobUrl: vi.fn(async (id: string) => `blob:mocked-${id}`),
}));

const conversation: SmsConversation = {
  id: 'conv-1',
  entity_kind: 'prospect',
  entity_id: 'lead-1',
  contact_name: 'John Smith',
  contact_phone: '+13145550111',
  status: 'open',
  unread_count: 0,
  last_message_at: '2026-08-20T14:00:00.000Z',
  last_message_body: null,
  last_message_direction: 'inbound',
  opted_out_at: null,
};

function msg(overrides: Partial<SmsMessage>): SmsMessage {
  return {
    id: 'm-1',
    conversation_id: 'conv-1',
    direction: 'inbound',
    body: '',
    status: 'sent',
    created_at: '2026-08-20T14:00:00.000Z',
    num_media: 0,
    media: [],
    ...overrides,
  };
}

afterEach(() => cleanup());

describe('SmsThread media', () => {
  it('renders an image for a stored attachment', async () => {
    render(
      <SmsThread
        conversation={conversation}
        messages={[
          msg({
            num_media: 1,
            media: [{ id: 'media-1', content_type: 'image/png', byte_size: 1234, filename: 'house.png' }],
          }),
        ]}
        onSend={vi.fn()}
      />,
    );

    await waitFor(() => {
      const img = screen.getByAltText('house.png') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe('blob:mocked-media-1');
    });
  });

  it('shows a loading placeholder while media is still being ingested', () => {
    render(
      <SmsThread
        conversation={conversation}
        messages={[msg({ num_media: 2, media: [] })]}
        onSend={vi.fn()}
      />,
    );
    expect(screen.getAllByTestId('sms-media-pending')).toHaveLength(2);
  });

  it('stages a valid image and sends it to onSend', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<SmsThread conversation={conversation} messages={[]} onSend={onSend} />);

    const input = screen.getByTestId('sms-file-input') as HTMLInputElement;
    const file = new File([new Uint8Array([1, 2, 3])], 'house.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(screen.getByTestId('sms-attachment-chips').textContent).toContain('house.png');

    fireEvent.click(screen.getByTestId('send-button'));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0][0]).toBe('');
    expect((onSend.mock.calls[0][1] as File[])[0].name).toBe('house.png');
  });

  it('rejects a non-image file with an inline error', () => {
    render(<SmsThread conversation={conversation} messages={[]} onSend={vi.fn()} />);

    const input = screen.getByTestId('sms-file-input') as HTMLInputElement;
    const file = new File([new Uint8Array([1])], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(screen.getByTestId('sms-media-error').textContent).toContain('notes.txt');
    expect(screen.queryByTestId('sms-attachment-chips')).toBeNull();
  });
});
