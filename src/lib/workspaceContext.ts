/**
 * frontend/src/lib/workspaceContext.ts
 *
 * Phase 5E canonical workspace context state. The backend
 * GET /api/workspaces/context response is the single source of truth for
 * workspace and module visibility; this module only holds the session-scoped
 * snapshot and the scope key used to invalidate it when identity, role,
 * domain access, capabilities, training state, or the active isolated training
 * context change.
 *
 * An authoritative disabled response (feature flag off, mandatory training
 * restriction, or isolated training context) is deliberately distinct from a
 * failed request: failures keep an error state and a retry/revalidation path
 * instead of silently downgrading into legacy Dashboard data hooks.
 */

import { signal } from '@preact/signals';
import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../api/client';

export const EMPTY_WORKSPACE_CONTEXT: WorkspaceContextResponse = {
  enabled: false,
  default_route: '/dashboard',
  primary_workspace_key: null,
  workspaces: [],
  personal_modules: [],
};

export type WorkspaceContextStatus = 'idle' | 'loading' | 'ready' | 'error' | 'isolated';

export interface WorkspaceContextState {
  status: WorkspaceContextStatus;
  loaded: boolean;
  loading: boolean;
  scopeKey: string | null;
  requestId: number | null;
  data: WorkspaceContextResponse;
  hasData: boolean;
  error: string | null;
  lastAttemptAt: number | null;
  lastSucceededAt: number | null;
}

const INITIAL_STATE: WorkspaceContextState = {
  status: 'idle',
  loaded: false,
  loading: false,
  scopeKey: null,
  requestId: null,
  data: EMPTY_WORKSPACE_CONTEXT,
  hasData: false,
  error: null,
  lastAttemptAt: null,
  lastSucceededAt: null,
};

export const workspaceContextState = signal<WorkspaceContextState>({ ...INITIAL_STATE });

let requestSequence = 0;

export function nextWorkspaceContextRequestId(): number {
  requestSequence += 1;
  return requestSequence;
}

export interface WorkspaceScopeProfileLike {
  id?: string;
  username?: string;
  role?: string;
  manager_id?: string | null;
  prospect_dialer_access?: boolean;
  agent_dialer_access?: boolean;
  buyer_dialer_access?: boolean;
  receives_inbound_calls?: boolean;
  can_send_draft_offers?: boolean;
  can_send_official_offers?: boolean;
  can_manage_dispositions?: boolean;
  can_prepare_buyer_marketing?: boolean;
  can_approve_buyer_marketing?: boolean;
  can_dispatch_assignment_agreements?: boolean;
  can_execute_assignment?: boolean;
  can_coordinate_transactions?: boolean;
  can_close_transactions?: boolean;
  can_view_deal_financials?: boolean;
  can_manage_deal_financials?: boolean;
  can_manage_deal_corrections?: boolean;
  is_demo?: boolean;
  training_restricted?: boolean;
  training_required?: boolean;
  training_requalification_required?: boolean;
  qualification_status?: string;
  organization?: { id?: string; is_demo?: boolean } | null;
  organization_id?: string | null;
}

export function workspaceContextScopeKey(
  profile: WorkspaceScopeProfileLike | null | undefined,
  token: string | null | undefined,
  trainingContextActive = false,
): string {
  return JSON.stringify([
    token ?? '',
    trainingContextActive ? 'training' : 'production',
    profile?.organization?.id ?? profile?.organization_id ?? '',
    profile?.organization?.is_demo === true || profile?.is_demo === true,
    profile?.id ?? '',
    profile?.username ?? '',
    profile?.role ?? '',
    profile?.manager_id ?? '',
    profile?.prospect_dialer_access === true,
    profile?.agent_dialer_access === true,
    profile?.buyer_dialer_access === true,
    profile?.receives_inbound_calls === true,
    profile?.can_send_draft_offers === true,
    profile?.can_send_official_offers === true,
    profile?.can_manage_dispositions === true,
    profile?.can_prepare_buyer_marketing === true,
    profile?.can_approve_buyer_marketing === true,
    profile?.can_dispatch_assignment_agreements === true,
    profile?.can_execute_assignment === true,
    profile?.can_coordinate_transactions === true,
    profile?.can_close_transactions === true,
    profile?.can_view_deal_financials === true,
    profile?.can_manage_deal_financials === true,
    profile?.can_manage_deal_corrections === true,
    profile?.training_restricted === true,
    profile?.training_required === true,
    profile?.training_requalification_required === true,
    profile?.qualification_status ?? '',
  ]);
}

