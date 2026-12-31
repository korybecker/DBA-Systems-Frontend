/**
 * frontend/src/hooks/useOrgOperators.ts
 *
 * Loads the active operators in the caller's organization for the appointment
 * assignee picker (every role may assign to anyone in the org) and the
 * admin/manager calendar team filter. Shared by Calendar, Agents, Buyers, and
 * PowerDialer surfaces so each modal gets the same member list.
 */

import { useApiData } from './useApiData';
import { apiGetOrgOperators, type OrgOperator } from '../api/client';

export interface UseOrgOperatorsResult {
  operators: OrgOperator[];
  isLoadingOperators: boolean;
  operatorsError: string | null;
}

export function useOrgOperators(options?: { refreshSignal?: number }): UseOrgOperatorsResult {
  const { data, isLoading, error } = useApiData<OrgOperator[]>(
    () => apiGetOrgOperators(),
    [options?.refreshSignal ?? 0],
  );
  return {
    operators: data ?? [],
    isLoadingOperators: isLoading,
    operatorsError: error,
  };
}
