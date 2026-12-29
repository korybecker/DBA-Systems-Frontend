/**
 * frontend/src/hooks/usePhase3Config.ts
 *
 * Shared loader for effective Phase 3 feature flags and operational policy
 * (allocation cap, retry window, continuous allocation). Components use this
 * to keep production defaults dark while local QA can enable workflows.
 */

import { useApiData } from './useApiData';
import { apiGetInventoryConfig, type Phase3ConfigEnvelope } from '../api/client';

export const PHASE3_CONFIG_DEFAULTS: Phase3ConfigEnvelope = {
  flags: {},
  config: {
    inventory_allocation_enabled: false,
    work_queues_enabled: false,
    continuous_allocation_enabled: false,
    continuous_allocation_available: false,
    continuous_allocation_batch_size: 10,
    allocation_cap: 100,
    retry_interval_minutes: 240,
    no_contact_attempt_cap: 2,
  },
};

export function usePhase3Config() {
  const state = useApiData<Phase3ConfigEnvelope>(() => apiGetInventoryConfig(), []);
  return {
    ...state,
    phase3: state.data ?? PHASE3_CONFIG_DEFAULTS,
    allocationEnabled: state.data?.config.inventory_allocation_enabled ?? false,
    workQueuesEnabled: state.data?.config.work_queues_enabled ?? false,
  };
}
