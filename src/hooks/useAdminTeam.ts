/**
 * frontend/src/hooks/useAdminTeam.ts
 *
 * All state, side effects, and API interactions for the ADMIN Team
 * Management page (/admin/team): employee list, create/edit modals,
 * and account activation toggles.
 */

import { useCallback, useMemo, useState } from 'preact/hooks';
import {
  apiGetTeam,
  apiCreateEmployee,
  apiUpdateEmployee,
  apiGetOrgSettings,
  apiUpdateOrgSettings,
  apiGetAcademyAdminPrograms,
  apiGetAcademyAdminEmployee,
  apiSetAcademyEmployeePrograms,
  apiRequireAcademyRequalification,
  apiAssignAcademyCELesson,
  apiUpdateAcademyAssignmentDeadline,
  apiGetTeamCatalog,
  apiGetDeactivationImpact,
  APIError,
  type EmployeeCreatePayload,
  type EmployeeUpdatePayload,
  type TeamEmployee,
  type TeamCatalogResponse,
} from '../api/client';
import type {
  AcademyAdminProgram,
  AcademyDeadlinePayload,
  AcademyEmployeeDetail,
} from '../lib/academy';
import { authState } from '../lib/auth';
import { useApiData } from './useApiData';

export interface UseAdminTeamResult {
  employees: TeamEmployee[];
  /** Fixed department/responsibility/preset catalog for the Team forms. */
  teamCatalog: TeamCatalogResponse;
  /** Active admin/manager operators â€” options for the Manager dropdowns. */
  managerOptions: TeamEmployee[];
  isLoading: boolean;
  error: string | null;
  currentUserId: string | null;
  // Organization telephony settings (call-recording toggle)
  recordingsEnabled: boolean;
  isSavingRecordings: boolean;
  setRecordingsEnabled: (enabled: boolean) => Promise<void>;
  // Organization voicemail-drop settings (auto-TTS toggle + script)
  autoTtsVoicemailEnabled: boolean;
  voicemailTtsMessage: string;
  isSavingVoicemail: boolean;
  setAutoTtsVoicemail: (enabled: boolean) => Promise<void>;
  saveVoicemailMessage: (message: string) => Promise<void>;
  // Organization offline call-forwarding (no one online -> dial this number)
  offlineForwardNumber: string;
  isSavingOfflineForward: boolean;
  saveOfflineForwardNumber: (number: string) => Promise<void>;
  // Create-employee modal
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  isCreating: boolean;
  createError: string | null;
  createEmployee: (payload: EmployeeCreatePayload) => Promise<void>;
  // Edit-employee modal
  editingEmployee: TeamEmployee | null;
  openEdit: (employee: TeamEmployee) => void;
  closeEdit: () => void;
  isUpdating: boolean;
  updateError: string | null;
  updateEmployee: (employeeId: string, payload: EmployeeUpdatePayload) => Promise<void>;
  // Activation toggle
  busyEmployeeId: string | null;
  toggleActive: (employee: TeamEmployee) => Promise<void>;
  // Inbound-call eligibility (who is rung / counted as online for forwarding)
  setReceivesInboundCalls: (employee: TeamEmployee, value: boolean) => Promise<void>;
  // DBA Academy training integration
  trainingPrograms: AcademyAdminProgram[];
  trainingDetail: AcademyEmployeeDetail | null;
  trainingDetailLoading: boolean;
  trainingDetailError: string | null;
  trainingDetailSuccess: string | null;
  clearTrainingDetailFeedback: () => void;
  openTrainingDetail: (employee: TeamEmployee) => Promise<void>;
  closeTrainingDetail: () => void;
  setEmployeeTrainingPrograms: (
    employeeId: string,
    programIds: string[],
    trainingRequired: boolean,
  ) => Promise<boolean>;
  requireEmployeeRequalification: (employeeId: string, confirm: boolean) => Promise<boolean>;
  assignEmployeeCELesson: (
    employeeId: string,
    lessonId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
  updateEmployeeAssignmentDeadline: (
    employeeId: string,
    assignmentId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
}

export function useAdminTeam(): UseAdminTeamResult {
  const {
    data: employeesData,
    error,
    isLoading,
    refetch,
  } = useApiData<TeamEmployee[]>(() => apiGetTeam(), []);

  const employees = employeesData ?? [];

  // DBA Academy programs offered in the create/edit employee modals.
  const { data: trainingProgramsData } = useApiData<AcademyAdminProgram[]>(
    () => apiGetAcademyAdminPrograms(false),
    [],
  );
  const trainingPrograms = trainingProgramsData ?? [];
  const { data: teamCatalogData } = useApiData<TeamCatalogResponse>(
    () => apiGetTeamCatalog(),
    [],
  );
  const teamCatalog: TeamCatalogResponse = teamCatalogData ?? {
    departments: [],
    responsibilities: [],
    presets: [],
  };
  const [trainingDetail, setTrainingDetail] = useState<AcademyEmployeeDetail | null>(null);
  const [trainingDetailLoading, setTrainingDetailLoading] = useState(false);
  const [trainingDetailError, setTrainingDetailError] = useState<string | null>(null);
  const [trainingDetailSuccess, setTrainingDetailSuccess] = useState<string | null>(null);

  // Org telephony settings. Defaults to enabled so the toggles never render
  // off while their settings row is still loading.
  const {
    data: settingsData,
    refetch: refetchSettings,
  } = useApiData(() => apiGetOrgSettings(), []);
  const recordingsEnabled = settingsData?.call_recordings_enabled ?? true;
  const autoTtsVoicemailEnabled = settingsData?.auto_tts_voicemail_enabled ?? true;
  const voicemailTtsMessage = settingsData?.voicemail_tts_message ?? '';
  const offlineForwardNumber = settingsData?.offline_forward_number ?? '';
  const [isSavingRecordings, setIsSavingRecordings] = useState(false);
  const [isSavingVoicemail, setIsSavingVoicemail] = useState(false);
  const [isSavingOfflineForward, setIsSavingOfflineForward] = useState(false);

  const setRecordingsEnabled = useCallback(
    async (enabled: boolean) => {
      setIsSavingRecordings(true);
      try {
        await apiUpdateOrgSettings({ call_recordings_enabled: enabled });
        await refetchSettings();
      } catch (err) {
        alert(err instanceof APIError ? err.message : 'Failed to update recording settings.');
      } finally {
        setIsSavingRecordings(false);
      }
    },
    [refetchSettings],
  );

  const setAutoTtsVoicemail = useCallback(
    async (enabled: boolean) => {
      setIsSavingVoicemail(true);
      try {
        await apiUpdateOrgSettings({ auto_tts_voicemail_enabled: enabled });
        await refetchSettings();
      } catch (err) {
        alert(err instanceof APIError ? err.message : 'Failed to update voicemail settings.');
      } finally {
        setIsSavingVoicemail(false);
      }
    },
    [refetchSettings],
  );

  const saveVoicemailMessage = useCallback(
    async (message: string) => {
      setIsSavingVoicemail(true);
      try {
        await apiUpdateOrgSettings({ voicemail_tts_message: message });
        await refetchSettings();
      } catch (err) {
        alert(err instanceof APIError ? err.message : 'Failed to save voicemail message.');
      } finally {
        setIsSavingVoicemail(false);
      }
    },
    [refetchSettings],
  );

  const saveOfflineForwardNumber = useCallback(
    async (number: string) => {
      setIsSavingOfflineForward(true);
      try {
        // Empty string is a deliberate "disable the overflow" — the backend
        // accepts "" to clear and validates any non-empty value.
        await apiUpdateOrgSettings({ offline_forward_number: number.trim() });
        await refetchSettings();
      } catch (err) {
        alert(err instanceof APIError ? err.message : 'Failed to save the offline forward number.');
      } finally {
        setIsSavingOfflineForward(false);
      }
    },
    [refetchSettings],
  );

  // Only active managers/admins can be assigned as someone's manager — the
  // backend re-validates, this just keeps the dropdown truthful.
  const managerOptions = useMemo(
    () =>
      employees
        .filter((e) => e.is_active && (e.role === 'manager' || e.role === 'admin'))
        .sort((a, b) => a.display_name.localeCompare(b.display_name)),
    [employees],
  );

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyEmployeeId, setBusyEmployeeId] = useState<string | null>(null);

  const [editingEmployee, setEditingEmployee] = useState<TeamEmployee | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const openCreateModal = useCallback(() => {
    setCreateError(null);
    setIsCreateModalOpen(true);
  }, []);

  const closeCreateModal = useCallback(() => {
    setIsCreateModalOpen(false);
    setCreateError(null);
  }, []);

  const createEmployee = useCallback(
    async (payload: EmployeeCreatePayload) => {
      setIsCreating(true);
      setCreateError(null);
      try {
        await apiCreateEmployee(payload);
        setIsCreateModalOpen(false);
        await refetch();
      } catch (err) {
        setCreateError(err instanceof APIError ? err.message : 'Failed to create employee.');
      } finally {
        setIsCreating(false);
      }
    },
    [refetch],
  );

  const openEdit = useCallback((employee: TeamEmployee) => {
    setUpdateError(null);
    setEditingEmployee(employee);
  }, []);

  const closeEdit = useCallback(() => {
    setEditingEmployee(null);
    setUpdateError(null);
  }, []);

  const updateEmployee = useCallback(
    async (employeeId: string, payload: EmployeeUpdatePayload) => {
      setIsUpdating(true);
      setUpdateError(null);
      try {
        await apiUpdateEmployee(employeeId, payload);
        closeEdit();
        await refetch();
      } catch (err) {
        setUpdateError(err instanceof APIError ? err.message : 'Failed to update employee.');
      } finally {
        setIsUpdating(false);
      }
    },
    [refetch, closeEdit],
  );

  const toggleActive = useCallback(
    async (employee: TeamEmployee) => {
      const action = employee.is_active ? 'deactivate' : 'reactivate';
      if (employee.is_active) {
        // Deactivation warning: relationships, assignments and follow-ups
        // survive deactivation and are never silently redistributed.
        let warning = `Are you sure you want to ${action} ${employee.display_name}?`;
        try {
          const impact = await apiGetDeactivationImpact(employee.id);
          if (
            impact.owned_agents ||
            impact.owned_buyers ||
            impact.assigned_leads ||
            impact.outstanding_follow_ups ||
            impact.assigned_conversations
          ) {
            warning =
              `Deactivating ${employee.display_name} will NOT delete or redistribute their relationships. ` +
              `Affected records: ${impact.owned_agents} owned agent relationship(s), ` +
              `${impact.owned_buyers} owned buyer relationship(s), ` +
              `${impact.assigned_leads} assigned lead(s) (${impact.assigned_prospects} prospect(s)), ` +
              `${impact.outstanding_follow_ups} outstanding follow-up(s), ` +
              `${impact.assigned_conversations} assigned conversation(s). ` +
              `Reassign them from the Agents, Buyers and Prospects pages (Inactive Owners / Inactive Representatives filters). ` +
              `Continue?`;
          }
        } catch {
          // Impact summary is advisory; fall back to the standard confirmation.
        }
        if (!confirm(warning)) return;
      } else if (!confirm(`Are you sure you want to ${action} ${employee.display_name}?`)) {
        return;
      }
      let returnUntouched = false;
      if (employee.is_active) {
        returnUntouched = confirm(
          `Return ${employee.display_name}'s genuinely untouched allocations to Shared Inventory?\n\n` +
          'OK = return untouched allocations (recommended). Cancel = keep all allocations and review inactive-owner records in Workload. ' +
          'Worked contacts and established relationships are never released automatically.',
        );
      }
      setBusyEmployeeId(employee.id);
      try {
        await apiUpdateEmployee(employee.id, {
          is_active: !employee.is_active,
          ...(employee.is_active ? { return_untouched_allocations: returnUntouched } : {}),
        });
        await refetch();
      } catch (err) {
        alert(err instanceof APIError ? err.message : `Failed to ${action} employee.`);
      } finally {
        setBusyEmployeeId(null);
      }
    },
    [refetch],
  );

  // Inbound-call eligibility. Deliberately NOT part of the self-hidden Edit
  // modal: an admin must be able to opt THEIR OWN account out (an app/ops
  // admin whose presence should never block offline forwarding).
  const setReceivesInboundCalls = useCallback(
    async (employee: TeamEmployee, value: boolean) => {
      setBusyEmployeeId(employee.id);
      try {
        await apiUpdateEmployee(employee.id, { receives_inbound_calls: value });
        await refetch();
      } catch (err) {
        alert(
          err instanceof APIError
            ? err.message
            : 'Failed to update inbound-call setting.',
        );
      } finally {
        setBusyEmployeeId(null);
      }
    },
    [refetch],
  );

  const clearTrainingDetailFeedback = useCallback(() => {
    setTrainingDetailError(null);
    setTrainingDetailSuccess(null);
  }, []);

  const openTrainingDetail = useCallback(async (employee: TeamEmployee) => {
    setTrainingDetailError(null);
    setTrainingDetailSuccess(null);
    setTrainingDetailLoading(true);
    try {
      const detail = await apiGetAcademyAdminEmployee(employee.id);
      setTrainingDetail(detail);
    } catch (err) {
      setTrainingDetailError(
        err instanceof APIError ? err.message : 'Failed to load training details.',
      );
    } finally {
      setTrainingDetailLoading(false);
    }
  }, []);

  const closeTrainingDetail = useCallback(() => {
    setTrainingDetail(null);
    setTrainingDetailError(null);
    setTrainingDetailSuccess(null);
  }, []);

  const setEmployeeTrainingPrograms = useCallback(
    async (employeeId: string, programIds: string[], trainingRequired: boolean) => {
      setIsUpdating(true);
      setTrainingDetailError(null);
      setTrainingDetailSuccess(null);
      try {
        const detail = await apiSetAcademyEmployeePrograms(employeeId, {
          program_ids: programIds,
          training_required: trainingRequired,
        });
        setTrainingDetail(detail);
        setTrainingDetailSuccess('Training assignments saved.');
        await refetch();
        return true;
      } catch (err) {
        const text =
          err instanceof APIError ? err.message : 'Failed to update training assignments.';
        setTrainingDetailError(text);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [refetch],
  );

  const requireEmployeeRequalification = useCallback(
    async (employeeId: string, confirm: boolean) => {
      setIsUpdating(true);
      setTrainingDetailError(null);
      setTrainingDetailSuccess(null);
      try {
        const detail = await apiRequireAcademyRequalification(employeeId, undefined, confirm);
        setTrainingDetail(detail);
        setTrainingDetailSuccess('Requalification is now required for this employee.');
        await refetch();
        return true;
      } catch (err) {
        const text =
          err instanceof APIError ? err.message : 'Failed to require requalification.';
        setTrainingDetailError(text);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [refetch],
  );

  const assignEmployeeCELesson = useCallback(
    async (employeeId: string, lessonId: string, deadline: AcademyDeadlinePayload) => {
      setIsUpdating(true);
      setTrainingDetailError(null);
      setTrainingDetailSuccess(null);
      try {
        const detail = await apiAssignAcademyCELesson(employeeId, {
          lesson_id: lessonId,
          ...deadline,
        });
        setTrainingDetail(detail);
        setTrainingDetailSuccess('Continuing education lesson assigned.');
        await refetch();
        return true;
      } catch (err) {
        const text =
          err instanceof APIError
            ? err.message
            : 'Failed to assign continuing education lesson.';
        setTrainingDetailError(text);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [refetch],
  );

  const updateEmployeeAssignmentDeadline = useCallback(
    async (employeeId: string, assignmentId: string, deadline: AcademyDeadlinePayload) => {
      setIsUpdating(true);
      setTrainingDetailError(null);
      setTrainingDetailSuccess(null);
      try {
        const detail = await apiUpdateAcademyAssignmentDeadline(
          employeeId,
          assignmentId,
          deadline,
        );
        setTrainingDetail(detail);
        setTrainingDetailSuccess('Continuing education deadline updated.');
        await refetch();
        return true;
      } catch (err) {
        const text =
          err instanceof APIError
            ? err.message
            : 'Failed to update continuing education deadline.';
        setTrainingDetailError(text);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [refetch],
  );

  return {
    employees,
    teamCatalog,
    managerOptions,
    isLoading,
    error,
    currentUserId: authState.value.profile?.id ?? null,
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
    trainingPrograms,
    trainingDetail,
    trainingDetailLoading,
    trainingDetailError,
    trainingDetailSuccess,
    clearTrainingDetailFeedback,
    openTrainingDetail,
    closeTrainingDetail,
    setEmployeeTrainingPrograms,
    requireEmployeeRequalification,
    assignEmployeeCELesson,
    updateEmployeeAssignmentDeadline,
  };
}
