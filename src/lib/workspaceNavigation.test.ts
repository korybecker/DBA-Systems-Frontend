/**
 * frontend/src/lib/workspaceNavigation.test.ts
 *
 * Phase 5E navigation shell contracts: context-enabled groups expose Home and
 * a de-duplicated, role-aware workspace switcher, capability/task/financial/
 * correction-only operators see only their returned workspace without hidden
 * canonical links or inferred permissions, and the disabled context preserves
 * the pre-Phase-5E navigation unchanged.
 */

import { describe, expect, it } from 'vitest';
import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../api/client';
import { activeWorkspaceContext, buildNavigationGroups, type NavPermissions } from './workspaceNavigation';

function module(
  key: string,
  label: string,
  href: string,
  workspace: string | null,
): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace };
}

function workspace(
  key: string,
  label: string,
  href: string,
  scope: WorkspaceDescriptor['scope'],
  modules: WorkspaceModuleDescriptor[],
): WorkspaceDescriptor {
  return { key, label, description: `${label} workspace`, href, scope, modules };
}

const ACQ_MODULE = module('acquisitions.direct_to_seller', 'Direct-to-Seller', '/leads', 'acquisitions');
const AGENTS_MODULE = module('acquisitions.direct_to_agent', 'Direct-to-Agent', '/agents', 'acquisitions');
const DISP_FINANCE_MODULE = module('dispositions.deal_financials', 'Deal Financials', '/deals?scope=mine', 'dispositions');
const CORRECTION_MODULE = module('team_oversight.deal_corrections', 'Deal Corrections', '/deals?scope=team', 'team_oversight');
const TC_TASKS_MODULE = module('transaction_coordination.tasks', 'Transaction Tasks', '/work?view=transaction_tasks', 'transaction_coordination');

const ACQ_WORKSPACE = workspace('acquisitions', 'Acquisitions', '/workspaces/acquisitions', 'personal', [ACQ_MODULE, AGENTS_MODULE]);
const DISP_WORKSPACE = workspace('dispositions', 'Dispositions', '/workspaces/dispositions', 'personal', [DISP_FINANCE_MODULE]);
const TC_WORKSPACE = workspace('transaction_coordination', 'Transaction Coordination', '/workspaces/transaction-coordination', 'personal', [TC_TASKS_MODULE]);
const TEAM_WORKSPACE = workspace('team_oversight', 'Team Oversight', '/workspaces/team', 'team', [CORRECTION_MODULE]);

function context(
  workspaces: WorkspaceDescriptor[],
  personalModules: WorkspaceModuleDescriptor[],
  primary: string | null,
): WorkspaceContextResponse {
  return {
    enabled: true,
    default_route: '/dashboard',
    primary_workspace_key: primary,
    workspaces,
    personal_modules: personalModules,
  };
}

const NO_PERMS: NavPermissions = {
  phase4Enabled: true,
  canAccessProspects: false,
  canAccessAgents: false,
  canAccessBuyers: false,
  canAccessCalls: false,
  isAdmin: false,
  canViewTeamMetrics: false,
};

function allItems(groups: ReturnType<typeof buildNavigationGroups>) {
  return groups.flatMap((group) => group.items);
}

