/**
 * frontend/src/hooks/useApiKeys.ts
 *
 * All state, side effects, and API interactions for the API Keys tab of
 * the Account Settings page (/settings): key list, create-key modal, the
 * show-once secret modal, and revocation.
 *
 * Security contract: the raw key returned by apiCreateApiKey is held in
 * `createdKey` only until the operator dismisses the show-once modal —
 * it is never persisted to storage and never written to the key list.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiCreateApiKey,
  apiListApiKeys,
  apiRevokeApiKey,
  APIError,
  type ApiKeyCreateResponse,
  type ApiKeySummary,
} from '../api/client';
import { useApiData } from './useApiData';

export interface UseApiKeysResult {
  keys: ApiKeySummary[];
  isLoading: boolean;
  error: string | null;
  // Create-key modal
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  isCreating: boolean;
  createError: string | null;
  createKey: (name: string) => Promise<void>;
  // Show-once modal (raw key, dismissed = purged from memory)
  createdKey: ApiKeyCreateResponse | null;
  dismissCreatedKey: () => void;
  // Revocation
  busyKeyId: string | null;
  revokeKey: (key: ApiKeySummary) => Promise<void>;
}

export function useApiKeys(): UseApiKeysResult {
  const {
    data: keysData,
    error,
    isLoading,
    refetch,
  } = useApiData<ApiKeySummary[]>(() => apiListApiKeys(), []);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<ApiKeyCreateResponse | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);

  const openCreateModal = useCallback(() => {
    setCreateError(null);
    setIsCreateModalOpen(true);
  }, []);

  const closeCreateModal = useCallback(() => {
    setIsCreateModalOpen(false);
    setCreateError(null);
  }, []);

  const createKey = useCallback(
    async (name: string) => {
      setIsCreating(true);
      setCreateError(null);
      try {
        const created = await apiCreateApiKey(name);
        setIsCreateModalOpen(false);
        // Hand the raw key to the show-once modal; the list refetch only
        // ever carries the summary (prefix + timestamps), never the secret.
        setCreatedKey(created);
        await refetch();
      } catch (err) {
        setCreateError(err instanceof APIError ? err.message : 'Failed to create API key.');
      } finally {
        setIsCreating(false);
      }
    },
    [refetch],
  );

  const dismissCreatedKey = useCallback(() => {
    setCreatedKey(null);
  }, []);

  const revokeKey = useCallback(
    async (key: ApiKeySummary) => {
      if (!confirm(`Revoke the API key "${key.name}"? Any bookmarklet using it will stop working.`)) return;
      setBusyKeyId(key.id);
      try {
        await apiRevokeApiKey(key.id);
        await refetch();
      } catch (err) {
        alert(err instanceof APIError ? err.message : 'Failed to revoke API key.');
      } finally {
        setBusyKeyId(null);
      }
    },
    [refetch],
  );

  return {
    keys: keysData ?? [],
    isLoading,
    error,
    isCreateModalOpen,
    openCreateModal,
    closeCreateModal,
    isCreating,
    createError,
    createKey,
    createdKey,
    dismissCreatedKey,
    busyKeyId,
    revokeKey,
  };
}
