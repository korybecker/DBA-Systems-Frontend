/**
 * frontend/src/lib/auth.ts
 * 
 * Authentication utilities for JWT handling with localStorage.
 * Uses @preact/signals for global authentication state.
 */

import { signal, computed } from '@preact/signals';
import { apiGetMe, apiLogin, APIError } from '../api/client';
import { clearAnalyticsQueryCache } from './analyticsQueryCache';
import { performanceScopeKey } from './performanceQueries';
import { resetWorkspaceContext } from './workspaceContext';
import { trainingContextActive } from './academy';

// Constants
const ACCESS_TOKEN_KEY = 'access_token';

// RFC 7807 Problem Details type
export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errors?: Array<Record<string, string>>;
}

// Token response from login
export interface TokenResponse {
  access_token: string;
  token_type: string;
}

// Operator role vocabulary — mirrors the backend operators_role_check CHECK
// constraint (migration 013) and core.deps ROLE_* constants.
export type OperatorRole = 'admin' | 'manager' | 'employee';

// Operator profile returned by GET /api/auth/me
export interface OperatorProfile {
  username: string;
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  role: OperatorRole;
  manager_id: string | null;
  manager_name: string | null;
  prospect_dialer_access: boolean;
  agent_dialer_access: boolean;
  /** Independent buyer/disposition scope (Task 0.8; admins bypass). */
  buyer_dialer_access?: boolean;
  /** Inbound-call eligibility (mirrors operators.receives_inbound_calls). */
  receives_inbound_calls?: boolean;
  /** Explicit employee capability to dispatch draft offers (Phase 5C correction). */
  can_send_draft_offers?: boolean;
  /** Explicit employee capability to dispatch official offer envelopes. */
  can_send_official_offers?: boolean;
  /** Phase 5D independently grantable departmental capabilities. */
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
  /** Tenant-isolated read-only demo organization: sample data only,
   *  calling/texting/emailing disabled (mirrors core.deps.require_not_demo). */
  is_demo?: boolean;
  /** DBA Academy qualification state (determines production access). */
  training_required?: boolean;
  training_qualified_at?: string | null;
  training_requalification_required?: boolean;
  training_restricted?: boolean;
  training_awaiting_configuration?: boolean;
  qualification_status?: string;
  qualification_status_label?: string;
  qualification_progress_percent?: number;
  qualification_lessons_total?: number;
  qualification_lessons_completed?: number;
  /** Continuing education compliance (never restricts production access). */
  compliance_status?: string;
  compliance_status_label?: string;
  ce_outstanding_lessons?: number;
  ce_overdue_lessons?: number;
  organization: {
    id: string;
    name: string;
    is_approved: boolean;
    is_demo?: boolean;
  } | null;
}

// Authentication state signal. Boots authenticated when a token is already
// persisted: a refresh on a deep link (e.g. /leads) must render the auth
// branch immediately, or the unauth catch-all <Redirect to="/"> fires before
// App.tsx's useEffect re-syncs the token and bounces the user to /dashboard.
const storedToken = localStorage.getItem(ACCESS_TOKEN_KEY);
export const authState = signal<{
  isAuthenticated: boolean;
  token: string | null;
  username: string | null;
  profile: OperatorProfile | null;
}>({
  isAuthenticated: !!storedToken,
  token: storedToken,
  username: null,
  profile: null,
});

// Computed signal for isAuthenticated
export const isAuthenticated = computed(() => authState.value.isAuthenticated);

// Computed role helpers for UI gating (admin nav, claim buttons, etc.)
export const isAdmin = computed(() => authState.value.profile?.role === 'admin');

// Computed domain-scope helpers for UI gating (nav items, route guards).
// Admins bypass scope checks (mirrors core.deps.require_*_access). Default
// false while the profile is unhydrated — App.tsx waits for fetchMe()
// (profileChecked) before evaluating any scope-gated route.
export const canAccessProspects = computed(
  () => isAdmin.value || (authState.value.profile?.prospect_dialer_access ?? false),
);
export const canAccessAgents = computed(
  () => isAdmin.value || (authState.value.profile?.agent_dialer_access ?? false),
);
// Buyer/disposition scope (mirrors core.deps.require_buyer_access). Separate
// from prospect access so acquisition-only and disposition-only employees get
// independent surfaces.
export const canAccessBuyers = computed(
  () => isAdmin.value || (authState.value.profile?.buyer_dialer_access ?? false),
);

