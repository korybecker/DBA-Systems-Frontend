/**
 * frontend/src/context/TwilioVoiceContext.test.tsx
 *
 * In-call DTMF passthrough contract for the voice context:
 *   1. sendDTMF validates the digit set the SDK accepts (0-9, *, #, w) BEFORE
 *      the mock/real split — anything else is dropped, because Call.sendDigits()
 *      throws on it.
 *   2. Mock mode (no WebRTC Call object to carry the tones) records presses on
 *      `sentDigits` so local dev and tests observe them instead of a silent
 *      no-op, and the echo can be cleared.
 *
 * The Twilio Device is stubbed and the token endpoint reports mock mode, so no
 * real WebRTC/network is touched.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/preact';

vi.mock('@twilio/voice-sdk', () => ({
  Device: class {},
  Call: { Codec: { Opus: 'opus', PCMU: 'pcmu' } },
}));

vi.mock('../api/client', () => ({
  apiGetTwilioToken: vi.fn(async () => ({ token: 'mock-token', mock: true })),
  apiSetPresence: vi.fn(async () => ({})),
  apiSetPresenceOnUnload: vi.fn(() => {}),
  apiLookupCaller: vi.fn(async () => ({})),
  apiTagDisposition: vi.fn(async () => ({})),
  apiPostMockCall: vi.fn(async () => ({ call_sid: 'CA-mock' })),
  apiAttachInboundCallOperator: vi.fn(async () => ({})),
}));

import { TwilioVoiceProvider } from './TwilioVoiceContext';
import { useVoice } from '../hooks/useVoice';
import type { TwilioVoiceContextType } from './TwilioVoiceContext.types';

describe('TwilioVoiceContext sendDTMF (mock mode)', () => {
  it('records valid digits, drops invalid input, and clears the echo', async () => {
    const holder: { voice?: TwilioVoiceContextType } = {};
    function Probe() {
      holder.voice = useVoice();
      return null;
    }

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    render(
      <TwilioVoiceProvider>
        <Probe />
      </TwilioVoiceProvider>,
    );

    // Boot resolves the mock token and flips the device to 'ready'.
    await waitFor(() => expect(holder.voice?.status).toBe('ready'));

    holder.voice!.sendDTMF('1');
    holder.voice!.sendDTMF('*');
    holder.voice!.sendDTMF('#');
    holder.voice!.sendDTMF('12'); // multi-digit strings are valid for sendDigits
    holder.voice!.sendDTMF('w'); // 500 ms inter-tone pause
    await waitFor(() => expect(holder.voice?.sentDigits).toEqual(['1', '*', '#', '12', 'w']));

    // Characters the SDK would reject are dropped before the mock/real split.
    holder.voice!.sendDTMF('A');
    holder.voice!.sendDTMF('');
    expect(holder.voice!.sentDigits).toEqual(['1', '*', '#', '12', 'w']);

    holder.voice!.clearSentDigits();
    await waitFor(() => expect(holder.voice?.sentDigits).toEqual([]));

    warn.mockRestore();
    info.mockRestore();
  });
});
