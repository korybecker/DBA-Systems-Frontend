/**
 * frontend/src/hooks/useAdminTeam.ts
 *
 * All state, side effects, and API interactions for the ADMIN Team
 * Management page (/admin/team): employee list, create-employee modal,
 * and account activation toggles.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiGetTeam,
  apiCreateEmployee,
  apiUpdateEmployee,
  APIError,
  type EmployeeCreatePayload,
  type TeamEmployee,
} from '../api/client';
import { authState } from '../lib/auth';
import { useApiData } from './useApiData';

export interface UseAdminTeamResult {
  employees: TeamEmployee[];
  isLoading: boolean;
  error: string | null;
  currentUserId: string | null;
  // Create-employee modal
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  isCreating: boolean;
  createError: string | null;
  createEmployee: (payload: EmployeeCreatePayload) => Promise<void>;
  // Activation toggle
  busyEmployeeId: string | null;
  toggleActive: (employee: TeamEmployee) => Promise<void>;
}

export function useAdminTeam(): UseAdminTeamResult {
  const {
    data: employeesData,
    error,
    isLoading,
    refetch,
  } = useApiData<TeamEmployee[]>(() => apiGetTeam(), []);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyEmployeeId, setBusyEmployeeId] = useState<string | null>(null);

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

  const toggleActive = useCallback(
    async (employee: TeamEmployee) => {
      const action = employee.is_active ? 'deactivate' : 'reactivate';
      if (!confirm(`Are you sure you want to ${action} ${employee.display_name}?`)) return;
      setBusyEmployeeId(employee.id);
      try {
        await apiUpdateEmployee(employee.id, { is_active: !employee.is_active });
        await refetch();
      } catch (err) {
        alert(err instanceof APIError ? err.message : `Failed to ${action} employee.`);
      } finally {
        setBusyEmployeeId(null);
      }
    },
    [refetch],
  );

  return {
    employees: employeesData ?? [],
    isLoading,
    error,
    currentUserId: authState.value.profile?.id ?? null,
    isCreateModalOpen,
    openCreateModal,
    closeCreateModal,
    isCreating,
    createError,
    createEmployee,
    busyEmployeeId,
    toggleActive,
  };
}
