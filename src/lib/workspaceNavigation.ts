/**
 * frontend/src/lib/workspaceNavigation.ts
 *
 * Pure navigation group construction for Layout. When the canonical Phase 5E
 * workspace context is enabled, the shell exposes Home, a role-aware workspace
 * switcher derived from the server contract, and the existing permission-gated
 * canonical record groups. When the context is disabled (or not loaded), the
 * pre-Phase-5E navigation groups are returned unchanged for rollback
 * compatibility.
 */

import type { WorkspaceContextResponse } from '../api/client';
import { resolveMyWorkModules } from './myWork';

export interface NavItem {
  href: string;
  label: string;
  isActive: (loc: string) => boolean;
  testId?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  mobileLabel?: string;
  items: NavItem[];
  display?: 'dropdown' | 'link';
  testId?: string;
}

export interface NavPermissions {
  phase4Enabled: boolean;
  canAccessProspects: boolean;
  canAccessAgents: boolean;
  canAccessBuyers: boolean;
  canAccessCalls: boolean;
  isAdmin: boolean;
  canViewTeamMetrics: boolean;
}

function hasAnyDomain(permissions: NavPermissions): boolean {
  return (
    permissions.canAccessProspects ||
    permissions.canAccessAgents ||
    permissions.canAccessBuyers
  );
}

function pipelineItems(permissions: NavPermissions, includeMyWork: boolean): NavItem[] {
  const anyDomain = hasAnyDomain(permissions);
  const items: NavItem[] = [];
  if (permissions.canAccessProspects) {
    items.push({ href: '/leads', label: 'Leads', isActive: (loc) => loc.startsWith('/leads') });
    items.push({ href: '/prospects', label: 'Prospects', isActive: (loc) => loc.startsWith('/prospects') });
  }
  if (permissions.canAccessBuyers) {
    items.push({ href: '/buyers', label: 'Buyers', isActive: (loc) => loc.startsWith('/buyers') });
  }
  if (includeMyWork && anyDomain) {
    items.push({ href: '/work', label: 'My Work', isActive: (loc) => loc.startsWith('/work'), testId: 'nav-my-work' });
  }
  if (permissions.canViewTeamMetrics) {
    items.push({ href: '/workload', label: 'Workload', isActive: (loc) => loc.startsWith('/workload') });
  }
  if (permissions.canAccessAgents) {
    items.push({ href: '/agents', label: 'Agents', isActive: (loc) => loc.startsWith('/agents') });
  }
  if (anyDomain) {
    items.push({ href: '/inventory', label: 'Shared Inventory', isActive: (loc) => loc.startsWith('/inventory') });
  }
  return items;
}

function executionItems(permissions: NavPermissions, includeAdminMarketing = true): NavItem[] {
  const anyDomain = hasAnyDomain(permissions);
  const items: NavItem[] = [
    { href: '/calendar', label: 'Calendar', isActive: (loc) => loc.startsWith('/calendar') },
  ];
  if (permissions.canAccessCalls) {
    items.push({ href: '/calls', label: 'Calls', isActive: (loc) => loc.startsWith('/calls') });
  }
  if (anyDomain) {
    items.push({ href: '/messages', label: 'Messages', isActive: (loc) => loc.startsWith('/messages') });
  }
  if (permissions.phase4Enabled && (permissions.canAccessProspects || permissions.canAccessBuyers)) {
    items.push({ href: '/deals', label: 'Deals', isActive: (loc) => loc.startsWith('/deals') });
  }
  items.push({ href: '/documents', label: 'Documents', isActive: (loc) => loc.startsWith('/documents') });
  if (includeAdminMarketing && permissions.isAdmin) {
    items.push({ href: '/marketing', label: 'Marketing', isActive: (loc) => loc.startsWith('/marketing') });
  }
  return items;
}

function administrationItems(permissions: NavPermissions): NavItem[] {
  if (!permissions.isAdmin) return [];
  return [
    { href: '/admin/team', label: 'Team', isActive: (loc) => loc.startsWith('/admin/team') },
    { href: '/admin/billing', label: 'Billing', isActive: (loc) => loc.startsWith('/admin/billing') },
    { href: '/marketing', label: 'Marketing', isActive: (loc) => loc.startsWith('/marketing') },
  ];
}

function analyticsItem(permissions: NavPermissions): NavItem {
  return {
    href: '/analytics',
    label: permissions.phase4Enabled ? 'Performance' : 'Analytics',
    isActive: (loc) => loc.startsWith('/analytics') || loc.startsWith('/performance'),
  };
}

