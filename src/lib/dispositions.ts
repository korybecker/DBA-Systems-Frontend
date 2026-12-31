/**
 * frontend/src/lib/dispositions.ts
 *
 * Phase 5E.6 Dispositions workspace composition helpers. Builds personal
 * operational links and module hrefs from server-authorized module descriptors
 * only; never infers authority from titles, presets, or historical involvement.
 */

import type {
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../api/client';

export const DISPOSITION_PERSONAL_MODULE_KEYS: ReadonlySet<string> = new Set([
  'personal.buyer_work',
  'personal.deal_handoffs',
]);

export interface DispositionModuleLink {
  module: WorkspaceModuleDescriptor;
  href: string;
}

export function dispositionModuleHref(module: WorkspaceModuleDescriptor): string {
  switch (module.key) {
    case 'dispositions.buyer_relationships':
      return '/buyers';
    case 'dispositions.deals':
    case 'dispositions.marketing':
    case 'dispositions.assignment_agreements':
      return '/deals?scope=mine&responsibility=dispositions';
    case 'dispositions.deal_financials':
      return '/deals?scope=mine';
    case 'dispositions.handoffs':
      return '/work?view=deal_handoffs&department=dispositions';
    case 'personal.buyer_work':
      return '/work?domain=buyer';
    case 'personal.deal_handoffs':
      return '/work?view=deal_handoffs&department=dispositions';
    default:
      return module.href;
  }
}

export function buildDispositionModuleLinks(
  workspace: WorkspaceDescriptor,
  personalModules: WorkspaceModuleDescriptor[] = [],
): DispositionModuleLink[] {
  const byKey = new Map<string, WorkspaceModuleDescriptor>();
  for (const module of workspace.modules) byKey.set(module.key, module);
  for (const module of personalModules) {
    if (!DISPOSITION_PERSONAL_MODULE_KEYS.has(module.key)) continue;
    if (!byKey.has(module.key)) byKey.set(module.key, module);
  }
  const order = [
    'dispositions.deals',
    'personal.deal_handoffs',
    'dispositions.handoffs',
    'dispositions.buyer_relationships',
    'personal.buyer_work',
    'dispositions.marketing',
    'dispositions.assignment_agreements',
    'dispositions.deal_financials',
  ];
  const rank = (key: string) => {
    const idx = order.indexOf(key);
    return idx === -1 ? order.length : idx;
  };
  return Array.from(byKey.values())
    .sort((a, b) => rank(a.key) - rank(b.key))
    .map((module) => ({ module, href: dispositionModuleHref(module) }));
}

export function dispositionOversightWorkspace(
  workspaces: WorkspaceDescriptor[],
): WorkspaceDescriptor | null {
  return workspaces.find((workspace) => (
    workspace.key === 'team_oversight' && (workspace.modules || []).length > 0
  )) || null;
}

export function dispositionQuickLinks(
  links: DispositionModuleLink[],
): Array<{ key: string; label: string; href: string }> {
  const keys = new Set(links.map((link) => link.module.key));
  const quick: Array<{ key: string; label: string; href: string }> = [];
  if (keys.has('dispositions.deals')) {
    quick.push({
      key: 'deals',
      label: 'Open disposition deals',
      href: '/deals?scope=mine&responsibility=dispositions',
    });
  }
  if (keys.has('dispositions.handoffs') || keys.has('personal.deal_handoffs')) {
    quick.push({
      key: 'handoffs',
      label: 'Open disposition handoffs',
      href: '/work?view=deal_handoffs&department=dispositions',
    });
  }
  if (keys.has('dispositions.buyer_relationships')) {
    quick.push({
      key: 'buyers',
      label: 'Open buyer directory',
      href: '/buyers',
    });
  }
  if (keys.has('personal.buyer_work')) {
    quick.push({
      key: 'buyer_work',
      label: 'Open buyer work queue',
      href: '/work?domain=buyer',
    });
  }
  return quick;
}