describe('workspace navigation shell', () => {
  it('keeps pre-Phase-5E navigation when the context is disabled or absent', () => {
    const perms: NavPermissions = {
      phase4Enabled: true,
      canAccessProspects: true,
      canAccessAgents: true,
      canAccessBuyers: true,
      canAccessCalls: true,
      isAdmin: true,
      canViewTeamMetrics: true,
    };
    const legacy = buildNavigationGroups({ ...context([], [], null), enabled: false }, perms, '/dashboard');
    const intelligence = legacy.find((group) => group.id === 'intelligence');
    expect(intelligence?.items.map((item) => item.label)).toEqual(['Dashboard', 'Performance']);
    expect(legacy.some((group) => group.id === 'workspaces')).toBe(false);
    expect(legacy.some((group) => group.id === 'home')).toBe(false);
    expect(legacy.find((group) => group.id === 'pipeline')?.items.some((item) => item.label === 'My Work')).toBe(true);
    const shape = (groups: ReturnType<typeof buildNavigationGroups>) =>
      groups.map((group) => ({
        id: group.id,
        label: group.label,
        items: group.items.map((item) => [item.href, item.label]),
      }));
    expect(shape(buildNavigationGroups(null, perms, '/dashboard'))).toEqual(shape(legacy));
  });

  it('renders Home as a direct link and a workspace switcher for a full-cycle acquisitions user', () => {
    const perms: NavPermissions = {
      phase4Enabled: true,
      canAccessProspects: true,
      canAccessAgents: true,
      canAccessBuyers: true,
      canAccessCalls: true,
      isAdmin: false,
      canViewTeamMetrics: false,
    };
    const ctx = context([ACQ_WORKSPACE, DISP_WORKSPACE], [ACQ_MODULE, AGENTS_MODULE], 'acquisitions');
    const groups = buildNavigationGroups(ctx, perms, '/dashboard');
    const home = groups.find((group) => group.id === 'home');
    expect(home?.display).toBe('link');
    expect(home?.items).toMatchObject([{ href: '/dashboard', label: 'Home', testId: 'nav-home' }]);

    const workspaces = groups.find((group) => group.id === 'workspaces');
    expect(workspaces?.label).toBe('Workspaces');
    expect(workspaces?.items.map((item) => item.href)).toEqual([
      '/work',
      '/workspaces/acquisitions',
      '/workspaces/dispositions',
    ]);
    const pipeline = groups.find((group) => group.id === 'pipeline');
    expect(pipeline?.items.some((item) => item.href === '/work')).toBe(false);
    expect(groups.find((group) => group.id === 'intelligence')?.items.map((item) => item.label)).toEqual(['Performance']);
  });

  it('updates the switcher label and active state inside a workspace hub', () => {
    const ctx = context([ACQ_WORKSPACE, TC_WORKSPACE], [TC_TASKS_MODULE], 'transaction_coordination');
    const groups = buildNavigationGroups(ctx, NO_PERMS, '/workspaces/transaction-coordination');
    const workspaces = groups.find((group) => group.id === 'workspaces');
    expect(workspaces?.label).toBe('Transaction Coordination');
    expect(workspaces?.mobileLabel).toBe('Workspaces');
    expect(workspaces?.items.find((item) => item.href === TC_WORKSPACE.href)?.isActive('/workspaces/transaction-coordination')).toBe(true);
    expect(workspaces?.items.find((item) => item.href === ACQ_WORKSPACE.href)?.isActive('/workspaces/transaction-coordination')).toBe(false);
    expect(activeWorkspaceContext(ctx, '/workspaces/transaction-coordination')).toBe('transaction_coordination');
  });

  it('does not duplicate workspaces even if the context repeats an href', () => {
    const ctx = context([ACQ_WORKSPACE, { ...ACQ_WORKSPACE }, DISP_WORKSPACE], [], 'acquisitions');
    const groups = buildNavigationGroups(ctx, NO_PERMS, '/dashboard');
    const items = groups.find((group) => group.id === 'workspaces')?.items ?? [];
    expect(items.filter((item) => item.href === '/workspaces/acquisitions')).toHaveLength(1);
    expect(items.filter((item) => item.href === '/workspaces/dispositions')).toHaveLength(1);
  });

  it('supports an agent-only employee without exposing seller or buyer surfaces', () => {
    const ctx = context(
      [workspace('acquisitions', 'Acquisitions', '/workspaces/acquisitions', 'personal', [AGENTS_MODULE])],
      [module('personal.calendar', 'Calendar', '/calendar', null), module('personal.agent_work', 'Agent Work', '/work?domain=agent', null)],
      'acquisitions',
    );
    const perms: NavPermissions = {
      ...NO_PERMS,
      canAccessAgents: true,
      canAccessCalls: true,
    };
    const groups = buildNavigationGroups(ctx, perms, '/dashboard');
    const items = allItems(groups);
    expect(items.some((item) => item.href === '/leads')).toBe(false);
    expect(items.some((item) => item.href === '/buyers')).toBe(false);
    expect(items.some((item) => item.href === '/deals')).toBe(false);
    expect(items.some((item) => item.href === '/messages')).toBe(true);
    expect(items.some((item) => item.href === '/work')).toBe(true);
    expect(groups.find((group) => group.id === 'workspaces')?.items.map((item) => item.href)).toEqual([
      '/work',
      '/workspaces/acquisitions',
    ]);
  });

  it('supports financial-only, correction-only and task-only contracts', () => {
    const financial = buildNavigationGroups(
      context([DISP_WORKSPACE], [module('personal.calendar', 'Calendar', '/calendar', null)], 'dispositions'),
      NO_PERMS,
      '/dashboard',
    );
    expect(financial.find((group) => group.id === 'workspaces')?.items.map((item) => item.href)).toEqual(['/workspaces/dispositions']);
    expect(financial.some((group) => group.id === 'pipeline')).toBe(false);
    expect(allItems(financial).some((item) => item.href === '/leads' || item.href === '/buyers' || item.href === '/deals')).toBe(false);
    expect(allItems(financial).some((item) => item.href === '/calendar')).toBe(true);

    const correction = buildNavigationGroups(
      context([TEAM_WORKSPACE], [module('personal.calendar', 'Calendar', '/calendar', null)], 'team_oversight'),
      { ...NO_PERMS, canViewTeamMetrics: true },
      '/dashboard',
    );
    expect(correction.find((group) => group.id === 'workspaces')?.items.map((item) => item.href)).toEqual(['/workspaces/team']);
    expect(correction.find((group) => group.id === 'pipeline')?.items.map((item) => item.href)).toEqual(['/workload']);
    expect(allItems(correction).some((item) => item.href === '/deals')).toBe(false);

    const taskOnly = buildNavigationGroups(
      context([TC_WORKSPACE], [module('personal.calendar', 'Calendar', '/calendar', null), TC_TASKS_MODULE], 'transaction_coordination'),
      NO_PERMS,
      '/dashboard',
    );
    expect(taskOnly.find((group) => group.id === 'workspaces')?.items.map((item) => item.href)).toEqual([
      '/work',
      '/workspaces/transaction-coordination',
    ]);
    expect(allItems(taskOnly).some((item) => item.href === '/work')).toBe(true);
    expect(allItems(taskOnly).some((item) => item.href === '/messages')).toBe(false);
  });

  it('renders each multi-responsibility workspace once without widening permissions', () => {
    const ctx = context(
      [ACQ_WORKSPACE, DISP_WORKSPACE, TC_WORKSPACE, TEAM_WORKSPACE],
      [ACQ_MODULE, DISP_FINANCE_MODULE, TC_TASKS_MODULE, CORRECTION_MODULE],
      'acquisitions',
    );
    const groups = buildNavigationGroups(ctx, NO_PERMS, '/dashboard');
    const workspaceItems = groups.find((group) => group.id === 'workspaces')?.items ?? [];
    expect(workspaceItems.map((item) => item.href)).toEqual([
      '/work',
      '/workspaces/acquisitions',
      '/workspaces/dispositions',
      '/workspaces/transaction-coordination',
      '/workspaces/team',
    ]);
    expect(new Set(workspaceItems.map((item) => item.href)).size).toBe(workspaceItems.length);
    expect(allItems(groups).some((item) => item.href === '/leads')).toBe(false);
    expect(allItems(groups).some((item) => item.href === '/deals')).toBe(false);
  });

  it('surfaces the task-only and assignment module hrefs through hub helpers', () => {
    expect(TC_TASKS_MODULE.href).toBe('/work?view=transaction_tasks');
    expect(CORRECTION_MODULE.href).toBe('/deals?scope=team');
    expect(DISP_FINANCE_MODULE.href).toBe('/deals?scope=mine');
  });

  it('keeps Administration as an admin-only global navigation group', () => {
    const ctx = context([TEAM_WORKSPACE], [], 'team_oversight');
    const adminPerms: NavPermissions = {
      ...NO_PERMS,
      canAccessProspects: true,
      canAccessAgents: true,
      canAccessBuyers: true,
      isAdmin: true,
      canViewTeamMetrics: true,
    };
    const adminGroups = buildNavigationGroups(ctx, adminPerms, '/dashboard');
    const administration = adminGroups.find((group) => group.id === 'administration');
    expect(administration?.label).toBe('Administration');
    expect(administration?.testId).toBe('nav-administration');
    expect(administration?.items.map((item) => item.href)).toEqual([
      '/admin/team',
      '/admin/billing',
      '/marketing',
    ]);
    // Administration is a global nav group, never a workspace switcher entry.
    expect(adminGroups.find((group) => group.id === 'workspaces')?.items.map((item) => item.href)).toEqual([
      '/work',
      '/workspaces/team',
    ]);
    // Admin destinations are not duplicated in Execution/System.
    expect(adminGroups.find((group) => group.id === 'execution')?.items.some((item) => item.href === '/marketing')).toBe(false);
    expect(adminGroups.find((group) => group.id === 'system')?.items.some((item) => item.href === '/admin/team')).toBe(false);

    const managerGroups = buildNavigationGroups(ctx, { ...adminPerms, isAdmin: false }, '/dashboard');
    expect(managerGroups.some((group) => group.id === 'administration')).toBe(false);
    expect(allItems(managerGroups).some((item) => item.href.startsWith('/admin/') || item.href === '/marketing')).toBe(false);

    const employeeGroups = buildNavigationGroups(ctx, NO_PERMS, '/dashboard');
    expect(employeeGroups.some((group) => group.id === 'administration')).toBe(false);
    expect(allItems(employeeGroups).some((item) => item.href.startsWith('/admin/') || item.href === '/marketing')).toBe(false);
  });

  it('hides Deals when Phase 4 is disabled even with prospect access', () => {
    const groups = buildNavigationGroups(
      context([ACQ_WORKSPACE], [ACQ_MODULE], 'acquisitions'),
      { ...NO_PERMS, phase4Enabled: false, canAccessProspects: true },
      '/dashboard',
    );
    expect(allItems(groups).some((item) => item.href === '/deals')).toBe(false);
    expect(groups.find((group) => group.id === 'intelligence')?.items.map((item) => item.label)).toEqual(['Analytics']);
  });
});
