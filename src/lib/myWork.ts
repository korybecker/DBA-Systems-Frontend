/**
 * frontend/src/lib/myWork.ts
 *
 * Canonical My Work module registry and URL selection for Phase 5E.4.
 * Every module is derived from the server workspace context (personal_modules);
 * hidden or unauthorized modules are never mounted or fetched. Selection is
 * URL-backed (?view= or the canonical queue ?domain= form) with a deterministic
 * default for /work and deep-link compatibility.
 */

import type {
  InventoryDomain,
  WorkspaceContextResponse,
  WorkspaceModuleDescriptor,
} from '../api/client';

export type MyWorkModuleKey =
  | 'commitments'
  | 'agent_work'
  | 'seller_work'
  | 'buyer_work'
  | 'acquisition_handoffs'
  | 'deal_handoffs'
  | 'transaction_tasks';

export type MyWorkModuleKind =
  | 'commitments'
  | 'work_queue'
  | 'acquisition_handoffs'
  | 'deal_handoffs'
  | 'transaction_tasks';

export interface MyWorkModuleDefinition {
  key: MyWorkModuleKey;
  moduleKey: string;
  kind: MyWorkModuleKind;
  view: string;
  domain?: InventoryDomain;
  label: string;
  description: string;
  fallbackHref: string;
}

export interface MyWorkModule extends MyWorkModuleDefinition {
  href: string;
  module: WorkspaceModuleDescriptor;
}

// Canonical personal order: commitments first, then domain work queues,
// opportunity handoffs, departmental deal handoffs, transaction tasks.
export const MY_WORK_MODULE_DEFINITIONS: MyWorkModuleDefinition[] = [
  {
    key: 'commitments',
    moduleKey: 'personal.commitments',
    kind: 'commitments',
    view: 'commitments',
    label: 'Commitments',
    description: 'Personal commitments across your authorized domains and deal work.',
    fallbackHref: '/work?view=commitments',
  },
  {
    key: 'agent_work',
    moduleKey: 'personal.agent_work',
    kind: 'work_queue',
    view: 'agent_work',
    domain: 'agent',
    label: 'Agent Work Queue',
    description: 'Your assigned agents, retries and relationship follow-ups.',
    fallbackHref: '/work?domain=agent',
  },
  {
    key: 'seller_work',
    moduleKey: 'personal.seller_work',
    kind: 'work_queue',
    view: 'seller_work',
    domain: 'lead',
    label: 'Seller Work Queue',
    description: 'Your assigned seller prospects, retries and follow-ups.',
    fallbackHref: '/work?domain=lead',
  },
  {
    key: 'buyer_work',
    moduleKey: 'personal.buyer_work',
    kind: 'work_queue',
    view: 'buyer_work',
    domain: 'buyer',
    label: 'Buyer Work Queue',
    description: 'Your assigned buyers, retries and relationship follow-ups.',
    fallbackHref: '/work?domain=buyer',
  },
  {
    key: 'acquisition_handoffs',
    moduleKey: 'acquisitions.handoffs',
    kind: 'acquisition_handoffs',
    view: 'acquisition_handoffs',
    label: 'Opportunity Handoffs',
    description: 'Incoming, outgoing and managed acquisition opportunity handoffs.',
    fallbackHref: '/work?view=acquisition_handoffs',
  },
  {
    key: 'deal_handoffs',
    moduleKey: 'personal.deal_handoffs',
    kind: 'deal_handoffs',
    view: 'deal_handoffs',
    label: 'Deal Handoffs',
    description: 'Departmental deal queue offers and directed handoffs.',
    fallbackHref: '/work?view=deal_handoffs',
  },
  {
    key: 'transaction_tasks',
    moduleKey: 'transaction_coordination.tasks',
    kind: 'transaction_tasks',
    view: 'transaction_tasks',
    label: 'Transaction Tasks',
    description: 'Your personal transaction coordination tasks.',
    fallbackHref: '/work?view=transaction_tasks',
  },
];

export function resolveMyWorkModules(context: WorkspaceContextResponse | null | undefined): MyWorkModule[] {
  if (!context?.enabled) return [];
  const byKey = new Map((context.personal_modules || []).map((module) => [module.key, module]));
  const modules: MyWorkModule[] = [];
  for (const def of MY_WORK_MODULE_DEFINITIONS) {
    const module = byKey.get(def.moduleKey);
    if (!module) continue;
    modules.push({
      ...def,
      label: module.label || def.label,
      description: module.description || def.description,
      href: module.href || def.fallbackHref,
      module,
    });
  }
  return modules;
}

export interface MyWorkSelection {
  module: MyWorkModule | null;
  /** True when the URL explicitly selected a valid, available module. */
  explicit: boolean;
}

export function resolveMyWorkSelection(
  search: string,
  modules: MyWorkModule[],
): MyWorkSelection {
  if (modules.length === 0) return { module: null, explicit: false };
  const params = new URLSearchParams(search);
  const rawView = (params.get('view') || '').trim();
  const rawDomain = (params.get('domain') || '').trim();
  if (rawView) {
    const match = modules.find((m) => m.view === rawView || m.key === rawView);
    if (match) return { module: match, explicit: true };
    // An explicit but unauthorized/unknown view must never mount that module
    // or silently fall through to a different hidden domain.
    return { module: modules[0], explicit: false };
  }
  if (rawDomain) {
    const match = modules.find((m) => m.domain === rawDomain);
    if (match) return { module: match, explicit: true };
    return { module: modules[0], explicit: false };
  }
  return { module: modules[0], explicit: false };
}

export function myWorkModuleHref(module: MyWorkModule): string {
  // Canonical URLs use the catalog-provided href (queue modules use ?domain=).
  return module.href || module.fallbackHref;
}

export function myWorkClassicHref(module: MyWorkModule): string {
  if (module.kind === 'work_queue' && module.domain) {
    return `/work?domain=${encodeURIComponent(module.domain)}`;
  }
  return `/work?view=${encodeURIComponent(module.view)}`;
}
