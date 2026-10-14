/**
 * frontend/src/hooks/useSmsTemplates.ts
 *
 * Feature hook for the campaign text template registry (SmsTemplatesPanel in
 * Account Settings → Organization). Read via GET /api/sms/templates; write via
 * POST/PATCH/DELETE (ADMIN only).
 *
 * It also mirrors every response into the global smsTemplatesState signal so
 * the pickers in SmsThread / SmsBatchComposer stay in sync without their own
 * fetch. `loadSmsTemplates()` is the standalone bootstrap App calls on login.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiCreateSmsTemplate,
  apiDeleteSmsTemplate,
  apiGetSmsTemplates,
  apiUpdateSmsTemplate,
  APIError,
  type SmsTemplate,
  type SmsTemplateCreateInput,
  type SmsTemplatePatch,
} from '../api/client';
import { setSmsTemplates } from '../lib/smsTemplates';
import { useApiData } from './useApiData';

/** Fetch templates from the API and refresh the global picker registry. */
export async function loadSmsTemplates(): Promise<SmsTemplate[]> {
  const templates = await apiGetSmsTemplates();
  setSmsTemplates(templates);
  return templates;
}

export interface UseSmsTemplatesResult {
  templates: SmsTemplate[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<SmsTemplate[] | null>;
  isSaving: boolean;
  saveError: string | null;
  savingKey: string | null;
  createTemplate: (input: SmsTemplateCreateInput) => Promise<boolean>;
  updateTemplate: (templateKey: string, patch: SmsTemplatePatch) => Promise<boolean>;
  deleteTemplate: (templateKey: string) => Promise<boolean>;
}

export function useSmsTemplates(): UseSmsTemplatesResult {
  const { data, error, isLoading, refetch } = useApiData<SmsTemplate[]>(
    () => apiGetSmsTemplates(),
    [],
  );

  // Keep the shared picker registry in lockstep with the fetched list.
  useEffect(() => {
    if (data) setSmsTemplates(data);
  }, [data]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const runMutation = useCallback(
    async (key: string | null, fn: () => Promise<unknown>): Promise<boolean> => {
      setIsSaving(true);
      setSavingKey(key);
      setSaveError(null);
      try {
        await fn();
        await refetch();
        return true;
      } catch (err) {
        setSaveError(err instanceof APIError ? err.message : 'Failed to save template.');
        return false;
      } finally {
        setIsSaving(false);
        setSavingKey(null);
      }
    },
    [refetch],
  );

  const createTemplate = useCallback(
    (input: SmsTemplateCreateInput) =>
      runMutation(input.template_key, () => apiCreateSmsTemplate(input)),
    [runMutation],
  );

  const updateTemplate = useCallback(
    (templateKey: string, patch: SmsTemplatePatch) =>
      runMutation(templateKey, () => apiUpdateSmsTemplate(templateKey, patch)),
    [runMutation],
  );

  const deleteTemplate = useCallback(
    (templateKey: string) =>
      runMutation(templateKey, () => apiDeleteSmsTemplate(templateKey)),
    [runMutation],
  );

  return {
    templates: data ?? [],
    isLoading,
    error,
    refetch,
    isSaving,
    saveError,
    savingKey,
    createTemplate,
    updateTemplate,
    deleteTemplate,
  };
}
