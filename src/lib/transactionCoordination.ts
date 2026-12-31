/**
 * frontend/src/lib/transactionCoordination.ts
 *
 * Phase 5E.7 Transaction Coordination workspace composition helpers. Builds
 * personal operational links and canonical module hrefs from server-authorized
 * module descriptors only; coordination and closing capabilities remain
 * independent and oversight stays separate from personal operational scope.
 */

import type {
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../api/client';

export const TRANSACTION_COORDINATION_PERSONAL_MODULE_KEYS: ReadonlySet<string> = new Set([
  'personal.deal_handoffs',
]);

export interface TransactionCoordinationModuleLink {
  module: WorkspaceModuleDescriptor;
  href: string;
}

export function transactionCoordinationModuleHref(module: WorkspaceModuleDescriptor): string {
  switch (module.key) {
    case 'transaction_coordination.handoffs':
      return '/work?view=deal_handoffs&department=transaction_coordination';
    case 'transaction_coordination.tasks':
      return '/work?view=transaction_tasks';
    case 'transaction_coordination.deals':
    case 'transaction_coordination.closing_readiness':
      return '/deals?scope=mine&responsibility=transaction_coordination';
    case 'personal.deal_handoffs':
      return '/work?view=deal_handoffs&department=transaction_coordination';
    default:
      return module.href;
  }
}

export function buildTransactionCoordinationModuleLinks(
  workspace: WorkspaceDescriptor,
  personalModules: WorkspaceModuleDescriptor[] = [],
): TransactionCoordinationModuleLink[] {
  const byKey = new Map<string, WorkspaceModuleDescriptor>();
  for (const module of workspace.modules) byKey.set(module.key, module);
  for (const module of personalModules) {
    if (!TRANSACTION_COORDINATION_PERSONAL_MODULE_KEYS.has(module.key)) continue;
    if (!byKey.has(module.key)) byKey.set(module.key, module);
  }
  const order = [
    'transaction_coordination.handoffs',
    'transaction_coordination.tasks',
    'transaction_coordination.deals',
    'transaction_coordination.closing_readiness',
    'personal.deal_handoffs',
  ];
  const rank = (key: string) => {
    const idx = order.indexOf(key);
    return idx === -1 ? order.length : idx;
  };
  return Array.from(byKey.values())
    .sort((a, b) => rank(a.key) - rank(b.key))
    .map((module) => ({ module, href: transactionCoordinationModuleHref(module) }));
}

export function transactionCoordinationOversightWorkspace(
  workspaces: WorkspaceDescriptor[],
): WorkspaceDescriptor | null {
  return workspaces.find((workspace) => (
    workspace.key === 'team_oversight' && (workspace.modules || []).length > 0
  )) || null;
}

export function transactionCoordinationQuickLinks(
  links: TransactionCoordinationModuleLink[],
): Array<{ key: string; label: string; href: string }> {
  const keys = new Set(links.map((link) => link.module.key));
  const quick: Array<{ key: string; label: string; href: string }> = [];
  if (keys.has('transaction_coordination.tasks')) {
    quick.push({
      key: 'tasks',
      label: 'Open transaction tasks',
      href: '/work?view=transaction_tasks',
    });
  }
  if (keys.has('transaction_coordination.handoffs') || keys.has('personal.deal_handoffs')) {
    quick.push({
      key: 'handoffs',
      label: 'Open coordination handoffs',
      href: '/work?view=deal_handoffs&department=transaction_coordination',
    });
  }
  if (keys.has('transaction_coordination.deals')) {
    quick.push({
      key: 'deals',
      label: 'Open coordination deals',
      href: '/deals?scope=mine&responsibility=transaction_coordination',
    });
  }
  if (keys.has('transaction_coordination.closing_readiness')) {
    quick.push({
      key: 'closing_readiness',
      label: 'Open closing readiness',
      href: '/deals?scope=mine&responsibility=transaction_coordination',
    });
  }
  return quick;
}
