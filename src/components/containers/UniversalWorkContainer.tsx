/**
 * frontend/src/components/containers/UniversalWorkContainer.tsx
 *
 * Canonical universal My Work surface for authorized unrestricted operators.
 * Modules come from the server workspace context; URL selection is validated
 * against authorized modules, hidden modules are never mounted or fetched, and
 * direct links/deep links resolve to the requested module or a valid default.
 */

import { useEffect, useMemo } from 'preact/hooks';
import { useLocation, useSearch } from 'wouter-preact';
import type { WorkspaceContextResponse } from '../../api/client';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { authState, fetchMe } from '../../lib/auth';
import { trainingContextActive } from '../../lib/academy';
import { workspaceContextScopeKey } from '../../lib/workspaceContext';
import {
  myWorkModuleHref,
  resolveMyWorkModules,
  resolveMyWorkSelection,
  type MyWorkModule,
} from '../../lib/myWork';
import type { DealDepartment } from '../../api/client';
import { Button, PageHeader } from '../ui';
import { HandoffInbox } from './HandoffInbox';
import { DealHandoffInbox } from '../presenters/DealHandoffInbox';
import { hasDealContextAccess } from '../../lib/dealAccess';
import { WorkContainer } from './WorkContainer';
import { CommitmentsModule } from './CommitmentsModule';
import { TransactionTasksModule } from './TransactionTasksModule';
import type { DealHandoffBox } from '../../hooks/useDealHandoffInbox';

const DEAL_DEPARTMENTS = new Set(['dispositions', 'transaction_coordination']);
const DEAL_BOXES = new Set(['queue', 'incoming', 'outgoing', 'all']);
const ACQUISITION_BOXES = new Set(['incoming', 'outgoing', 'managed']);

function parseDealHandoffParams(search: string): {
  department: DealDepartment | '';
  box: DealHandoffBox | undefined;
  acquisitionBox: 'incoming' | 'outgoing' | 'managed' | undefined;
} {
  const params = new URLSearchParams(search);
  const rawDepartment = (params.get('department') || '').trim();
  const rawBox = (params.get('box') || '').trim();
  const acquisitionRaw = rawBox === 'all' ? 'managed' : rawBox;
  return {
    department: DEAL_DEPARTMENTS.has(rawDepartment)
      ? (rawDepartment as DealDepartment)
      : '',
    box: DEAL_BOXES.has(rawBox) ? (rawBox as DealHandoffBox) : undefined,
    acquisitionBox: ACQUISITION_BOXES.has(acquisitionRaw)
      ? (acquisitionRaw as 'incoming' | 'outgoing' | 'managed')
      : undefined,
  };
}

function accessSignature(context: WorkspaceContextResponse): string {
  return JSON.stringify([
    context.personal_modules.map((module) => module.key),
    context.workspaces.map((workspace) => [
      workspace.key,
      workspace.modules.map((module) => module.key),
    ]),
  ]);
}

export function UniversalWorkContainer({ context }: { context: WorkspaceContextResponse }) {
  const search = useSearch();
  const [, navigate] = useLocation();
  const workspaceState = useWorkspaceContext();
  const modules = useMemo(() => resolveMyWorkModules(context), [context]);
  const selection = useMemo(() => resolveMyWorkSelection(search, modules), [search, modules]);
  const active = selection.module;
  const signature = useMemo(() => accessSignature(context), [context]);
  // Bounded workspace revalidation advances lastSucceededAt; passing it as a
  // refresh signal lets the mounted module re-fetch live responsibility changes
  // (new tasks/handoffs, revoked assignments) without a reload or extra state.
  const refreshSignal = workspaceState.lastSucceededAt ?? undefined;
  const dealContextAccess = hasDealContextAccess(context);

  useEffect(() => {
    if (!active) return;
    if (!selection.explicit) {
      const canonical = myWorkModuleHref(active);
      const currentQuery = window.location.search || '';
      const nextUrl = `${window.location.pathname}${canonical.includes('?') ? canonical.slice(canonical.indexOf('?')) : ''}`;
      if (currentQuery !== (canonical.includes('?') ? `?${canonical.split('?')[1]}` : '')) {
        window.history.replaceState(null, '', nextUrl);
      }
    }
  }, [active, selection.explicit, search]);

  const handleRefreshAccess = async () => {
    const beforeKey = workspaceState.scopeKey;
    await fetchMe();
    const after = authState.value;
    const afterKey = after.profile && after.token
      ? workspaceContextScopeKey(after.profile, after.token, trainingContextActive.value)
      : null;
    // A profile scope change triggers the hook's scope effect automatically;
    // revalidating the stale scope here would fire a redundant old-scope load.
    if (afterKey !== beforeKey) return;
    await workspaceState.revalidate({ force: true });
  };

  if (!active) return null;

  const dealParams = parseDealHandoffParams(search);
  const moduleKey = `${active.key}:${signature}:${active.kind === 'deal_handoffs' ? `${dealParams.department}:${dealParams.box || ''}` : ''}${active.kind === 'acquisition_handoffs' ? `${dealParams.acquisitionBox || ''}` : ''}`;

  const renderModule = (module: MyWorkModule) => {
    switch (module.kind) {
      case 'commitments':
        return (
          <CommitmentsModule
            search={search}
            refreshSignal={refreshSignal}
            dealContextAccess={dealContextAccess}
          />
        );
      case 'work_queue':
        return (
          <WorkContainer
            moduleMode
            fixedDomain={module.domain}
            refreshSignal={refreshSignal}
          />
        );
      case 'acquisition_handoffs':
        return (
          <HandoffInbox
            initialBox={dealParams.acquisitionBox}
            refreshSignal={refreshSignal}
          />
        );
      case 'deal_handoffs':
        return (
          <DealHandoffInbox
            initialDepartment={dealParams.department}
            initialBox={dealParams.box}
            refreshSignal={refreshSignal}
          />
        );
      case 'transaction_tasks':
        return (
          <TransactionTasksModule
            search={search}
            refreshSignal={refreshSignal}
            dealContextAccess={dealContextAccess}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div class="p-4 space-y-4 max-w-[1800px] mx-auto" data-testid="my-work-page">
      <PageHeader
        title="My Work"
        subtitle="Your personal execution surface across assigned work, commitments and departmental handoffs."
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { void handleRefreshAccess(); }}
            loading={workspaceState.loading}
            data-testid="my-work-refresh"
          >
            Refresh access
          </Button>
        }
      />

      <nav
        role="tablist"
        aria-label="My Work modules"
        class="tabs tabs-boxed w-fit max-w-full overflow-x-auto"
        data-testid="my-work-module-tabs"
      >
        {modules.map((module) => {
          const selected = module.key === active.key;
          return (
            <button
              key={module.key}
              type="button"
              role="tab"
              aria-selected={selected}
              class={`tab whitespace-nowrap ${selected ? 'tab-active' : ''}`}
              onClick={() => {
                if (selected) return;
                const href = myWorkModuleHref(module);
                navigate(href);
              }}
              data-testid={`my-work-module-${module.key}`}
            >
              {module.label}
            </button>
          );
        })}
      </nav>

      <div key={moduleKey} data-testid={`my-work-module-panel-${active.key}`}>
        {renderModule(active)}
      </div>
    </div>
  );
}
