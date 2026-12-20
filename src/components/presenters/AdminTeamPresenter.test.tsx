/**
 * frontend/src/components/presenters/AdminTeamPresenter.test.tsx
 *
 * Admin Team page — organization voicemail-drop settings contract:
 *
 *   1. The auto-TTS toggle reflects the org setting and toggling it calls the
 *      setter.
 *   2. The script textarea only renders while auto-TTS is enabled and is
 *      populated with the persisted script.
 *   3. Editing the script enables "Save message", and saving sends the
 *      trimmed draft to the saver.
 *
 * Pure-presenter test: renders AdminTeamPresenter with hand-built props so the
 * settings rules are asserted without hook/msw machinery.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

import { AdminTeamPresenter } from './AdminTeamPresenter';

const BASE_PROPS = {
  employees: [],
  managerOptions: [],
  isLoading: false,
  error: null,
  currentUserId: null,
  recordingsEnabled: true,
  isSavingRecordings: false,
  setRecordingsEnabled: vi.fn(async () => {}),
  autoTtsVoicemailEnabled: true,
  voicemailTtsMessage: 'Hey there, this is Driven By Assets.',
  isSavingVoicemail: false,
  setAutoTtsVoicemail: vi.fn(async () => {}),
  saveVoicemailMessage: vi.fn(async () => {}),
  offlineForwardNumber: '',
  isSavingOfflineForward: false,
  saveOfflineForwardNumber: vi.fn(async () => {}),
  isCreateModalOpen: false,
  openCreateModal: vi.fn(),
  closeCreateModal: vi.fn(),
  isCreating: false,
  createError: null,
  createEmployee: vi.fn(async () => {}),
  editingEmployee: null,
  openEdit: vi.fn(),
  closeEdit: vi.fn(),
  isUpdating: false,
  updateError: null,
  updateEmployee: vi.fn(async () => {}),
  busyEmployeeId: null,
  toggleActive: vi.fn(async () => {}),
  setReceivesInboundCalls: vi.fn(async () => {}),
};

describe('AdminTeamPresenter voicemail-drop settings', () => {
  it('hides the script textarea while auto-TTS is disabled and toggles it on', () => {
    const setAutoTtsVoicemail = vi.fn(async () => {});
    render(
      <AdminTeamPresenter
        {...BASE_PROPS}
        autoTtsVoicemailEnabled={false}
        setAutoTtsVoicemail={setAutoTtsVoicemail}
      />,
    );

    const toggle = screen.getByTestId('auto-tts-voicemail-toggle') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.queryByTestId('voicemail-message-field')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(setAutoTtsVoicemail).toHaveBeenCalledWith(true);
  });

  it('shows the persisted script when auto-TTS is enabled', () => {
    render(<AdminTeamPresenter {...BASE_PROPS} />);

    const input = screen.getByTestId('voicemail-message-input') as HTMLTextAreaElement;
    expect(input.value).toBe('Hey there, this is Driven By Assets.');
    // Unchanged draft -> nothing to save yet.
    expect((screen.getByTestId('save-voicemail-message') as HTMLButtonElement).disabled).toBe(true);
  });

  it('saves the edited script', () => {
    const saveVoicemailMessage = vi.fn(async () => {});
    render(
      <AdminTeamPresenter {...BASE_PROPS} saveVoicemailMessage={saveVoicemailMessage} />,
    );

    const input = screen.getByTestId('voicemail-message-input') as HTMLTextAreaElement;
    fireEvent.input(input, { target: { value: '  New script.  ' } });

    const save = screen.getByTestId('save-voicemail-message') as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);

    expect(saveVoicemailMessage).toHaveBeenCalledWith('New script.');
  });
});

describe('AdminTeamPresenter offline call forwarding', () => {
  it('saves an edited forward number', () => {
    const saveOfflineForwardNumber = vi.fn(async () => {});
    render(
      <AdminTeamPresenter
        {...BASE_PROPS}
        offlineForwardNumber=""
        saveOfflineForwardNumber={saveOfflineForwardNumber}
      />,
    );

    const input = screen.getByTestId('offline-forward-input') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '5559990000' } });

    const save = screen.getByTestId('save-offline-forward') as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);

    expect(saveOfflineForwardNumber).toHaveBeenCalledWith('5559990000');
  });

  it('blocks saving an invalid forward number', () => {
    render(<AdminTeamPresenter {...BASE_PROPS} offlineForwardNumber="" />);

    const input = screen.getByTestId('offline-forward-input') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '123' } });

    const save = screen.getByTestId('save-offline-forward') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });
});

describe('AdminTeamPresenter inbound-call eligibility', () => {
  const EMPLOYEE = {
    id: 'emp-1',
    first_name: 'Emp',
    last_name: 'One',
    display_name: 'Emp One',
    email: 'emp@example.com',
    username: 'emp@example.com',
    role: 'employee' as const,
    is_active: true,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: true,
    receives_inbound_calls: true,
    manager_id: null,
    manager_name: null,
    claimed_lists: [],
    created_at: '2026-01-01T00:00:00+00:00',
  };

  it('renders the toggle on and flips it off for a row', () => {
    const setReceivesInboundCalls = vi.fn(async () => {});
    render(
      <AdminTeamPresenter
        {...BASE_PROPS}
        employees={[EMPLOYEE]}
        setReceivesInboundCalls={setReceivesInboundCalls}
      />,
    );

    const toggle = screen.getByTestId('receives-inbound-emp-1') as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    fireEvent.click(toggle);
    expect(setReceivesInboundCalls).toHaveBeenCalledWith(EMPLOYEE, false);
  });

  it('lets the current admin edit their OWN row (so an app admin can opt out)', () => {
    // The Actions cell hides Edit for self, but the eligibility toggle must not.
    render(
      <AdminTeamPresenter
        {...BASE_PROPS}
        employees={[{ ...EMPLOYEE, id: 'me-1' }]}
        currentUserId="me-1"
      />,
    );

    expect(screen.getByTestId('receives-inbound-me-1')).toBeInTheDocument();
  });
});

describe('AdminTeamPresenter buyer/disposition scope', () => {
  const EMPLOYEE = {
    id: 'emp-2',
    first_name: 'Dana',
    last_name: 'Disposition',
    display_name: 'Dana Disposition',
    email: 'dana@example.com',
    username: 'dana@example.com',
    role: 'employee' as const,
    is_active: true,
    prospect_dialer_access: false,
    agent_dialer_access: false,
    buyer_dialer_access: true,
    receives_inbound_calls: true,
    manager_id: null,
    manager_name: null,
    claimed_lists: [],
    created_at: '2026-01-01T00:00:00+00:00',
  };

  it('renders a Buyer Dialer badge for buyer-scoped employees', () => {
    render(<AdminTeamPresenter {...BASE_PROPS} employees={[EMPLOYEE]} />);
    expect(screen.getByText('Buyer Dialer')).toBeInTheDocument();
    expect(screen.queryByText('No Dialer Access')).toBeNull();
  });

  it('exposes an independent buyer toggle in the edit modal', () => {
    render(
      <AdminTeamPresenter
        {...BASE_PROPS}
        employees={[EMPLOYEE]}
        editingEmployee={EMPLOYEE}
      />,
    );
    const toggle = screen.getByLabelText('Buyer / Disposition Access') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(screen.getByLabelText('Prospect Dialer Access')).toBeInTheDocument();
  });

  it('defaults the buyer toggle off when creating a new employee', () => {
    render(<AdminTeamPresenter {...BASE_PROPS} isCreateModalOpen />);
    const toggle = screen.getByLabelText('Buyer / Disposition Access') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
  });
});
