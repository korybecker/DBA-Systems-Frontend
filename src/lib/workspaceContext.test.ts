/**
 * frontend/src/lib/workspaceContext.test.ts
 *
 * Phase 5E workspace context helpers: slug resolution for workspace hubs,
 * module-presence checks, and scope keys that change when capabilities or
 * identity change.
 */

import { describe, expect, it } from 'vitest';
import type { WorkspaceContextResponse } from '../api/client';
import {
  findWorkspaceBySlug,
  hasPersonalModule,
  hasWorkspaceModule,
  workspaceContextScopeKey,
  workspaceSlug,
} from './workspaceContext';

const CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/dashboard',
  primary_workspace_key: 'acquisitions',
  workspaces: [
    {
      key: 'acquisitions',
      label: 'Acquisitions',
      description: 'Acquisitions',
      href: '/workspaces/acquisitions',
      scope: 'personal',
      modules: [
        { key: 'acquisitions.direct_to_agent', label: 'Direct-to-Agent', description: '', href: '/work?view=direct_to_agent', workspace: 'acquisitions' },
      ],
    },
    {
      key: 'transaction_coordination',
      label: 'Transaction Coordination',
      description: 'TC',
      href: '/workspaces/transaction-coordination',
      scope: 'personal',
      modules: [
        { key: 'transaction_coordination.tasks', label: 'Transaction Tasks', description: '', href: '/work?view=transaction_tasks', workspace: 'transaction_coordination' },
      ],
    },
    {
      key: 'team_oversight',
      label: 'Team Oversight',
      description: 'Team',
      href: '/workspaces/team',
      scope: 'team',
      modules: [
        { key: 'team_oversight.deal_corrections', label: 'Deal Corrections', description: '', href: '/deals?scope=team&view=corrections', workspace: 'team_oversight' },
      ],
    },
  ],
  personal_modules: [
    { key: 'personal.calendar', label: 'Calendar', description: '', href: '/calendar', workspace: null },
  ],
};

describe('workspace context helpers', () => {
  it('resolves workspace hub slugs from the canonical workspace hrefs and keys', () => {
    expect(workspaceSlug(CONTEXT.workspaces[1])).toBe('transaction-coordination');
    expect(findWorkspaceBySlug(CONTEXT.workspaces, 'transaction-coordination')?.key).toBe('transaction_coordination');
    expect(findWorkspaceBySlug(CONTEXT.workspaces, 'transaction_coordination')?.key).toBe('transaction_coordination');
    expect(findWorkspaceBySlug(CONTEXT.workspaces, 'team')?.key).toBe('team_oversight');
    expect(findWorkspaceBySlug(CONTEXT.workspaces, 'unknown')).toBeNull();
    expect(findWorkspaceBySlug(CONTEXT.workspaces, '')).toBeNull();
  });

  it('checks module visibility strictly from the canonical context', () => {
    expect(hasPersonalModule(CONTEXT, 'personal.calendar')).toBe(true);
    expect(hasPersonalModule(CONTEXT, 'personal.commitments')).toBe(false);
    expect(hasWorkspaceModule(CONTEXT, 'acquisitions.direct_to_agent')).toBe(true);
    expect(hasWorkspaceModule(CONTEXT, 'dispositions.deal_financials')).toBe(false);
    expect(hasWorkspaceModule({ ...CONTEXT, enabled: false }, 'acquisitions.direct_to_agent')).toBe(false);
  });

  it('changes the scope key when identity, capabilities or token change', () => {
    const profile = {
      id: 'op-1',
      username: 'rep',
      role: 'employee',
      organization_id: 'org-1',
      prospect_dialer_access: true,
      can_view_deal_financials: false,
    };
    const base = workspaceContextScopeKey(profile, 'token-a');
    expect(workspaceContextScopeKey({ ...profile }, 'token-a')).toBe(base);
    expect(workspaceContextScopeKey({ ...profile, can_view_deal_financials: true }, 'token-a')).not.toBe(base);
    expect(workspaceContextScopeKey({ ...profile, organization_id: 'org-2' }, 'token-a')).not.toBe(base);
    expect(workspaceContextScopeKey(profile, 'token-b')).not.toBe(base);
    expect(workspaceContextScopeKey(profile, 'token-a', true)).not.toBe(base);
  });
});
