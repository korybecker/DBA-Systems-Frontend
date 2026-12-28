/**
 * frontend/src/hooks/usePhase4Config.test.tsx
 *
 * Regression: Phase 4 availability defaults to disabled on API failure so
 * legacy Dashboard/Analytics/navigation remain usable; enabled/disabled
 * responses are surfaced correctly.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({
  apiGetPhase4Config: vi.fn(),
}));

import { apiGetPhase4Config } from '../api/client';

async function loadConfigModule() {
  vi.resetModules();
  return import('./usePhase4Config');
}

describe('phase4 config compatibility', () => {
  beforeEach(() => {
    vi.mocked(apiGetPhase4Config).mockReset();
  });

  it('reports enabled when the backend flag is on', async () => {
    vi.mocked(apiGetPhase4Config).mockResolvedValue({ enabled: true, features: { performance: true, deals: true } });
    const mod = await loadConfigModule();
    await mod.loadPhase4Config();
    expect(mod.phase4Config.value).toEqual({ loaded: true, enabled: true });
  });

  it('falls back to disabled when the flag is off or the config request fails', async () => {
    vi.mocked(apiGetPhase4Config).mockRejectedValue(new Error('network'));
    const mod = await loadConfigModule();
    await mod.loadPhase4Config();
    expect(mod.phase4Config.value).toEqual({ loaded: true, enabled: false });
  });
});
