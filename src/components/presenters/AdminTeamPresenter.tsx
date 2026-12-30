/**
 * frontend/src/components/presenters/AdminTeamPresenter.tsx
 *
 * Presenter for the ADMIN Team Management page (/admin/team).
 * Pure UI — receives all data and callbacks as props. Renders the employee
 * table (roles, scopes, manager, claimed lists, activation toggle), the
 * Create Employee modal, and the Edit Employee modal.
 */

import { useEffect, useState } from 'preact/hooks';
import type {
  EmployeeCreatePayload,
  EmployeeUpdatePayload,
  TeamCatalogResponse,
  TeamEmployee,
  TeamRole,
} from '../../api/client';
import type { AcademyDeadlinePayload, AcademyEmployeeDetail } from '../../lib/academy';
import { AcademyEmployeeDetailModal } from './TrainingAdminPresenter';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';

interface AdminTeamPresenterProps {
  employees: TeamEmployee[];
  teamCatalog?: TeamCatalogResponse;
  managerOptions: TeamEmployee[];
  isLoading: boolean;
  error: string | null;
  currentUserId: string | null;
  recordingsEnabled: boolean;
  isSavingRecordings: boolean;
  setRecordingsEnabled: (enabled: boolean) => Promise<void>;
  autoTtsVoicemailEnabled: boolean;
  voicemailTtsMessage: string;
  isSavingVoicemail: boolean;
  setAutoTtsVoicemail: (enabled: boolean) => Promise<void>;
  saveVoicemailMessage: (message: string) => Promise<void>;
  offlineForwardNumber: string;
  isSavingOfflineForward: boolean;
  saveOfflineForwardNumber: (number: string) => Promise<void>;
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  isCreating: boolean;
  createError: string | null;
  createEmployee: (payload: EmployeeCreatePayload) => Promise<void>;
  editingEmployee: TeamEmployee | null;
  openEdit: (employee: TeamEmployee) => void;
  closeEdit: () => void;
  isUpdating: boolean;
  updateError: string | null;
  updateEmployee: (employeeId: string, payload: EmployeeUpdatePayload) => Promise<void>;
  busyEmployeeId: string | null;
  toggleActive: (employee: TeamEmployee) => Promise<void>;
  setReceivesInboundCalls: (employee: TeamEmployee, value: boolean) => Promise<void>;
  // DBA Academy training integration (optional so pure presenter tests that
  // pre-date the Academy keep working; AdminTeamPage supplies all of these).
  trainingPrograms?: Array<{ id: string; title: string; is_published: boolean }>;
  trainingDetail?: AcademyEmployeeDetail | null;
  trainingDetailLoading?: boolean;
  trainingDetailError?: string | null;
  trainingDetailSuccess?: string | null;
  clearTrainingDetailFeedback?: () => void;
  openTrainingDetail?: (employee: TeamEmployee) => void;
  closeTrainingDetail?: () => void;
  setEmployeeTrainingPrograms?: (
    employeeId: string,
    programIds: string[],
    trainingRequired: boolean,
  ) => Promise<boolean>;
  requireEmployeeRequalification?: (employeeId: string, confirm: boolean) => Promise<boolean>;
  assignEmployeeCELesson?: (
    employeeId: string,
    lessonId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
  updateEmployeeAssignmentDeadline?: (
    employeeId: string,
    assignmentId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
}

// Display metadata per role value (mirrors the backend role vocabulary).
const ROLE_META: Record<TeamRole, { label: string; badge: 'primary' | 'info' | 'neutral' }> = {
  admin: { label: 'Admin', badge: 'primary' },
  manager: { label: 'Manager', badge: 'info' },
  employee: { label: 'Employee', badge: 'neutral' },
};

const ROLE_OPTIONS: Array<{ value: TeamRole; label: string }> = [
  { value: 'employee', label: 'Employee' },
  { value: 'manager', label: 'Manager' },
  { value: 'admin', label: 'Admin' },
];

function scopeBadges(employee: TeamEmployee) {
  // Admins bypass scope checks; managers/employees are scope-gated today.
  if (employee.role === 'admin') {
    return <Badge variant="primary" size="sm">Full Access</Badge>;
  }
  return (
    <span class="flex flex-wrap gap-1">
      {employee.prospect_dialer_access && <Badge variant="info" size="sm">Prospect Dialer</Badge>}
      {employee.agent_dialer_access && <Badge variant="info" size="sm">Agent Dialer</Badge>}
      {(employee.buyer_dialer_access ?? false) && <Badge variant="info" size="sm">Buyer Dialer</Badge>}
      {!employee.prospect_dialer_access && !employee.agent_dialer_access && !(employee.buyer_dialer_access ?? false) && (
        <Badge variant="ghost" size="sm">No Dialer Access</Badge>
      )}
    </span>
  );
}

function trainingStatusMeta(employee: TeamEmployee): {
  label: string;
  variant: 'success' | 'warning' | 'info' | 'neutral' | 'error' | 'ghost';
} {
  const label =
    employee.training_display_label ||
    (employee.qualification_status === 'qualified'
      ? 'Qualified — Up to Date'
      : employee.qualification_status === 'awaiting_configuration'
        ? 'Awaiting Configuration'
        : employee.qualification_status === 'requalification_required'
          ? 'Requalification Required'
          : employee.qualification_status === 'not_required' || !employee.qualification_status
            ? 'Not Required'
            : `Initial Training — ${employee.qualification_progress_percent ?? 0}%`);
  if (
    employee.compliance_status === 'overdue' ||
    employee.qualification_status === 'requalification_required'
  ) {
    return { label, variant: 'error' };
  }
  if (employee.qualification_status === 'awaiting_configuration') {
    return { label, variant: 'warning' };
  }
  if (employee.qualification_status === 'qualified') {
    return { label, variant: employee.compliance_status === 'outstanding' ? 'info' : 'success' };
  }
  if (employee.qualification_status === 'not_required') {
    return { label, variant: employee.compliance_status === 'outstanding' ? 'info' : 'ghost' };
  }
  return { label, variant: 'info' };
}

function trainingCell(
  employee: TeamEmployee,
  onOpen?: (employee: TeamEmployee) => void,
) {
  const meta = trainingStatusMeta(employee);
  const content = (
    <span class="inline-flex flex-col items-start gap-1">
      <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
      {employee.qualification_status === 'qualified' && employee.training_qualified_at && (
        <span class="text-xs text-base-content/60">
          Qualified {new Date(employee.training_qualified_at).toLocaleDateString()}
        </span>
      )}
    </span>
  );
  if (!onOpen) return content;
  return (
    <button
      type="button"
      class="text-left cursor-pointer hover:opacity-80"
      onClick={() => onOpen(employee)}
      title="View training details"
      data-testid={`training-status-${employee.id}`}
    >
      {content}
    </button>
  );
}

/**
 * Manager dropdown for both modals. `excludeId` prevents selecting the
 * operator being edited (self-management is also rejected server-side).
 */
function ManagerSelect({
  id,
  value,
  options,
  onChange,
  disabled,
  excludeId,
}: {
  id: string;
  value: string;
  options: TeamEmployee[];
  onChange: (value: string) => void;
  disabled: boolean;
  excludeId?: string | null;
}) {
  return (
    <SelectInput
      id={id}
      value={value}
      onChange={(e) => onChange((e.target as HTMLSelectElement).value)}
      disabled={disabled}
    >
      <option value="">None</option>
      {options
        .filter((m) => m.id !== excludeId)
        .map((m) => (
          <option key={m.id} value={m.id}>
            {m.display_name}
          </option>
        ))}
    </SelectInput>
  );
}

export function AdminTeamPresenter({
  employees,
  managerOptions,
  isLoading,
  error,
  currentUserId,
  recordingsEnabled,
  isSavingRecordings,
  setRecordingsEnabled,
  autoTtsVoicemailEnabled,
  voicemailTtsMessage,
  isSavingVoicemail,
  setAutoTtsVoicemail,
  saveVoicemailMessage,
  offlineForwardNumber,
  isSavingOfflineForward,
  saveOfflineForwardNumber,
  isCreateModalOpen,
  openCreateModal,
  closeCreateModal,
  isCreating,
  createError,
  createEmployee,
  editingEmployee,
  openEdit,
  closeEdit,
  isUpdating,
  updateError,
  updateEmployee,
  busyEmployeeId,
  toggleActive,
  setReceivesInboundCalls,
  teamCatalog = { departments: [], responsibilities: [], presets: [] },
  trainingPrograms = [],
  trainingDetail = null,
  trainingDetailLoading = false,
  trainingDetailError = null,
  trainingDetailSuccess = null,
  clearTrainingDetailFeedback,
  openTrainingDetail,
  closeTrainingDetail,
  setEmployeeTrainingPrograms,
  requireEmployeeRequalification,
  assignEmployeeCELesson,
  updateEmployeeAssignmentDeadline,
}: AdminTeamPresenterProps) {
  // ── Create Employee modal form state ─────────────────────────────────────
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<TeamRole>('employee');
  const [prospectAccess, setProspectAccess] = useState(true);
  const [agentAccess, setAgentAccess] = useState(true);
  // Buyer/disposition scope is opt-in for newly created accounts.
  const [buyerAccess, setBuyerAccess] = useState(false);
  const [createDraftOfferAccess, setCreateDraftOfferAccess] = useState(false);
  const [createOfficialOfferAccess, setCreateOfficialOfferAccess] = useState(false);
  const [createManageDispositions, setCreateManageDispositions] = useState(false);
  const [createPrepareMarketing, setCreatePrepareMarketing] = useState(false);
  const [createApproveMarketing, setCreateApproveMarketing] = useState(false);
  const [createCoordinateTransactions, setCreateCoordinateTransactions] = useState(false);
  const [managerId, setManagerId] = useState('');
  const [createProgramIds, setCreateProgramIds] = useState<string[]>([]);
  // Phase 1 departmental affiliation + operational responsibilities
  // (descriptive metadata; never changes authorization).
  const [primaryDepartment, setPrimaryDepartment] = useState('acquisitions');
  const [additionalDepartments, setAdditionalDepartments] = useState<string[]>([]);
  const [createPreset, setCreatePreset] = useState('');
  const [createResponsibilities, setCreateResponsibilities] = useState<string[]>([]);

  const toggleCreateDepartment = (deptId: string) => {
    setAdditionalDepartments((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    );
  };

  const toggleCreateResponsibility = (respId: string) => {
    setCreateResponsibilities((prev) =>
      prev.includes(respId) ? prev.filter((id) => id !== respId) : [...prev, respId],
    );
  };

  const applyCreatePreset = (presetId: string) => {
    setCreatePreset(presetId);
    const preset = teamCatalog.presets.find((p) => p.id === presetId);
    if (preset) {
      setPrimaryDepartment(preset.default_department);
      setCreateResponsibilities(preset.responsibilities);
      setAdditionalDepartments((prev) => prev.filter((d) => d !== preset.default_department));
    }
  };

  const resetForm = () => {
    setPrimaryDepartment('acquisitions');
    setAdditionalDepartments([]);
    setCreatePreset('');
    setCreateResponsibilities([]);
    setFirstName('');
    setLastName('');
    setEmail('');
    setPassword('');
    setRole('employee');
    setProspectAccess(true);
    setAgentAccess(true);
    setBuyerAccess(false);
    setCreateDraftOfferAccess(false);
    setCreateOfficialOfferAccess(false);
    setCreateManageDispositions(false);
    setCreatePrepareMarketing(false);
    setCreateApproveMarketing(false);
    setCreateCoordinateTransactions(false);
    setManagerId('');
    setCreateProgramIds([]);
  };

  const toggleCreateProgram = (programId: string) => {
    setCreateProgramIds((prev) =>
      prev.includes(programId) ? prev.filter((id) => id !== programId) : [...prev, programId],
    );
  };

  const handleCloseModal = () => {
    if (isCreating) return;
    resetForm();
    closeCreateModal();
  };

  const handleCreate = async (e: Event) => {
    e.preventDefault();
    await createEmployee({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim(),
      password,
      role,
      prospect_dialer_access: prospectAccess,
      agent_dialer_access: agentAccess,
      buyer_dialer_access: buyerAccess,
      can_send_draft_offers: role === 'employee' ? createDraftOfferAccess : false,
      can_send_official_offers: role === 'employee' ? createOfficialOfferAccess : false,
      can_manage_dispositions: role !== 'admin' ? createManageDispositions : false,
      can_prepare_buyer_marketing: role !== 'admin' ? createPrepareMarketing : false,
      can_approve_buyer_marketing: role !== 'admin' ? createApproveMarketing : false,
      can_coordinate_transactions: role !== 'admin' ? createCoordinateTransactions : false,
      manager_id: role === 'employee' ? (managerId || null) : null,
      program_ids: createProgramIds,
      primary_department: primaryDepartment || null,
      additional_departments: additionalDepartments,
      responsibilities: createResponsibilities,
    });
    // The hook closes the modal on success; reset the form for next time.
    resetForm();
  };

  // ── Edit Employee modal form state ────────────────────────────────────────
  const [editRole, setEditRole] = useState<TeamRole>('employee');
  const [editProspectAccess, setEditProspectAccess] = useState(true);
  const [editAgentAccess, setEditAgentAccess] = useState(true);
  const [editBuyerAccess, setEditBuyerAccess] = useState(false);
  const [editDraftOfferAccess, setEditDraftOfferAccess] = useState(false);
  const [editOfficialOfferAccess, setEditOfficialOfferAccess] = useState(false);
  const [editManageDispositions, setEditManageDispositions] = useState(false);
  const [editPrepareMarketing, setEditPrepareMarketing] = useState(false);
  const [editApproveMarketing, setEditApproveMarketing] = useState(false);
  const [editCoordinateTransactions, setEditCoordinateTransactions] = useState(false);
  const [editManagerId, setEditManagerId] = useState('');
  const [editProgramIds, setEditProgramIds] = useState<string[]>([]);
  const [editTrainingRequired, setEditTrainingRequired] = useState(false);
  const [editPrimaryDepartment, setEditPrimaryDepartment] = useState('');
  const [editAdditionalDepartments, setEditAdditionalDepartments] = useState<string[]>([]);
  const [editResponsibilities, setEditResponsibilities] = useState<string[]>([]);

  const toggleEditDepartment = (deptId: string) => {
    setEditAdditionalDepartments((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    );
  };

  const toggleEditResponsibility = (respId: string) => {
    setEditResponsibilities((prev) =>
      prev.includes(respId) ? prev.filter((id) => id !== respId) : [...prev, respId],
    );
  };

  const toggleEditProgram = (programId: string) => {
    setEditProgramIds((prev) =>
      prev.includes(programId) ? prev.filter((id) => id !== programId) : [...prev, programId],
    );
  };

  // Re-hydrate the edit form whenever a different employee is opened.
  useEffect(() => {
    if (editingEmployee) {
      setEditRole(editingEmployee.role);
      setEditProspectAccess(editingEmployee.prospect_dialer_access);
      setEditAgentAccess(editingEmployee.agent_dialer_access);
      setEditBuyerAccess(editingEmployee.buyer_dialer_access ?? false);
      setEditDraftOfferAccess(editingEmployee.can_send_draft_offers ?? false);
      setEditOfficialOfferAccess(editingEmployee.can_send_official_offers ?? false);
      setEditManageDispositions(editingEmployee.can_manage_dispositions ?? false);
      setEditPrepareMarketing(editingEmployee.can_prepare_buyer_marketing ?? false);
      setEditApproveMarketing(editingEmployee.can_approve_buyer_marketing ?? false);
      setEditCoordinateTransactions(editingEmployee.can_coordinate_transactions ?? false);
      setEditManagerId(editingEmployee.manager_id ?? '');
      setEditProgramIds(editingEmployee.assigned_program_ids ?? []);
      setEditTrainingRequired(Boolean(editingEmployee.training_required));
      setEditPrimaryDepartment(editingEmployee.primary_department ?? '');
      setEditAdditionalDepartments(
        (editingEmployee.departments ?? []).filter(
          (d) => d !== (editingEmployee.primary_department ?? ''),
        ),
      );
      setEditResponsibilities(editingEmployee.responsibilities ?? []);
    }
  }, [editingEmployee]);

  const handleEditClose = () => {
    if (isUpdating) return;
    closeEdit();
  };

  const handleEditSave = async (e: Event) => {
    e.preventDefault();
    if (!editingEmployee) return;
    const payload: EmployeeUpdatePayload = {
      role: editRole,
      prospect_dialer_access: editProspectAccess,
      agent_dialer_access: editAgentAccess,
      buyer_dialer_access: editBuyerAccess,
      can_send_draft_offers: editRole === 'employee' ? editDraftOfferAccess : false,
      can_send_official_offers: editRole === 'employee' ? editOfficialOfferAccess : false,
      can_manage_dispositions: editRole !== 'admin' ? editManageDispositions : false,
      can_prepare_buyer_marketing: editRole !== 'admin' ? editPrepareMarketing : false,
      can_approve_buyer_marketing: editRole !== 'admin' ? editApproveMarketing : false,
      can_coordinate_transactions: editRole !== 'admin' ? editCoordinateTransactions : false,
      program_ids: editProgramIds,
      training_required: editTrainingRequired,
    };
    if (editPrimaryDepartment) {
      payload.primary_department = editPrimaryDepartment;
      payload.additional_departments = editAdditionalDepartments.filter(
        (d) => d !== editPrimaryDepartment,
      );
      payload.responsibilities = editResponsibilities;
    }
    // Only employees expose the Manager field — managers/admins leave their
    // (hidden) assignment untouched by omitting manager_id entirely.
    if (editRole === 'employee') {
      payload.manager_id = editManagerId || null;
    }
    await updateEmployee(editingEmployee.id, payload);
  };

  // ── Auto-TTS voicemail script draft ───────────────────────────────────────
  // Local draft mirrors the persisted script; edits are only persisted on Save
  // so typing never fires a PATCH per keystroke. Re-syncs after each refetch.
  const [ttsDraft, setTtsDraft] = useState(voicemailTtsMessage);
  useEffect(() => {
    setTtsDraft(voicemailTtsMessage);
  }, [voicemailTtsMessage]);
  const ttsDirty = ttsDraft.trim() !== voicemailTtsMessage.trim();

  // ── Offline forward number draft ─────────────────────────────────────────
  // Same draft-then-Save pattern as the voicemail script: typing never PATCHes
  // per keystroke, and the input re-syncs from server state after each refetch.
  const [forwardDraft, setForwardDraft] = useState(offlineForwardNumber);
  useEffect(() => {
    setForwardDraft(offlineForwardNumber);
  }, [offlineForwardNumber]);
  const forwardDirty = forwardDraft.trim() !== offlineForwardNumber.trim();
  const forwardDigits = forwardDraft.replace(/\D/g, '');
  const forwardInvalid =
    forwardDraft.trim() !== '' && (forwardDigits.length < 10 || forwardDigits.length > 15);

  return (
    <div data-testid="admin-team-page">
      <PageHeader
        title="Team Management"
        actions={
          <Button onClick={openCreateModal} testId="create-employee-btn">
            + Create Employee
          </Button>
        }
      />

      {error && (
        <Alert variant="error" className="mt-4" role="alert">
          {error}
        </Alert>
      )}

      {/* Organization telephony settings — recording is a cost switch that
          must never affect the ability to place calls. */}
      <div
        class="mt-6 bg-base-100 rounded-box shadow-sm p-4 flex flex-wrap items-center justify-between gap-4"
        data-testid="call-recording-settings"
      >
        <div>
          <div class="font-semibold">Call Recording</div>
          <p class="text-sm text-base-content/60 mt-1 max-w-md">
            Twilio records calls by default. Disable to stop recording and save
            on recording costs — placing and receiving calls is unaffected.
          </p>
        </div>
        <Toggle
          label="Record calls"
          checked={recordingsEnabled}
          onChange={setRecordingsEnabled}
          disabled={isSavingRecordings}
          size="sm"
          testId="call-recordings-toggle"
        />
      </div>

      {/* Auto-TTS voicemail drop — org-wide script for AMD-detected machines.
          Off: the operator stays on the line and leaves the voicemail. */}
      <div
        class="mt-4 bg-base-100 rounded-box shadow-sm p-4"
        data-testid="voicemail-drop-settings"
      >
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div class="font-semibold">Auto-TTS Voicemail Drop</div>
            <p class="text-sm text-base-content/60 mt-1 max-w-md">
              When a power-dialed call reaches an answering machine, play the
              script below and hang up. Turn off to stay on the line after the
              beep and leave the voicemail yourself.
            </p>
          </div>
          <Toggle
            label="Play voicemail script"
            checked={autoTtsVoicemailEnabled}
            onChange={setAutoTtsVoicemail}
            disabled={isSavingVoicemail}
            size="sm"
            testId="auto-tts-voicemail-toggle"
          />
        </div>

        {/* The script is never empty server-side (blank falls back to the
            default), so requiring a loaded value avoids flashing an empty
            textarea while the settings fetch is still in flight. */}
        {autoTtsVoicemailEnabled && voicemailTtsMessage.length > 0 && (
          <div class="mt-4 max-w-2xl" data-testid="voicemail-message-field">
            <FormField
              label="Voicemail script"
              hint="Read aloud after the beep, then the call hangs up."
            >
              <TextArea
                rows={3}
                maxLength={1000}
                value={ttsDraft}
                onInput={(e) => setTtsDraft((e.target as HTMLTextAreaElement).value)}
                disabled={isSavingVoicemail}
                data-testid="voicemail-message-input"
              />
            </FormField>
            <div class="mt-2">
              <Button
                size="sm"
                loading={isSavingVoicemail}
                disabled={!ttsDirty || ttsDraft.trim().length === 0}
                onClick={() => saveVoicemailMessage(ttsDraft.trim())}
                testId="save-voicemail-message"
              >
                Save message
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Offline call forwarding — while NO operator is online, inbound calls
          are dialed to this number (e.g. the owner's cell) instead of ringing
          the browser. The forwarded leg shows the Twilio number the caller
          dialed as its caller ID, so the receiving cell recognises the
          business line. */}
      <div
        class="mt-4 bg-base-100 rounded-box shadow-sm p-4"
        data-testid="offline-forward-settings"
      >
        <div class="font-semibold">Offline Call Forwarding</div>
        <p class="text-sm text-base-content/60 mt-1 max-w-2xl">
          When nobody is online in the CRM, inbound calls are forwarded to this
          number instead of ringing the browser. The call shows the business
          number the caller dialed as its caller ID, so it is easy to recognise.
          Leave empty to disable the overflow.
        </p>

        <div class="mt-3 flex items-end gap-4 flex-wrap max-w-2xl">
          <FormField
            label="Forward calls to"
            hint="E.g. 5559990000 — the owner's cell while the team is offline."
            error={forwardInvalid ? 'Enter a valid phone number (10–15 digits).' : undefined}
            className="flex-1 min-w-[16rem]"
          >
            <TextInput
              value={forwardDraft}
              placeholder="5559990000"
              disabled={isSavingOfflineForward}
              error={forwardInvalid}
              onInput={(e) => setForwardDraft((e.target as HTMLInputElement).value)}
              data-testid="offline-forward-input"
            />
          </FormField>
          <Button
            onClick={() => saveOfflineForwardNumber(forwardDraft.trim())}
            loading={isSavingOfflineForward}
            disabled={!forwardDirty || forwardInvalid || isSavingOfflineForward}
            testId="save-offline-forward"
          >
            Save
          </Button>
        </div>
      </div>

      <div class="mt-6 bg-base-100 rounded-box shadow-sm">
        <DataTable
          framed
          pinRows
          head={
            <>
              <th>Employee</th>
              <th>Email</th>
              <th>Role</th>
              <th>Department</th>
              <th>Manager</th>
              <th>Access Scopes</th>
              <th>Inbound Calls</th>
              <th>Training</th>
              <th>Status</th>
              <th>Actions</th>
            </>
          }
        >
          {isLoading ? (
            <TableLoadingRow colSpan={10} />
          ) : employees.length === 0 ? (
            <TableEmptyRow colSpan={10} message="No employees found." />
          ) : (
            employees.map((employee) => (
              <tr key={employee.id} class={!employee.is_active ? 'opacity-50' : ''}>
                <td class="font-medium">
                  {employee.display_name}
                  {employee.id === currentUserId && (
                    <Badge variant="ghost" size="sm" className="ml-2">You</Badge>
                  )}
                </td>
                <td>{employee.email || employee.username}</td>
                <td>
                  <Badge variant={ROLE_META[employee.role]?.badge ?? 'neutral'} size="sm">
                    {ROLE_META[employee.role]?.label ?? employee.role}
                  </Badge>
                </td>
                <td data-testid={`employee-department-${employee.id}`}>
                  {employee.primary_department ? (
                    <span class="inline-flex items-center gap-1">
                      <Badge variant="neutral" size="sm">
                        {employee.primary_department_label || employee.primary_department}
                      </Badge>
                      {(employee.departments?.length ?? 0) > 1 && (
                        <Badge variant="ghost" size="xs" title={(employee.department_labels ?? []).join(', ')}>
                          +{(employee.departments?.length ?? 1) - 1}
                        </Badge>
                      )}
                    </span>
                  ) : (
                    <span class="text-base-content/50 text-xs">Not configured</span>
                  )}
                </td>
                <td>{employee.manager_name || '-'}</td>
                <td>{scopeBadges(employee)}</td>
                <td>
                  {/* Editable for every row (including the current admin's own
                      account): opting yourself out stops your browser from
                      being rung and stops your presence blocking the offline
                      forward to the partner's cell. */}
                  <Toggle
                    label={employee.receives_inbound_calls ? 'Yes' : 'No'}
                    checked={employee.receives_inbound_calls}
                    onChange={(value) => setReceivesInboundCalls(employee, value)}
                    disabled={busyEmployeeId === employee.id}
                    size="sm"
                    testId={`receives-inbound-${employee.id}`}
                  />
                </td>
                <td>{trainingCell(employee, openTrainingDetail)}</td>
                <td>
                  <Badge variant={employee.is_active ? 'success' : 'error'} size="sm">
                    {employee.is_active ? 'Active' : 'Deactivated'}
                  </Badge>
                </td>
                <td>
                  {employee.id !== currentUserId && (
                    <div class="flex gap-2">
                      <Button
                        variant="ghost"
                        size="xs"
                        outline
                        onClick={() => openEdit(employee)}
                        testId={`edit-${employee.id}`}
                      >
                        Edit
                      </Button>
                      <Button
                        variant={employee.is_active ? 'error' : 'success'}
                        size="xs"
                        outline
                        loading={busyEmployeeId === employee.id}
                        onClick={() => toggleActive(employee)}
                        testId={`toggle-active-${employee.id}`}
                      >
                        {employee.is_active ? 'Deactivate Account' : 'Reactivate'}
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))
          )}
        </DataTable>
      </div>

      {/* Create Employee Modal */}
      <Modal
        open={isCreateModalOpen}
        onClose={handleCloseModal}
        lockClose={isCreating}
        title="Create Employee"
        testId="create-employee-modal"
      >
        {createError && (
          <Alert variant="error" className="mb-4" role="alert">
            {createError}
          </Alert>
        )}

        <form onSubmit={handleCreate}>
          <div class="grid grid-cols-2 gap-4">
            <FormField label="First Name">
              <TextInput
                id="emp-first-name"
                type="text"
                placeholder="First name"
                value={firstName}
                onInput={(e) => setFirstName((e.target as HTMLInputElement).value)}
                required
                disabled={isCreating}
              />
            </FormField>
            <FormField label="Last Name">
              <TextInput
                id="emp-last-name"
                type="text"
                placeholder="Last name"
                value={lastName}
                onInput={(e) => setLastName((e.target as HTMLInputElement).value)}
                required
                disabled={isCreating}
              />
            </FormField>
          </div>

          <FormField label="Email" className="mt-4" hint="This will be their sign-in email.">
            <TextInput
              id="emp-email"
              type="email"
              placeholder="employee@example.com"
              value={email}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              required
              disabled={isCreating}
            />
          </FormField>

          <FormField label="Password" className="mt-4" hint="Minimum 8 characters.">
            <TextInput
              id="emp-password"
              type="password"
              placeholder="Temporary password"
              value={password}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
              required
              minLength={8}
              disabled={isCreating}
            />
          </FormField>

          <FormField label="Role" className="mt-4">
            <SelectInput
              id="emp-role"
              value={role}
              onChange={(e) => setRole((e.target as HTMLSelectElement).value as TeamRole)}
              disabled={isCreating}
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </SelectInput>
          </FormField>

          {/* Manager assignment is only relevant for employee accounts */}
          {role === 'employee' && (
            <FormField
              label="Manager"
              className="mt-4"
              hint="Optional — assign this employee to an active manager or admin."
            >
              <ManagerSelect
                id="emp-manager"
                value={managerId}
                options={managerOptions}
                onChange={setManagerId}
                disabled={isCreating}
              />
            </FormField>
          )}

          {/* Access scopes apply to employees and managers; admins always have full access */}
          {role !== 'admin' && (
            <div class="mt-4 p-3 rounded-box bg-base-200">
              <div class="text-sm font-semibold mb-2">Access Scopes</div>
              <Toggle
                label="Prospect Dialer Access"
                checked={prospectAccess}
                onChange={setProspectAccess}
                disabled={isCreating}
                size="sm"
              />
              <Toggle
                label="Agent Dialer Access"
                checked={agentAccess}
                onChange={setAgentAccess}
                disabled={isCreating}
                size="sm"
                className="mt-1"
              />
              <Toggle
                label="Buyer / Disposition Access"
                checked={buyerAccess}
                onChange={setBuyerAccess}
                disabled={isCreating}
                size="sm"
                className="mt-1"
              />
              {role === 'employee' && (
                <div class="mt-3 pt-2 border-t border-base-300" data-testid="create-offer-permissions">
                  <div class="text-xs font-semibold text-base-content/70 mb-1">
                    Offer Dispatch Permissions (explicit grants)
                  </div>
                  <Toggle
                    label="Send Draft Offers"
                    checked={createDraftOfferAccess}
                    onChange={setCreateDraftOfferAccess}
                    disabled={isCreating}
                    size="sm"
                    testId="create-can-send-draft-offers"
                  />
                  <Toggle
                    label="Send Official Offers"
                    checked={createOfficialOfferAccess}
                    onChange={setCreateOfficialOfferAccess}
                    disabled={isCreating}
                    size="sm"
                    className="mt-1"
                    testId="create-can-send-official-offers"
                  />
                  <p class="text-xs text-base-content/60 mt-1">
                    Independently grantable capabilities. Role presets never grant offer dispatch automatically.
                  </p>
                </div>
              )}
              {(
                <div class="mt-3 pt-2 border-t border-base-300" data-testid="create-department-permissions">
                  <div class="text-xs font-semibold text-base-content/70 mb-1">
                    Departmental Deal Permissions (explicit grants)
                  </div>
                  <Toggle
                    label="Manage Dispositions"
                    checked={createManageDispositions}
                    onChange={setCreateManageDispositions}
                    disabled={isCreating}
                    size="sm"
                    testId="create-can-manage-dispositions"
                  />
                  <Toggle
                    label="Coordinate Transactions (TC)"
                    checked={createCoordinateTransactions}
                    onChange={setCreateCoordinateTransactions}
                    disabled={isCreating}
                    size="sm"
                    className="mt-1"
                    testId="create-can-coordinate-transactions"
                  />
                  <Toggle
                    label="Prepare Buyer Marketing"
                    checked={createPrepareMarketing}
                    onChange={setCreatePrepareMarketing}
                    disabled={isCreating}
                    size="sm"
                    className="mt-1"
                    testId="create-can-prepare-buyer-marketing"
                  />
                  <Toggle
                    label="Approve Buyer Marketing"
                    checked={createApproveMarketing}
                    onChange={setCreateApproveMarketing}
                    disabled={isCreating}
                    size="sm"
                    className="mt-1"
                    testId="create-can-approve-buyer-marketing"
                  />
                  <p class="text-xs text-base-content/60 mt-1">
                    Departmental responsibilities are independently grantable and never follow role or responsibility presets.
                  </p>
                </div>
              )}
              <p class="text-xs text-base-content/60 mt-2">
                Independent scopes: acquisition staff can have prospect access
                without buyer access, and disposition staff can have buyer access
                without seller data.
              </p>
            </div>
          )}

          {/* Phase 1: departmental affiliation + operational responsibilities.
              Descriptive metadata only for now — never changes access scopes. */}
          <div class="mt-4 p-3 rounded-box bg-base-200" data-testid="create-departments">
            <div class="text-sm font-semibold mb-2">Department &amp; Responsibilities</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Primary Department" hint="Required for new employees.">
                <SelectInput
                  id="create-primary-department"
                  value={primaryDepartment}
                  onChange={(e) => setPrimaryDepartment((e.target as HTMLSelectElement).value)}
                  disabled={isCreating}
                  data-testid="create-primary-department-select"
                >
                  <option value="">Select department…</option>
                  {(teamCatalog.departments.length > 0
                    ? teamCatalog.departments
                    : [
                        { id: 'acquisitions', label: 'Acquisitions' },
                        { id: 'dispositions', label: 'Dispositions' },
                        { id: 'transaction_coordination', label: 'Transaction Coordination' },
                        { id: 'administration', label: 'Administration' },
                      ]
                  ).map((dept) => (
                    <option key={dept.id} value={dept.id}>{dept.label}</option>
                  ))}
                </SelectInput>
              </FormField>
              <FormField
                label="Responsibility Preset"
                hint="Optional starting point; responsibilities stay editable."
              >
                <SelectInput
                  id="create-responsibility-preset"
                  value={createPreset}
                  onChange={(e) => applyCreatePreset((e.target as HTMLSelectElement).value)}
                  disabled={isCreating}
                  data-testid="create-preset-select"
                >
                  <option value="">No preset</option>
                  {teamCatalog.presets.map((preset) => (
                    <option key={preset.id} value={preset.id}>{preset.label}</option>
                  ))}
                </SelectInput>
              </FormField>
            </div>
            <div class="mt-3">
              <div class="text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Additional Departments
              </div>
              <div class="flex flex-wrap gap-3">
                {teamCatalog.departments
                  .filter((dept) => dept.id !== primaryDepartment)
                  .map((dept) => (
                    <label key={dept.id} class="flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        class="checkbox checkbox-xs"
                        checked={additionalDepartments.includes(dept.id)}
                        onChange={() => toggleCreateDepartment(dept.id)}
                        disabled={isCreating}
                      />
                      {dept.label}
                    </label>
                  ))}
              </div>
            </div>
            {teamCatalog.responsibilities.length > 0 && (
              <div class="mt-3">
                <div class="text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                  Responsibilities
                </div>
                <div class="space-y-2 max-h-40 overflow-y-auto">
                  {teamCatalog.departments.map((dept) => {
                    const deptResps = teamCatalog.responsibilities.filter(
                      (r) => r.department_id === dept.id,
                    );
                    if (deptResps.length === 0) return null;
                    return (
                      <div key={dept.id}>
                        <div class="text-xs text-base-content/60">{dept.label}</div>
                        <div class="flex flex-wrap gap-x-3 gap-y-1">
                          {deptResps.map((resp) => (
                            <label key={resp.id} class="flex items-center gap-1.5 text-sm">
                              <input
                                type="checkbox"
                                class="checkbox checkbox-xs"
                                checked={createResponsibilities.includes(resp.id)}
                                onChange={() => toggleCreateResponsibility(resp.id)}
                                disabled={isCreating}
                              />
                              {resp.label}
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <p class="text-xs text-base-content/60 mt-2">
              Departmental affiliation and responsibilities describe operational
              focus; existing roles, access scopes and Academy requirements still apply.
            </p>
          </div>

          {/* DBA Academy training program enrollment. Required training is
              independent from role/permission scopes. */}
          {trainingPrograms.length > 0 && (
            <div class="mt-4 p-3 rounded-box bg-base-200" data-testid="create-training-programs">
              <div class="text-sm font-semibold mb-2">Training Programs</div>
              <div class="space-y-1 max-h-40 overflow-y-auto">
                {trainingPrograms.map((program) => (
                  <label key={program.id} class="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={createProgramIds.includes(program.id)}
                      onChange={() => toggleCreateProgram(program.id)}
                      disabled={isCreating}
                    />
                    <span>{program.title}</span>
                    {!program.is_published && <Badge variant="warning" size="xs">Unpublished</Badge>}
                  </label>
                ))}
              </div>
              <p class="text-xs text-base-content/60 mt-2">
                New employee accounts are enrolled in mandatory training. If no programs are
                selected, the employee remains training-restricted and awaits curriculum assignment.
              </p>
            </div>
          )}

          <div class="modal-action">
            <Button variant="ghost" onClick={handleCloseModal} disabled={isCreating}>
              Cancel
            </Button>
            <Button type="submit" loading={isCreating} testId="create-employee-submit">
              Create Employee
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Employee Modal */}
      <Modal
        open={editingEmployee !== null}
        onClose={handleEditClose}
        lockClose={isUpdating}
        title={`Edit ${editingEmployee?.display_name ?? ''}`}
        testId="edit-employee-modal"
      >
        {updateError && (
          <Alert variant="error" className="mb-4" role="alert">
            {updateError}
          </Alert>
        )}

        <form onSubmit={handleEditSave}>
          <FormField label="Role">
            <SelectInput
              id="edit-role"
              value={editRole}
              onChange={(e) => setEditRole((e.target as HTMLSelectElement).value as TeamRole)}
              disabled={isUpdating}
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </SelectInput>
          </FormField>

          {/* Manager assignment is only relevant for employee accounts; the
              operator being edited is excluded from its own options. */}
          {editRole === 'employee' && (
            <FormField
              label="Manager"
              className="mt-4"
              hint="Assign to an active manager or admin — or pick None to clear."
            >
              <ManagerSelect
                id="edit-manager"
                value={editManagerId}
                options={managerOptions}
                onChange={setEditManagerId}
                disabled={isUpdating}
                excludeId={editingEmployee?.id}
              />
            </FormField>
          )}

          {editRole !== 'admin' && (
            <div class="mt-4 p-3 rounded-box bg-base-200">
              <div class="text-sm font-semibold mb-2">Access Scopes</div>
              <Toggle
                label="Prospect Dialer Access"
                checked={editProspectAccess}
                onChange={setEditProspectAccess}
                disabled={isUpdating}
                size="sm"
              />
              <Toggle
                label="Agent Dialer Access"
                checked={editAgentAccess}
                onChange={setEditAgentAccess}
                disabled={isUpdating}
                size="sm"
                className="mt-1"
              />
              <Toggle
                label="Buyer / Disposition Access"
                checked={editBuyerAccess}
                onChange={setEditBuyerAccess}
                disabled={isUpdating}
                size="sm"
                className="mt-1"
              />
              {editRole === 'employee' && (
                <div class="mt-3 pt-2 border-t border-base-300" data-testid="edit-offer-permissions">
                  <div class="text-xs font-semibold text-base-content/70 mb-1">
                    Offer Dispatch Permissions (explicit grants)
                  </div>
                  <Toggle
                    label="Send Draft Offers"
                    checked={editDraftOfferAccess}
                    onChange={setEditDraftOfferAccess}
                    disabled={isUpdating}
                    size="sm"
                    testId="edit-can-send-draft-offers"
                  />
                  <Toggle
                    label="Send Official Offers"
                    checked={editOfficialOfferAccess}
                    onChange={setEditOfficialOfferAccess}
                    disabled={isUpdating}
                    size="sm"
                    className="mt-1"
                    testId="edit-can-send-official-offers"
                  />
                  <p class="text-xs text-base-content/60 mt-1">
                    Administrators can grant either or both capabilities. They do not grant admin, team or unrelated opportunity access.
                  </p>
                </div>
              )}
              {(
                <div class="mt-3 pt-2 border-t border-base-300" data-testid="edit-department-permissions">
                  <div class="text-xs font-semibold text-base-content/70 mb-1">
                    Departmental Deal Permissions (explicit grants)
                  </div>
                  <Toggle
                    label="Manage Dispositions"
                    checked={editManageDispositions}
                    onChange={setEditManageDispositions}
                    disabled={isUpdating}
                    size="sm"
                    testId="edit-can-manage-dispositions"
                  />
                  <Toggle
                    label="Coordinate Transactions (TC)"
                    checked={editCoordinateTransactions}
                    onChange={setEditCoordinateTransactions}
                    disabled={isUpdating}
                    size="sm"
                    className="mt-1"
                    testId="edit-can-coordinate-transactions"
                  />
                  <Toggle
                    label="Prepare Buyer Marketing"
                    checked={editPrepareMarketing}
                    onChange={setEditPrepareMarketing}
                    disabled={isUpdating}
                    size="sm"
                    className="mt-1"
                    testId="edit-can-prepare-buyer-marketing"
                  />
                  <Toggle
                    label="Approve Buyer Marketing"
                    checked={editApproveMarketing}
                    onChange={setEditApproveMarketing}
                    disabled={isUpdating}
                    size="sm"
                    className="mt-1"
                    testId="edit-can-approve-buyer-marketing"
                  />
                  <p class="text-xs text-base-content/60 mt-1">
                    Employees and managers may hold either or both departmental responsibilities. Grants never change role or unrelated scope.
                  </p>
                </div>
              )}
              <p class="text-xs text-base-content/60 mt-2">
                Prospect, agent and buyer access are independent. Administrators
                always retain full access.
              </p>
            </div>
          )}

          {/* Phase 1: departmental affiliation + operational responsibilities
              (admin-editable; descriptive metadata only). */}
          <div class="mt-4 p-3 rounded-box bg-base-200" data-testid="edit-departments">
            <div class="text-sm font-semibold mb-2">Department &amp; Responsibilities</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                label="Primary Department"
                hint="Legacy accounts may stay unconfigured until explicitly set."
              >
                <SelectInput
                  id="edit-primary-department"
                  value={editPrimaryDepartment}
                  onChange={(e) => setEditPrimaryDepartment((e.target as HTMLSelectElement).value)}
                  disabled={isUpdating}
                  data-testid="edit-primary-department-select"
                >
                  <option value="">Not configured</option>
                  {(teamCatalog.departments.length > 0
                    ? teamCatalog.departments
                    : [
                        { id: 'acquisitions', label: 'Acquisitions' },
                        { id: 'dispositions', label: 'Dispositions' },
                        { id: 'transaction_coordination', label: 'Transaction Coordination' },
                        { id: 'administration', label: 'Administration' },
                      ]
                  ).map((dept) => (
                    <option key={dept.id} value={dept.id}>{dept.label}</option>
                  ))}
                </SelectInput>
              </FormField>
              <FormField
                label="Responsibility Preset"
                hint="Selecting a preset replaces the responsibility checklist below."
              >
                <SelectInput
                  id="edit-responsibility-preset"
                  value=""
                  onChange={(e) => {
                    const presetId = (e.target as HTMLSelectElement).value;
                    const preset = teamCatalog.presets.find((p) => p.id === presetId);
                    if (!preset) return;
                    const customized =
                      editResponsibilities.length > 0 &&
                      editResponsibilities.slice().sort().join(',') !==
                        preset.responsibilities.slice().sort().join(',');
                    if (
                      customized &&
                      !confirm(
                        `Replace ${editingEmployee?.display_name ?? 'this employee'}'s customized responsibilities with the ${preset.label} preset?`,
                      )
                    ) {
                      (e.target as HTMLSelectElement).value = '';
                      return;
                    }
                    setEditPrimaryDepartment(preset.default_department);
                    setEditAdditionalDepartments((prev) =>
                      prev.filter((d) => d !== preset.default_department),
                    );
                    setEditResponsibilities(preset.responsibilities);
                    (e.target as HTMLSelectElement).value = '';
                  }}
                  disabled={isUpdating}
                  data-testid="edit-preset-select"
                >
                  <option value="">Choose a preset…</option>
                  {teamCatalog.presets.map((preset) => (
                    <option key={preset.id} value={preset.id}>{preset.label}</option>
                  ))}
                </SelectInput>
              </FormField>
            </div>
            {editPrimaryDepartment && (
              <>
                <div class="mt-3">
                  <div class="text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                    Additional Departments
                  </div>
                  <div class="flex flex-wrap gap-3">
                    {teamCatalog.departments
                      .filter((dept) => dept.id !== editPrimaryDepartment)
                      .map((dept) => (
                        <label key={dept.id} class="flex items-center gap-1.5 text-sm">
                          <input
                            type="checkbox"
                            class="checkbox checkbox-xs"
                            checked={editAdditionalDepartments.includes(dept.id)}
                            onChange={() => toggleEditDepartment(dept.id)}
                            disabled={isUpdating}
                          />
                          {dept.label}
                        </label>
                      ))}
                  </div>
                </div>
                {teamCatalog.responsibilities.length > 0 && (
                  <div class="mt-3">
                    <div class="text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                      Responsibilities
                    </div>
                    <div class="space-y-2 max-h-40 overflow-y-auto">
                      {teamCatalog.departments.map((dept) => {
                        const deptResps = teamCatalog.responsibilities.filter(
                          (r) => r.department_id === dept.id,
                        );
                        if (deptResps.length === 0) return null;
                        return (
                          <div key={dept.id}>
                            <div class="text-xs text-base-content/60">{dept.label}</div>
                            <div class="flex flex-wrap gap-x-3 gap-y-1">
                              {deptResps.map((resp) => (
                                <label key={resp.id} class="flex items-center gap-1.5 text-sm">
                                  <input
                                    type="checkbox"
                                    class="checkbox checkbox-xs"
                                    checked={editResponsibilities.includes(resp.id)}
                                    onChange={() => toggleEditResponsibility(resp.id)}
                                    disabled={isUpdating}
                                  />
                                  {resp.label}
                                </label>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* DBA Academy training enrollment / mandatory training controls. */}
          <div class="mt-4 p-3 rounded-box bg-base-200" data-testid="edit-training-programs">
            <div class="text-sm font-semibold mb-2">DBA Academy Training</div>
            {trainingPrograms.length > 0 && (
              <div class="space-y-1 max-h-40 overflow-y-auto">
                {trainingPrograms.map((program) => (
                  <label key={program.id} class="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={editProgramIds.includes(program.id)}
                      onChange={() => toggleEditProgram(program.id)}
                      disabled={isUpdating}
                    />
                    <span>{program.title}</span>
                    {!program.is_published && <Badge variant="warning" size="xs">Unpublished</Badge>}
                  </label>
                ))}
              </div>
            )}
            <Toggle
              label="Require qualification for production access"
              checked={editTrainingRequired}
              onChange={setEditTrainingRequired}
              disabled={isUpdating}
              size="sm"
              className="mt-2"
            />
            <p class="text-xs text-base-content/60 mt-1">
              Assigning programs does not restrict production access or revoke an existing
              qualification. Use the Training column to view details, adjust continuing
              education deadlines or explicitly require requalification.
            </p>
          </div>

          <div class="modal-action">
            <Button variant="ghost" onClick={handleEditClose} disabled={isUpdating}>
              Cancel
            </Button>
            <Button type="submit" loading={isUpdating} testId="edit-employee-submit">
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {trainingDetailLoading && (
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-base-300/40">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      )}
      {trainingDetailError && !trainingDetail && (
        <Alert variant="error" className="mt-4" role="alert">
          {trainingDetailError}
        </Alert>
      )}
      {trainingDetail && closeTrainingDetail && (
        <AcademyEmployeeDetailModal
          detail={trainingDetail}
          isSaving={isUpdating}
          saveError={trainingDetailError}
          saveSuccess={trainingDetailSuccess}
          onClearFeedback={clearTrainingDetailFeedback}
          onClose={closeTrainingDetail}
          onSavePrograms={(programIds, trainingRequired) =>
            setEmployeeTrainingPrograms
              ? setEmployeeTrainingPrograms(
                  trainingDetail.employee.id,
                  programIds,
                  trainingRequired,
                )
              : Promise.resolve(false)
          }
          onRequireRequalification={(confirm) =>
            requireEmployeeRequalification
              ? requireEmployeeRequalification(trainingDetail.employee.id, confirm)
              : Promise.resolve(false)
          }
          onAssignCELesson={(lessonId, deadline) =>
            assignEmployeeCELesson
              ? assignEmployeeCELesson(trainingDetail.employee.id, lessonId, deadline)
              : Promise.resolve(false)
          }
          onUpdateAssignmentDeadline={(assignmentId, deadline) =>
            updateEmployeeAssignmentDeadline
              ? updateEmployeeAssignmentDeadline(
                  trainingDetail.employee.id,
                  assignmentId,
                  deadline,
                )
              : Promise.resolve(false)
          }
        />
      )}
    </div>
  );
}
