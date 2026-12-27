/**
 * frontend/src/components/common/CallbackResolutionPrompt.test.tsx
 *
 * Lightweight post-call callback resolution prompt: Resolve links the call log
 * as supporting resolution evidence and marks successful human contact; Keep
 * Outstanding and Dismiss use the permanent lifecycle APIs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/preact';

const voiceState = {
  callbackPrompt: null as any,
  clearCallbackPrompt: vi.fn(),
};

vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => voiceState,
}));

const navigateMock = vi.fn();
vi.mock('wouter-preact', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wouter-preact')>();
  return {
    ...actual,
    useLocation: () => ['/calls', navigateMock],
  };
});

vi.mock('../../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/client')>();
  return {
    ...actual,
    apiResolveCallback: vi.fn(),
    apiKeepCallbackOutstanding: vi.fn(),
    apiDismissCallback: vi.fn(),
  };
});

import {
  apiDismissCallback,
  apiKeepCallbackOutstanding,
  apiResolveCallback,
} from '../../api/client';
import { CallbackResolutionPrompt } from './CallbackResolutionPrompt';
import { pendingCallbackScheduleContext } from '../../hooks/callbackPromptContext';

const resolveMock = vi.mocked(apiResolveCallback);
const keepMock = vi.mocked(apiKeepCallbackOutstanding);
const dismissMock = vi.mocked(apiDismissCallback);

beforeEach(() => {
  vi.clearAllMocks();
  voiceState.callbackPrompt = {
    obligationId: 'cb-1',
    callSid: 'CAsid1',
    source: 'inbound',
    connected: true,
    label: 'Inbound callback',
  };
  resolveMock.mockResolvedValue({} as any);
  keepMock.mockResolvedValue({} as any);
  dismissMock.mockResolvedValue({} as any);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('CallbackResolutionPrompt', () => {
  it('resolves with call-log evidence and explicit successful contact confirmation', async () => {
    const { getByTestId } = render(<CallbackResolutionPrompt />);
    fireEvent.input(getByTestId('callback-prompt-note'), { target: { value: 'Spoke with seller' } });
    fireEvent.click(getByTestId('callback-prompt-spoke'));
    fireEvent.click(getByTestId('callback-prompt-resolve'));
    await waitFor(() => {
      expect(resolveMock).toHaveBeenCalledWith('cb-1', expect.objectContaining({
        channel: 'call',
        source_type: 'call_log',
        source_id: 'CAsid1',
        successful_contact: true,
        note: 'Spoke with seller',
      }));
    });
    expect(voiceState.clearCallbackPrompt).toHaveBeenCalled();
  });

  it('Keep Outstanding does not record successful contact without explicit confirmation', async () => {
    const { getByTestId } = render(<CallbackResolutionPrompt />);
    fireEvent.click(getByTestId('callback-prompt-keep'));
    await waitFor(() => {
      expect(keepMock).toHaveBeenCalledWith('cb-1', expect.objectContaining({
        call_sid: 'CAsid1',
        successful_contact: false,
      }));
    });
  });

  it('Keep Outstanding records successful contact only when explicitly confirmed', async () => {
    const { getByTestId } = render(<CallbackResolutionPrompt />);
    fireEvent.click(getByTestId('callback-prompt-spoke'));
    fireEvent.click(getByTestId('callback-prompt-keep'));
    await waitFor(() => {
      expect(keepMock).toHaveBeenCalledWith('cb-1', expect.objectContaining({
        call_sid: 'CAsid1',
        successful_contact: true,
      }));
    });
  });

  it('requires a reason/notes flow for Dismiss and navigates Schedule Next into Calls', async () => {
    const { getByTestId } = render(<CallbackResolutionPrompt />);
    fireEvent.click(getByTestId('callback-prompt-dismiss'));
    fireEvent.change(getByTestId('callback-prompt-dismiss-reason'), { target: { value: 'no_action_required' } });
    // Confirm Dismiss is the error button in the dismiss row.
    const confirm = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirm Dismiss')) as HTMLElement;
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(dismissMock).toHaveBeenCalledWith('cb-1', expect.objectContaining({ reason: 'no_action_required' }));
    });
  });

  it('navigates to Calls schedule flow, preserving notes/call context in memory not URL', () => {
    voiceState.callbackPrompt = {
      obligationId: 'cb-2', callSid: 'CAsid2', source: 'outbound', connected: true, label: 'Outbound callback',
    };
    pendingCallbackScheduleContext.value = null;
    const { getByTestId } = render(<CallbackResolutionPrompt />);
    fireEvent.input(getByTestId('callback-prompt-note'), { target: { value: 'Seller prefers tomorrow AM' } });
    fireEvent.click(getByTestId('callback-prompt-spoke'));
    fireEvent.click(getByTestId('callback-prompt-schedule'));
    expect(navigateMock).toHaveBeenCalledWith('/calls?obligation=cb-2&schedule=1');
    expect(pendingCallbackScheduleContext.value).toEqual({
      obligationId: 'cb-2',
      note: 'Seller prefers tomorrow AM',
      callSid: 'CAsid2',
      successfulContact: true,
    });
    const url = navigateMock.mock.calls[navigateMock.mock.calls.length - 1][0] as string;
    expect(url).not.toContain('Seller');
    expect(url).not.toContain('note=');
    expect(voiceState.clearCallbackPrompt).toHaveBeenCalled();
    pendingCallbackScheduleContext.value = null;
  });
});