// Centralized Calls workspace: any communication scope or inbound-call
// eligibility (mirrors backend CallsService._context), admins bypass.
export const canAccessCalls = computed(
  () =>
    isAdmin.value ||
    (authState.value.profile?.prospect_dialer_access ?? false) ||
    (authState.value.profile?.agent_dialer_access ?? false) ||
    (authState.value.profile?.buyer_dialer_access ?? false) ||
    (authState.value.profile?.receives_inbound_calls ?? false),
);

// Tenant-isolated read-only demo account (backend /api/auth/me is_demo).
// Drives the demo banner and disables outbound action UI (calls, texts,
// emails, contract previews/sends, sourcing, API-key creation). Backend
// require_not_demo remains authoritative and returns 403 demo-restricted.
export const isDemo = computed(
  () =>
    authState.value.profile?.is_demo === true ||
    authState.value.profile?.organization?.is_demo === true,
);

// DBA Academy qualification restriction: new employees with incomplete
// qualification training are confined to /training until qualified. The
// backend enforces the same rule on every protected API; this drives the
// frontend redirect/route guard. Admins are never restricted and continuing
// education never restricts. The backend remains authoritative.
export const isTrainingRestricted = computed(() => {
  const profile = authState.value.profile;
  if (!profile) return false;
  if (profile.role === 'admin') return false;
  if (profile.training_restricted === true) return true;
  if (profile.training_required !== true) return false;
  return (
    !profile.training_qualified_at ||
    profile.training_requalification_required === true
  );
});

export const trainingAwaitingConfiguration = computed(
  () =>
    authState.value.profile?.training_awaiting_configuration === true ||
    authState.value.profile?.qualification_status === 'awaiting_configuration',
);

export const trainingStatus = computed(
  () => authState.value.profile?.qualification_status ?? 'not_required',
);

export const trainingComplianceStatus = computed(
  () => authState.value.profile?.compliance_status ?? 'not_applicable',
);

// Team-performance surfaces (mirrors core.deps.require_manager_or_admin):
// admins and managers see the team leaderboard; employees do not.
export const canViewTeamMetrics = computed(
  () => isAdmin.value || authState.value.profile?.role === 'manager',
);

// Per-generation document editing (mirrors the manager/admin gate on
// POST /api/documenso/template-source and the custom_html check on the offer
// paths): admins and managers may customize document content; employees may
// still create documents but not edit the template body.
export const canCustomizeDocuments = computed(
  () => isAdmin.value || authState.value.profile?.role === 'manager',
);

