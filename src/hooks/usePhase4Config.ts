/**
 * frontend/src/hooks/usePhase4Config.ts
 *
 * Phase 4 availability signal used for compatibility fallbacks. Phase 4
 * defaults off; when disabled the legacy Analytics/Dashboard/navigation remain
 * fully usable and new endpoints are not called.
 */

import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { apiGetPhase4Config } from '../api/client';

export const phase4Config = signal<{ loaded: boolean; enabled: boolean }>({
  loaded: false,
  enabled: false,
});

let inflight: Promise<void> | null = null;

export function loadPhase4Config(): Promise<void> {
  if (phase4Config.value.loaded) return Promise.resolve();
  if (!inflight) {
    inflight = apiGetPhase4Config()
      .then((res) => {
        phase4Config.value = { loaded: true, enabled: Boolean(res.enabled) };
      })
      .catch(() => {
        phase4Config.value = { loaded: true, enabled: false };
      });
  }
  return inflight;
}

export function usePhase4Config() {
  useEffect(() => { void loadPhase4Config(); }, []);
  return phase4Config.value;
}
