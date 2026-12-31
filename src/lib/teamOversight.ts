/**
 * frontend/src/lib/teamOversight.ts
 *
 * Phase 5E.8 Team Oversight workspace composition helpers. Builds
 * scope-specific (manager team / administrator company) oversight links from
 * server-authorized module descriptors only. Personal operational surfaces are
 * never inferred or mixed into oversight; hidden modules remain absent.
 */

import type {
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../api/client';

export const TEAM_OVERSIGHT_MODULE_ORDER = [
  'team_oversight.workload',
  'team_oversight.calendar',
  'team_oversight.attention',
  'team_oversight.deal_handoffs',
  'team_oversight.acquisition_handoffs',
  'team_oversight.deal_corrections',
] as const;

export interface TeamOversightModuleLink {
  module: WorkspaceModuleDescriptor;
  href: string;
}

export function teamOversightHasModule(
  workspace: WorkspaceDescriptor,
  moduleKey: string,
): boolean {
  return (workspace.modules || []).some((module) => module.key === moduleKey);
}

export function teamOversightModuleHref(
  module: WorkspaceModuleDescriptor,
  workspaceScope: string,
): string {
  const companyScope = workspaceScope === 'company';
  switch (module.key) {
    case 'team_oversight.workload':
      return '/workload';
    case 'team_oversight.calendar':
      return '/calendar?scope=all';
    case 'team_oversight.attention':
      return companyScope ? '/performance?view=company' : '/performance?view=team';
    case 'team_oversight.deal_handoffs':
      return '#deal-handoff-oversight';
    case 'team_oversight.acquisition_handoffs':
      return '/work?view=acquisition_handoffs&box=managed';
    case 'team_oversight.deal_corrections':
      return companyScope ? '/deals?scope=company' : '/deals?scope=team';
    default:
      return module.href;
  }
}

export function buildTeamOversightModuleLinks(
  workspace: WorkspaceDescriptor,
): TeamOversightModuleLink[] {
  const byKey = new Map<string, WorkspaceModuleDescriptor>();
  for (const module of workspace.modules || []) byKey.set(module.key, module);
  const order: readonly string[] = TEAM_OVERSIGHT_MODULE_ORDER;
  const rank = (key: string) => {
    const idx = order.indexOf(key);
    return idx === -1 ? order.length : idx;
  };
  return Array.from(byKey.values())
    .sort((a, b) => rank(a.key) - rank(b.key))
    .map((module) => ({
      module,
      href: teamOversightModuleHref(module, workspace.scope),
    }));
}
