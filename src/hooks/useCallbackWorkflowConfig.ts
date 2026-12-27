/**
 * frontend/src/hooks/useCallbackWorkflowConfig.ts
 *
 * Shared lifecycle-safe cache of the backend callback workflow activation
 * contract (`GET /api/callbacks/config`). Navigation, legacy callback list
 * access, Calls workspace banners, and rollback messaging use the same
 * effective state as backend ingestion/dialing/notifications.
 */

import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { apiGetCallbackWorkflowConfig } from '../api/client';

export interface CallbackWorkflowConfig {
  enabled: boolean;
  priority_ring_seconds: number;
  pool_ring_seconds: number;
  overdue_grace_minutes: number;
  overdue_worker_enabled: boolean;
}

export const callbackWorkflowConfigSignal = signal<CallbackWorkflowConfig | null>(null);
let inFlight: Promise<CallbackWorkflowConfig | null> | null = null;

export async function refreshCallbackWorkflowConfig(force = false): Promise<CallbackWorkflowConfig | null> {
  if (callbackWorkflowConfigSignal.value && !force) return callbackWorkflowConfigSignal.value;
  if (inFlight && !force) return inFlight;
  inFlight = apiGetCallbackWorkflowConfig()
    .then((config) => {
      callbackWorkflowConfigSignal.value = config;
      return config;
    })
    .catch(() => {
      // Leave last known/default (disabled for legacy safety) on transient errors.
      return callbackWorkflowConfigSignal.value;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function useCallbackWorkflowConfig(): CallbackWorkflowConfig | null {
  const config = callbackWorkflowConfigSignal.value;
  useEffect(() => {
    refreshCallbackWorkflowConfig();
  }, []);
  return config;
}
