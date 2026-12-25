/**
 * frontend/src/components/common/DemoMode.test.tsx
 *
 * Read-only demo account UI contract:
 *   - isDemo computed derives from /api/auth/me is_demo (or organization flag)
 *   - CallButton renders a disabled control in demo mode (no calling)
 *   - SmsThread renders a locked notice instead of the composer when given a
 *     composerDisabledReason
 *   - ApiKeysPanel hides key creation in demo mode
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => ({
    status: 'uninitialized',
    activeContact: null,
    makeCall: vi.fn(),
    hangup: vi.fn(),
    isMuted: false,
    toggleMute: vi.fn(),
  }),
}));

import { authState, isDemo, type OperatorProfile } from '../../lib/auth';
import { CallButton } from './CallButton';
import { SmsThread } from './SmsThread';
import { ApiKeysPanel } from '../presenters/ApiKeysPanel';
import type { SmsConversation } from '../../lib/types';

function profile(isDemoFlag: boolean): OperatorProfile {
  return {
    username: isDemoFlag ? 'demo' : 'real-user',
    id: isDemoFlag ? 'op-demo' : 'op-real',
    email: null,
    first_name: 'Demo',
    last_name: 'Account',
    role: 'employee',
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: true,
    is_demo: isDemoFlag,
    organization: {
      id: isDemoFlag ? 'org-demo-sandbox' : 'org-real',
      name: isDemoFlag ? 'Demo Sandbox' : 'Real Org',
      is_approved: true,
      is_demo: isDemoFlag,
    },
  };
}

const originalAuth = authState.value;

afterEach(() => {
  authState.value = originalAuth;
});

const openConversation: SmsConversation = {
  id: 'conv-1',
  entity_kind: 'prospect',
  entity_id: 'lead-1',
  contact_name: 'Demo Seller 1',
  contact_phone: '+15550101001',
  status: 'open',
  unread_count: 0,
  last_message_at: '2026-12-20T14:00:00.000Z',
  last_message_body: 'Sample message',
  last_message_direction: 'inbound',
  opted_out_at: null,
};

describe('demo account UI', () => {
  it('derives isDemo from the hydrated profile', () => {
    authState.value = { ...originalAuth, profile: profile(true) };
    expect(isDemo.value).toBe(true);

    authState.value = { ...originalAuth, profile: profile(false) };
    expect(isDemo.value).toBe(false);

    authState.value = { ...originalAuth, profile: null };
    expect(isDemo.value).toBe(false);
  });

  it('disables CallButton for demo accounts', () => {
    authState.value = { ...originalAuth, profile: profile(true) };
    render(<CallButton phoneNumber="+15550101001" label="Call Demo Seller" />);

    const disabled = screen.getByTestId('call-button-demo-disabled');
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveTextContent(/Calling disabled/);
    expect(screen.queryByRole('button', { name: /Call Demo Seller/ })).not.toBeInTheDocument();
  });

  it('keeps CallButton enabled for real accounts', () => {
    authState.value = { ...originalAuth, profile: profile(false) };
    render(<CallButton phoneNumber="+15550101001" label="Call Real Seller" />);

    expect(screen.queryByTestId('call-button-demo-disabled')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Call Real Seller/ })).toBeEnabled();
  });

  it('locks the SmsThread composer when composerDisabledReason is set', () => {
    render(
      <SmsThread
        conversation={openConversation}
        messages={[]}
        composerDisabledReason="Sending text messages is disabled in the demo account."
        onSend={vi.fn(async () => {})}
      />,
    );

    expect(screen.getByTestId('sms-composer-disabled')).toHaveTextContent(
      /disabled in the demo account/i,
    );
    expect(screen.queryByTestId('sms-composer')).not.toBeInTheDocument();
    expect(screen.queryByTestId('send-button')).not.toBeInTheDocument();
  });

  it('hides API key creation in demo mode', () => {
    const apiKeys = {
      keys: [],
      isLoading: false,
      error: null,
      isCreateModalOpen: false,
      openCreateModal: vi.fn(),
      closeCreateModal: vi.fn(),
      isCreating: false,
      createError: null,
      createKey: vi.fn(async () => {}),
      createdKey: null,
      dismissCreatedKey: vi.fn(),
      busyKeyId: null,
      revokeKey: vi.fn(async () => {}),
    };
    render(<ApiKeysPanel {...(apiKeys as any)} demoMode />);

    expect(screen.queryByRole('button', { name: /Create API Key/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('api-keys-demo-note')).toHaveTextContent(
      /API key creation is disabled for the demo account/i,
    );
  });
});
