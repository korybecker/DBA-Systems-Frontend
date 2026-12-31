/**
 * frontend/src/lib/dealAccess.test.ts
 *
 * Phase 5E.6 deal route admission derives from authoritative server workspace
 * modules, preserves legacy prospect/buyer gating when Phase 5E is disabled,
 * and never treats a title/preset or agent-only legacy scope as deal access.
 */

import { describe, expect, it } from 'vitest';
import type { WorkspaceContextResponse } from '../api/client';
import {
  hasDealContextAccess,
  hasDealRouteAccess,
  hasLegacyDealDirectoryAccess,
} from './dealAccess';

function context(moduleKeys: string[], enabled = true): WorkspaceContextResponse {
  return {
    enabled,
    organization_id: 'org-1',
    organization_name: 'Org',
    primary_department: 'dispositions',
    primary_workspace_key: 'dispositions',
    workspaces: moduleKeys.length ? [{
      key: 'dispositions',
      label: 'Dispositions',
      description: 'Dispositions work',
      href: '/workspaces/dispositions',
      scope: 'personal',
      modules: moduleKeys.map((key) => ({
        key,
        label: key,
        description: key,
        href: '/deals',
        workspace: 'dispositions',
      })),
    }] : [],
    personal_modules: [],
  } as unknown as WorkspaceContextResponse;
}

describe('dealAccess', () => {
  it('admits capability-only deal modules when Phase 5E is enabled', () => {
    expect(hasDealRouteAccess(context(['dispositions.deal_financials']))).toBe(true);
    expect(hasDealRouteAccess(context(['team_oversight.deal_corrections']))).toBe(true);
    expect(hasDealRouteAccess(context(['transaction_coordination.tasks']))).toBe(true);
    expect(hasDealContextAccess(context(['personal.deal_handoffs']))).toBe(true);
  });

  it('denies buyer-relationship-only or disabled contexts', () => {
    expect(hasDealRouteAccess(context(['dispositions.buyer_relationships']))).toBe(false);
    expect(hasDealRouteAccess(context(['dispositions.deals'], false))).toBe(false);
    expect(hasDealContextAccess(null)).toBe(false);
  });

  it('preserves legacy prospect/buyer access but not agent-only for deals', () => {
    expect(hasLegacyDealDirectoryAccess(true, false)).toBe(true);
    expect(hasLegacyDealDirectoryAccess(false, true)).toBe(true);
    expect(hasLegacyDealDirectoryAccess(false, false)).toBe(false);
  });
});