export function resetWorkspaceContext(): void {
  workspaceContextState.value = {
    ...INITIAL_STATE,
    data: EMPTY_WORKSPACE_CONTEXT,
  };
}

export function markWorkspaceContextLoading(
  scopeKey: string,
  requestId: number,
  preserveExisting: boolean,
): void {
  const current = workspaceContextState.value;
  const preserve =
    preserveExisting &&
    current.scopeKey === scopeKey &&
    current.hasData &&
    current.status === 'ready';
  workspaceContextState.value = preserve
    ? {
        ...current,
        loading: true,
        requestId,
        error: null,
        lastAttemptAt: Date.now(),
      }
    : {
        status: 'loading',
        loaded: false,
        loading: true,
        scopeKey,
        requestId,
        data: EMPTY_WORKSPACE_CONTEXT,
        hasData: false,
        error: null,
        lastAttemptAt: Date.now(),
        lastSucceededAt: null,
      };
}

export function setWorkspaceContextData(
  scopeKey: string,
  requestId: number,
  data: WorkspaceContextResponse,
): void {
  const current = workspaceContextState.value;
  if (current.scopeKey !== scopeKey || current.requestId !== requestId) return;
  workspaceContextState.value = {
    status: 'ready',
    loaded: true,
    loading: false,
    scopeKey,
    requestId,
    data,
    hasData: true,
    error: null,
    lastAttemptAt: current.lastAttemptAt,
    lastSucceededAt: Date.now(),
  };
}

export function setWorkspaceContextError(
  scopeKey: string,
  requestId: number,
  message: string,
): void {
  const current = workspaceContextState.value;
  if (current.scopeKey !== scopeKey || current.requestId !== requestId) return;
  if (current.hasData && current.status === 'ready') {
    // A background revalidation failed; keep the last authoritative snapshot
    // usable and surface a recoverable warning/retry rather than discarding it.
    workspaceContextState.value = {
      ...current,
      loading: false,
      error: message,
    };
    return;
  }
  workspaceContextState.value = {
    status: 'error',
    loaded: false,
    loading: false,
    scopeKey,
    requestId,
    data: EMPTY_WORKSPACE_CONTEXT,
    hasData: false,
    error: message,
    lastAttemptAt: current.lastAttemptAt,
    lastSucceededAt: null,
  };
}

/**
 * Enter an isolated training-context shell without requesting production
 * workspace context. The caller's production snapshot is invalidated by the
 * new request id/scope key so a late production response cannot leak into the
 * training exercise, and exiting the exercise starts from a fresh production
 * fetch (no sandbox state can contaminate the production shell).
 */
export function setWorkspaceContextIsolated(scopeKey: string): void {
  workspaceContextState.value = {
    status: 'isolated',
    loaded: true,
    loading: false,
    scopeKey,
    requestId: nextWorkspaceContextRequestId(),
    data: EMPTY_WORKSPACE_CONTEXT,
    hasData: true,
    error: null,
    lastAttemptAt: null,
    lastSucceededAt: null,
  };
}

export function hasPersonalModule(
  context: WorkspaceContextResponse | null | undefined,
  moduleKey: string,
): boolean {
  return Boolean(context?.personal_modules?.some((module) => module.key === moduleKey));
}

export function hasWorkspaceModule(
  context: WorkspaceContextResponse | null | undefined,
  moduleKey: string,
): boolean {
  if (!context?.enabled) return false;
  return context.workspaces.some((workspace) =>
    workspace.modules.some((module) => module.key === moduleKey),
  );
}

export function workspaceSlug(workspace: Pick<WorkspaceDescriptor, 'href' | 'key'>): string {
  const fromHref = workspace.href
    .replace(/^\/workspaces\//, '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '');
  return (fromHref || workspace.key.replace(/_/g, '-')).toLowerCase();
}

export function findWorkspaceBySlug(
  workspaces: WorkspaceDescriptor[],
  slug: string | null | undefined,
): WorkspaceDescriptor | null {
  const normalized = String(slug || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!normalized) return null;
  return (
    workspaces.find((workspace) => {
      const hrefSlug = workspaceSlug(workspace);
      const rawKey = workspace.key.toLowerCase();
      const keySlug = rawKey.replace(/_/g, '-');
      return normalized === hrefSlug || normalized === keySlug || normalized === rawKey;
    }) ?? null
  );
}

export function moduleHref(
  modules: WorkspaceModuleDescriptor[],
  moduleKey: string,
): string | null {
  return modules.find((module) => module.key === moduleKey)?.href ?? null;
}