// Seller-pipeline actions (Send Cash Offer, Verbal Offer Given, Qualify to
// Lead). Scoped OUT of the employee role so the cold caller can't fire
// offer-pipeline moves by mistake. Qualify to Buyer is deliberately separate
// (PowerDialerPresenter renders it on buyer-intent leads): buyer sourcing is an
// employee task and POST /api/buyers/from-lead is gated by prospect dialer
// access, not admin. Employees keep Follow-up, Nurture, Call Again, No Answer,
// Dead, and (for buyers) Qualify to Buyer. This is a UI convenience, not a
// security boundary — the backend scope gates remain authoritative.
export const canUseOfferTools = computed(
  () => authState.value.profile?.role !== 'employee',
);
// Phase 5C correction: explicit, independently grantable offer dispatch
// capabilities. Admins and managers preserve role-based capability (backend
// enforces team/opportunity/training scope); employees need an explicit grant.
export const canSendDraftOffers = computed(() => {
  const profile = authState.value.profile;
  if (!profile) return false;
  if (profile.role === 'admin' || profile.role === 'manager') return true;
  return profile.role === 'employee' && profile.can_send_draft_offers === true;
});
export const canSendOfficialOffers = computed(() => {
  const profile = authState.value.profile;
  if (!profile) return false;
  if (profile.role === 'admin' || profile.role === 'manager') return true;
  return profile.role === 'employee' && profile.can_send_official_offers === true;
});
export const operatorDisplayName = computed(() => {
  const profile = authState.value.profile;
  if (!profile) return authState.value.username ?? '';
  const full = `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim();
  return full || profile.username;
});

// Session/request generations protecting authentication state mutations from
// delayed responses belonging to a prior login, logout, or training context.
// Any token change increments the session generation and invalidates every
// outstanding profile refresh; profile refreshes also carry a monotonic
// request sequence so overlapping refreshes can never apply out of order.
let sessionGeneration = 0;
let profileRequestSeq = 0;
let activeProfileController: AbortController | null = null;

function invalidateSessionRequests(): void {
  sessionGeneration += 1;
  profileRequestSeq += 1;
  activeProfileController?.abort();
  activeProfileController = null;
}

/**
 * Monotonic session generation incremented on every token save/remove.
 * API responses capture this value when issued so a delayed 401 from a
 * superseded session (including logout/login with the same token string)
 * cannot log out the current session.
 */
export function getSessionGeneration(): number {
  return sessionGeneration;
}

/**
 * Save JWT token to localStorage and update auth state
 */
export function saveToken(token: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, token);
  invalidateSessionRequests();
  // A new authenticated session must never reuse analytics or workspace
  // navigation cached for a prior login, organization, role or scope.
  clearAnalyticsQueryCache();
  resetWorkspaceContext();
  authState.value = {
    ...authState.value,
    token,
    isAuthenticated: true,
    username: null,
    profile: null,
  };
}

/**
 * Get JWT token from localStorage
 */
export function getToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

/**
 * Decode the current JWT and return the operator username (`sub` claim).
 * Returns null when no valid token is present. Used for analytics attribution.
 */
export function getOperatorUsername(): string | null {
  const token = getToken();
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return decoded.sub ?? null;
  } catch {
    return null;
  }
}

/**
 * Remove JWT token from localStorage and clear auth state
 */
export function removeToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  invalidateSessionRequests();
  clearAnalyticsQueryCache();
  resetWorkspaceContext();
  authState.value = {
    isAuthenticated: false,
    token: null,
    username: null,
    profile: null,
  };
}

/**
 * Fetch the current operator profile (role, scopes, organization) and store
 * it in the auth state. Keeps UI gating in sync with live backend state.
 *
 * A delayed response is only applied when the session token, session
 * generation, latest request sequence, and training context still match the
 * request that produced it. A stale 401 can only log out the session that
 * issued it, never a newer login.
 */
export async function fetchMe(): Promise<OperatorProfile | null> {
  const token = getToken();
  if (!token) return null;
  const generation = sessionGeneration;
  const trainingContext = trainingContextActive.value;
  const requestSeq = ++profileRequestSeq;
  // A newer refresh supersedes any in-flight one; abort it so it cannot
  // resolve after logout/login or training-context transitions.
  activeProfileController?.abort();
  const controller = new AbortController();
  activeProfileController = controller;
  const isCurrent = () =>
    generation === sessionGeneration
    && getToken() === token
    && requestSeq === profileRequestSeq
    && trainingContextActive.value === trainingContext
    && !controller.signal.aborted;
  try {
    const profile = await apiGetMe({ signal: controller.signal });
    if (!isCurrent()) return null;
    const previousProfile = authState.value.profile;
    if (
      previousProfile
      && performanceScopeKey(previousProfile as never) !== performanceScopeKey(profile as never)
    ) {
      clearAnalyticsQueryCache();
    }
    authState.value = {
      ...authState.value,
      username: profile.username,
      profile,
    };
    return profile;
  } catch (err) {
    if (err instanceof APIError && err.status === 401) {
      if (isCurrent()) logout();
    } else if (!(err as { name?: string })?.name?.includes('Abort')) {
      console.error('Failed to load operator profile:', err);
    }
    return null;
  } finally {
    if (activeProfileController === controller) {
      activeProfileController = null;
    }
  }
}

/**
 * Extract a human-readable message from a failed auth request.
 * FastAPI wraps RFC 7807 problem details in { detail: {...} }.
 */
export function extractAuthError(err: unknown): { message: string; code: string | null; organizationName: string | null } {
  const body = err as any;
  const detail = body?.detail;
  if (detail && typeof detail === 'object') {
    return {
      message: typeof detail.detail === 'string' ? detail.detail : (detail.title || 'Request failed.'),
      code: typeof detail.code === 'string' ? detail.code : null,
      organizationName: typeof detail.organization_name === 'string' ? detail.organization_name : null,
    };
  }
  return {
    message: typeof detail === 'string' ? detail : 'Request failed. Please try again.',
    code: null,
    organizationName: null,
  };
}

/**
 * Login with username and password
 * Returns TokenResponse on success, throws ProblemDetail on failure
 */
export async function login(username: string, password: string): Promise<TokenResponse> {
  // The HTTP call lives in the single fetch gateway (api/client.ts); this
  // function owns only the signal/token bookkeeping.
  const data = await apiLogin(username, password);
  saveToken(data.access_token);
  // Hydrate role/scope profile for UI gating (admin nav, claim buttons).
  await fetchMe();
  return data;
}

/**
 * Logout - remove token and clear state
 */
export function logout(): void {
  removeToken();
}

/**
 * Check if user is authenticated
 */
export function checkAuth(): boolean {
  const token = getToken();
  if (token) {
    authState.value = {
      ...authState.value,
      token,
      isAuthenticated: true,
    };
    return true;
  }
  return false;
}
