/**
 * frontend/src/hooks/useContractTemplates.ts
 *
 * Hook for the ADMIN per-org contract defaults surface (Settings or AdminTeam).
 * Read via GET /api/contract-templates; write via PATCH per template_key
 * (ADMIN only, per-org overlay stored in contract_templates.defaults_json).
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiGetContractTemplates,
  apiPatchContractTemplate,
  APIError,
  type ContractTemplate,
  type ContractTemplatePatch,
} from '../api/client';
import { useApiData } from './useApiData';

export interface UseContractTemplatesResult {
  templates: ContractTemplate[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<ContractTemplate[] | null>;
  isSaving: boolean;
  saveError: string | null;
  savingKey: string | null;
  saveTemplate: (templateKey: string, patch: ContractTemplatePatch) => Promise<void>;
}

export function useContractTemplates(): UseContractTemplatesResult {
  const { data, error, isLoading, refetch } = useApiData<ContractTemplate[]>(
    () => apiGetContractTemplates(),
    [],
  );

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const saveTemplate = useCallback(
    async (templateKey: string, patch: ContractTemplatePatch) => {
      setIsSaving(true);
      setSavingKey(templateKey);
      setSaveError(null);
      try {
        await apiPatchContractTemplate(templateKey, patch);
        await refetch();
      } catch (err) {
        setSaveError(err instanceof APIError ? err.message : 'Failed to save contract defaults.');
      } finally {
        setIsSaving(false);
        setSavingKey(null);
      }
    },
    [refetch],
  );

  return {
    templates: data ?? [],
    isLoading,
    error,
    refetch,
    isSaving,
    saveError,
    savingKey,
    saveTemplate,
  };
}