function systemItems(permissions: NavPermissions, includeAdminDestinations = true): NavItem[] {
  const items: NavItem[] = [];
  if (hasAnyDomain(permissions)) {
    items.push({ href: '/trash', label: 'Trash', isActive: (loc) => loc.startsWith('/trash') });
  }
  if (includeAdminDestinations && permissions.isAdmin) {
    items.push({ href: '/admin/team', label: 'Team', isActive: (loc) => loc.startsWith('/admin/team') });
    items.push({ href: '/admin/billing', label: 'Billing', isActive: (loc) => loc.startsWith('/admin/billing') });
  }
  return items;
}

function legacyGroups(permissions: NavPermissions): NavGroup[] {
  const groups: NavGroup[] = [
    {
      id: 'pipeline',
      label: 'Pipeline',
      items: pipelineItems(permissions, true),
    },
    {
      id: 'execution',
      label: 'Execution',
      items: executionItems(permissions),
    },
    {
      id: 'intelligence',
      label: 'Intelligence',
      items: [
        {
          href: '/dashboard',
          label: 'Dashboard',
          isActive: (loc) => loc === '/' || loc === '/dashboard',
        },
        analyticsItem(permissions),
      ],
    },
    {
      id: 'system',
      label: 'System',
      items: systemItems(permissions),
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}

function workspaceIsActive(workspaceHref: string, loc: string): boolean {
  return (
    loc === workspaceHref ||
    loc.startsWith(`${workspaceHref}/`) ||
    loc.startsWith(`${workspaceHref}?`) ||
    loc.startsWith(`${workspaceHref}#`)
  );
}

function enabledGroups(
  context: WorkspaceContextResponse,
  permissions: NavPermissions,
  location: string,
): NavGroup[] {
  const groups: NavGroup[] = [
    {
      id: 'home',
      label: 'Home',
      display: 'link',
      items: [
        {
          href: context.default_route || '/dashboard',
          label: 'Home',
          isActive: (loc) => loc === '/' || loc === '/dashboard',
          testId: 'nav-home',
        },
      ],
    },
  ];

  const workspaceItems: NavItem[] = [];
  if (hasAnyDomain(permissions) || resolveMyWorkModules(context).length > 0) {
    workspaceItems.push({
      href: '/work',
      label: 'My Work',
      isActive: (loc) => loc.startsWith('/work'),
      testId: 'nav-my-work',
    });
  }
  const seenHrefs = new Set(workspaceItems.map((item) => item.href));
  for (const workspace of context.workspaces) {
    if (seenHrefs.has(workspace.href)) continue;
    seenHrefs.add(workspace.href);
    workspaceItems.push({
      href: workspace.href,
      label: workspace.label,
      isActive: (loc) => workspaceIsActive(workspace.href, loc),
      testId: `nav-workspace-${workspace.key}`,
    });
  }
  if (workspaceItems.length > 0) {
    const activeWorkspace = context.workspaces.find((workspace) =>
      workspaceIsActive(workspace.href, location),
    );
    groups.push({
      id: 'workspaces',
      label: activeWorkspace ? activeWorkspace.label : 'Workspaces',
      mobileLabel: 'Workspaces',
      testId: 'nav-workspace-switcher',
      items: workspaceItems,
    });
  }

  groups.push({
    id: 'pipeline',
    label: 'Pipeline',
    items: pipelineItems(permissions, false),
  });
  groups.push({
    id: 'execution',
    label: 'Execution',
    items: executionItems(permissions, false),
  });
  groups.push({
    id: 'intelligence',
    label: 'Intelligence',
    items: [analyticsItem(permissions)],
  });
  groups.push({
    id: 'system',
    label: 'System',
    items: systemItems(permissions, false),
  });
  const administration = administrationItems(permissions);
  if (administration.length > 0) {
    groups.push({
      id: 'administration',
      label: 'Administration',
      mobileLabel: 'Admin',
      testId: 'nav-administration',
      items: administration,
    });
  }
  return groups.filter((group) => group.items.length > 0);
}

export function buildNavigationGroups(
  context: WorkspaceContextResponse | null | undefined,
  permissions: NavPermissions,
  location: string,
): NavGroup[] {
  if (context?.enabled) {
    return enabledGroups(context, permissions, location);
  }
  return legacyGroups(permissions);
}

export function activeWorkspaceContext(
  context: WorkspaceContextResponse | null | undefined,
  location: string,
): string | null {
  if (!context?.enabled) return null;
  const active = context.workspaces.find((workspace) =>
    workspaceIsActive(workspace.href, location),
  );
  return active?.key ?? null;
}
