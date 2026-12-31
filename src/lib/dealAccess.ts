/**
 * frontend/src/lib/dealAccess.ts
 *
 * Authoritative Phase 5E deal-workspace admission helpers. Uses the server
 * resolved workspace/module context rather than job titles, departmental
 * presets, or historical involvement. Legacy prospect/buyer route access is
 * preserved separately so Phase 5E-disabled behavior is unchanged.
 */

import type { WorkspaceContextResponse } from '../api/client';

export const DEAL_ROUTE_MODULE_KEYS: ReadonlySet<string> = new Set([
  'acquisitions.release',
  'dispositions.deals',
  'dispositions.deal_financials',
  'dispositions.handoffs',
  'dispositions.marketing',
  'dispositions.assignment_agreements',
  'transaction_coordination.handoffs',
  'transaction_coordination.tasks',
  'transaction_coordination.deals',
  'transaction_coordination.closing_readiness',
  'team_oversight.deal_handoffs',
  'team_oversight.deal_corrections',
  'personal.deal_handoffs',
]);

export const DEAL_CONTEXT_MODULE_KEYS: ReadonlySet<string> = new Set([
  ...DEAL_ROUTE_MODULE_KEYS,
]);

export function hasAnyWorkspaceModule(
  context: WorkspaceContextResponse | null | undefined,
  keys: ReadonlySet<string>,
): boolean {
  if (!context?.enabled) return false;
  for (const workspace of context.workspaces || []) {
    for (const module of workspace.modules || []) {
      if (keys.has(module.key)) return true;
    }
  }
  for (const module of context.personal_modules || []) {
    if (keys.has(module.key)) return true;
  }
  return false;
}

export function hasDealRouteAccess(
  context: WorkspaceContextResponse | null | undefined,
): boolean {
  return hasAnyWorkspaceModule(context, DEAL_ROUTE_MODULE_KEYS);
}

export function hasDealContextAccess(
  context: WorkspaceContextResponse | null | undefined,
): boolean {
  return hasAnyWorkspaceModule(context, DEAL_CONTEXT_MODULE_KEYS);
}

export function hasLegacyDealDirectoryAccess(
  prospectAccess: boolean,
  buyerAccess: boolean,
): boolean {
  return Boolean(prospectAccess || buyerAccess);
}
