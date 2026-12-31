/**
 * frontend/src/lib/workspaceContext.ts
 *
 * Phase 5E canonical workspace context state. The backend
 * GET /api/workspaces/context response is the single source of truth for
 * workspace and module visibility; this module only holds the session-scoped
 * snapshot and the scope key used to invalidate it when identity, role,
 * domain access, capabilities, or training state change.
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

export interface WorkspaceContextState {
  loaded: boolean;
  loading: boolean;
  scopeKey: string | null;
  data: WorkspaceContextResponse;
  error: string | null;
}

const INITIAL_STATE: WorkspaceContextState = {
  loaded: false,
  loading: false,
  scopeKey: null,
  data: EMPTY_WORKSPACE_CONTEXT,
  error: null,
};

export const workspaceContextState = signal<WorkspaceContextState>({ ...INITIAL_STATE });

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
): string {
  return JSON.stringify([
    token ?? '',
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
  workspaceContextState.value = { ...INITIAL_STATE, data: EMPTY_WORKSPACE_CONTEXT };
}

export function markWorkspaceContextLoading(scopeKey: string): void {
  workspaceContextState.value = {
    loaded: false,
    loading: true,
    scopeKey,
    data: EMPTY_WORKSPACE_CONTEXT,
    error: null,
  };
}

export function setWorkspaceContextData(scopeKey: string, data: WorkspaceContextResponse): void {
  if (workspaceContextState.value.scopeKey !== scopeKey) return;
  workspaceContextState.value = {
    loaded: true,
    loading: false,
    scopeKey,
    data,
    error: null,
  };
}

export function setWorkspaceContextError(scopeKey: string, message: string): void {
  if (workspaceContextState.value.scopeKey !== scopeKey) return;
  workspaceContextState.value = {
    loaded: true,
    loading: false,
    scopeKey,
    data: EMPTY_WORKSPACE_CONTEXT,
    error: message,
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
