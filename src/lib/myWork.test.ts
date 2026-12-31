/**
 * frontend/src/lib/myWork.test.ts
 *
 * Universal My Work module resolution and URL selection contracts: only
 * server-authorized personal modules become available; hidden modules are
 * never selectable; ?view= and queue ?domain= deep links resolve; invalid or
 * unauthorized URLs fall back to a valid default module.
 */

import { describe, expect, it } from 'vitest';
import type { WorkspaceContextResponse, WorkspaceModuleDescriptor } from '../api/client';
import {
  resolveMyWorkModules,
  resolveMyWorkSelection,
} from './myWork';

function mod(key: string, label: string, href: string): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace: null };
}

function context(
  personal: WorkspaceModuleDescriptor[],
  enabled = true,
): WorkspaceContextResponse {
  return {
    enabled,
    default_route: '/dashboard',
    primary_workspace_key: null,
    workspaces: [],
    personal_modules: personal,
  };
}

const CALENDAR = mod('personal.calendar', 'Calendar', '/calendar');
const COMMITMENTS = mod('personal.commitments', 'Commitments', '/work?view=commitments');
const AGENT_WORK = mod('personal.agent_work', 'Agent work queue', '/work?domain=agent');
const SELLER_WORK = mod('personal.seller_work', 'Seller work queue', '/work?domain=lead');
const BUYER_WORK = mod('personal.buyer_work', 'Buyer work queue', '/work?domain=buyer');
const ACQ_HANDOFFS = mod('acquisitions.handoffs', 'Opportunity handoffs', '/work?view=acquisition_handoffs');
const DEAL_HANDOFFS = mod('personal.deal_handoffs', 'Deal handoffs', '/work?view=deal_handoffs');
const TC_TASKS = mod('transaction_coordination.tasks', 'Transaction tasks', '/work?view=transaction_tasks');

describe('My Work module registry', () => {
  it('returns only authorized My Work personal modules in canonical order', () => {
    const modules = resolveMyWorkModules(context([
      CALENDAR,
      TC_TASKS,
      DEAL_HANDOFFS,
      AGENT_WORK,
      COMMITMENTS,
    ]));
    expect(modules.map((m) => m.key)).toEqual([
      'commitments',
      'agent_work',
      'deal_handoffs',
      'transaction_tasks',
    ]);
  });

  it('returns no modules when the context is disabled or calendar-only', () => {
    expect(resolveMyWorkModules(context([COMMITMENTS, AGENT_WORK], false))).toEqual([]);
    expect(resolveMyWorkModules(context([CALENDAR]))).toEqual([]);
    expect(resolveMyWorkModules(null)).toEqual([]);
  });

  it('supports capability-only and task-only module sets without contacts directories', () => {
    const disposition = resolveMyWorkModules(context([CALENDAR, COMMITMENTS, DEAL_HANDOFFS]));
    expect(disposition.map((m) => m.key)).toEqual(['commitments', 'deal_handoffs']);
    const taskOnly = resolveMyWorkModules(context([CALENDAR, COMMITMENTS, TC_TASKS]));
    expect(taskOnly.map((m) => m.key)).toEqual(['commitments', 'transaction_tasks']);
  });
});

describe('My Work selection and deep links', () => {
  const full = resolveMyWorkModules(context([
    CALENDAR,
    COMMITMENTS,
    AGENT_WORK,
    SELLER_WORK,
    BUYER_WORK,
    ACQ_HANDOFFS,
    DEAL_HANDOFFS,
    TC_TASKS,
  ]));

  it('defaults /work to the first available module', () => {
    const selection = resolveMyWorkSelection('', full);
    expect(selection.module?.key).toBe('commitments');
    expect(selection.explicit).toBe(false);
  });

  it('resolves canonical ?view= deep links', () => {
    expect(resolveMyWorkSelection('?view=deal_handoffs', full)).toMatchObject({
      module: { key: 'deal_handoffs' },
      explicit: true,
    });
    expect(resolveMyWorkSelection('?view=commitments&status=overdue', full)).toMatchObject({
      module: { key: 'commitments' },
      explicit: true,
    });
    expect(resolveMyWorkSelection('?view=transaction_tasks', full)).toMatchObject({
      module: { key: 'transaction_tasks' },
      explicit: true,
    });
  });

  it('resolves canonical queue ?domain= deep links and retains legacy work filters', () => {
    expect(resolveMyWorkSelection('?domain=agent&queue=call_again', full)).toMatchObject({
      module: { key: 'agent_work' },
      explicit: true,
    });
    expect(resolveMyWorkSelection('?domain=lead', full).module?.key).toBe('seller_work');
    expect(resolveMyWorkSelection('?domain=buyer', full).module?.key).toBe('buyer_work');
  });

  it('never selects a hidden or unauthorized module', () => {
    const dispositionOnly = resolveMyWorkModules(context([CALENDAR, COMMITMENTS, DEAL_HANDOFFS]));
    const hiddenView = resolveMyWorkSelection('?view=buyer_work', dispositionOnly);
    expect(hiddenView.module?.key).toBe('commitments');
    expect(hiddenView.explicit).toBe(false);
    const hiddenDomain = resolveMyWorkSelection('?domain=buyer', dispositionOnly);
    expect(hiddenDomain.module?.key).toBe('commitments');
    expect(hiddenDomain.explicit).toBe(false);
    const unknown = resolveMyWorkSelection('?view=not-a-module', dispositionOnly);
    expect(unknown.module?.key).toBe('commitments');
    expect(unknown.explicit).toBe(false);
  });

  it('uses a valid default when a module disappears after a live permission change', () => {
    const reduced = resolveMyWorkModules(context([CALENDAR, COMMITMENTS, TC_TASKS]));
    const selection = resolveMyWorkSelection('?view=deal_handoffs', reduced);
    expect(selection.module?.key).toBe('commitments');
    expect(selection.explicit).toBe(false);
  });
});
