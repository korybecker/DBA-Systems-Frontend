/**
 * frontend/src/api/client.ts
 *
 * Typed API client functions for the DBA System backend.
 * Every function injects the JWT auth token from localStorage.
 *
 * This module is the SINGLE source of truth for all backend communication.
 * Components and hooks must never call fetch() directly â€” add a function here.
 */

import type {
  Agent,
  BlastApprovalPreview,
  BlastHistoryResponse,
  BlastResponse,
  BlastStatus,
  Buyer,
  BuyerBuyBox,
  BuyerBuyBoxHistoryEntry,
  BuyerBuyBoxListResponse,
  BuyerBuyBoxPayload,
  BuyerDistribution,
  BuyerDistributionPayload,
  BuyerListResponse,
  BuyerMarketAttribution,
  BuyerMarketOption,
  BuyerPayload,
  OpportunityAssignmentResponse,
  HandoffDetailResponse,
  HandoffListResponse,
  HandoffMutationResponse,
  HandoffCreatePayload,
  EligibleHandoffRecipient,
  BuyerQualificationHistoryEntry,
  BuyerRepresentative,
  CalendarResponse,
  CampaignMembership,
  EventStatus,
  Lead,
  RelationshipStatus,
  LeadBoardResponse,
  LeadListResponse,
  Market,
  MarketPayload,
  MarketingEntry,
  MarketingEntryListResponse,
  MarketingEntryDocumentListResponse,
  MarketingContractGeneratePayload,
  MarketingEntryPayload,
  MarketingRecipientsResponse,
  MarketingSendLogResponse,
  MarketingSendResult,
  MarketingSettings,
  MarketsToSourceResponse,
  SubscriptionStatus,
  TrashEvent,
} from '../lib/types';
import { getToken, logout } from '../lib/auth';
import type { OperatorProfile, OperatorRole, TokenResponse } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { clearAnalyticsQueryCache } from '../lib/analyticsQueryCache';
import type {
  CallDetail,
  CallFilterOptions,
  CallListResponse,
  CallsQuery,
  CallbackDetailResponse,
  CallbackListResponse,
  CallbackQuery,
  CallbackSummary,
  CallbackTimelineResponse,
  LegacyReviewItem,
  NeedsCallbackQuery,
  NeedsCallbackResponse,
  ObligationDetail,
} from '../lib/calls';
import type {
  OutstandingOutcomesResponse,
  PostCallActionPayload,
  PostCallContext,
  PostCallOutcomeResponse,
  PostCallOutcomeSubmitPayload,
} from '../lib/postCall';
import type {
  AcademyActionCatalog,
  AcademyAdminLesson,
  AcademyAdminProgram,
  AcademyAdminUnit,
  AcademyAssessmentResult,
  AcademyDeadlinePayload,
  AcademyEmployeeDetail,
  AcademyEmployeeTrainingRow,
  AcademyHome,
  AcademyLessonDetail,
  AcademyPracticalActionResult,
  AcademyPracticalWorkspace,
  AcademyProgramDetail,
  AcademyPublishImpact,
  AcademyQuizSubmitResult,
  ComplianceStatusSlug,
  QualificationStatusSlug,
} from '../lib/academy';

import type { CommitmentListResponse, CommitmentSummary, ContactTimelineResponse, ContactType } from '../lib/timeline';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

/** Well-known slug ID for the "System: No Answer" campaign list. */
export const NO_ANSWER_LIST_ID = 'prospect-no-answer-list';

/** Facebook inbound-lead queue (speed-to-lead default drop point). */
export const FACEBOOK_LIST_ID = 'prospect-facebook-list';

/** Buyer dialer queues (migration 073) â€” mirror backend db/system_lists.py. */
export const BUYER_ACTIVE_DEALS_LIST_ID = 'buyer-active-deals-list';
export const BUYER_NURTURE_LIST_ID = 'buyer-nurture-list';
export const BUYER_NO_ANSWER_LIST_ID = 'buyer-no-answer-list';
export const BUYER_CALL_AGAIN_LIST_ID = 'buyer-call-again-list';
export const BUYER_TEXTED_BACK_LIST_ID = 'buyer-texted-back-list';
export const BUYER_CALLBACKS_LIST_ID = 'buyer-callbacks-list';
export const BUYER_NO_ANSWER_COUNT_CAP = 2;

/** Dialable Facebook no-answer redial queue. */
export const FACEBOOK_NO_ANSWER_LIST_ID = 'prospect-facebook-no-answer-list';

/**
 * The Facebook inbound + redial queues. Members hold raw inbound leads
 * (kanban_stage = 'Ingested') plus requeued no-answers, so queue fetches for
 * these lists must NOT filter on stage = 'Prospect'; they never contain
 * later-pipeline stages, so omitting the filter cannot leak Offer Submitted
 * leads. Mirrors backend facebook_leads/schemas.py FACEBOOK_LIST_ID.
 */
export const FACEBOOK_DIAL_LISTS = new Set([FACEBOOK_LIST_ID, FACEBOOK_NO_ANSWER_LIST_ID]);

/** Agent No-Answer redial queue (min-count rotation; power dialer only). */
export const AGENT_NO_ANSWER_LIST_ID = 'agent-no-answer-list';

/** Agent pipeline queues used by the "do not demote an active deal" guard. */
export const AGENT_ACTIVE_DEALS_LIST_ID = 'agent-active-deals-list';
export const AGENT_NURTURE_LIST_ID = 'agent-nurture-list';

/** Engaged cohort: agents who reply by text leave the No-Answer queue here. */
export const AGENT_TEXTED_BACK_LIST_ID = 'agent-texted-back-list';

/**
 * Cold-caller re-dial queue. Kept distinct from Agent: Callbacks (missed
 * inbound calls) and Agent: Nurture (long-term parking); moving an agent here
 * creates no calendar event.
 */
export const AGENT_CALL_AGAIN_LIST_ID = 'agent-call-again-list';

/** Prospect long-term parking queue (no calendar event is created). */
export const PROSPECT_NURTURE_LIST_ID = 'prospect-nurture-list';

/** Prospect re-dial queue, distinct from Callbacks and Nurture. */
export const PROSPECT_CALL_AGAIN_LIST_ID = 'prospect-call-again-list';

/** Engaged prospect queue: any inbound reply lands here (SmsService). */
export const PROSPECT_TEXTED_BACK_LIST_ID = 'prospect-texted-back-list';

/**
 * Monotonic No-Answer attempt cap. The agent dialer hides the No Answer action
 * once no_answer_count reaches this â€” forcing a follow-up (Nurture), Call
 * Again, or a trash so the redial queue always terminates. Mirrors backend
 * agents/service.py AGENT_NO_ANSWER_COUNT_CAP.
 */
export const AGENT_NO_ANSWER_COUNT_CAP = 2;

function authHeaders(): HeadersInit {
  const token = getToken();
  if (!token) return {};
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (trainingContextActive.value) {
    // Only sent while a practical exercise/assessment workspace is active:
    // backend routes the request to the employee's isolated training sandbox.
    headers['X-Training-Context'] = '1';
  }
  return headers;
}

/**
 * APIError thrown when a fetch response is not OK.
 */
export class APIError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'APIError';
    this.status = status;
  }
}

/**
 * Centralized RFC 7807 problem-detail extraction + 401 contract (S-11/S-12).
 *
 * The 12+ hand-rolled extractors and the 20+ duplicated `logout() + redirect`
 * blocks used to be copy-pasted across this file (the KNOWN DRIFT tracked in
 * src/api/AGENTS.md). They now all funnel through this ONE helper.
 *
 * - 401 => the JWT is dead: logout(), redirect to /login, then throw
 *   APIError(401) so the promise never resolves into a success path.
 * - any other non-ok => throw APIError carrying the most specific
 *   human-readable message: `detail.detail` (FastAPI's double-wrapped problem
 *   body) ?? `detail` (a bare string body) ?? `fallback` ??
 *   `Request failed: <status>`.
 *
 * Only call this for a NON-OK response: it always throws (`never`).
 */
async function handleProblemDetail(res: Response, fallback?: string): Promise<never> {
  if (res.status === 401) {
    logout();
    window.location.href = '/login';
    throw new APIError('Unauthorized', 401);
  }
  const fallbackMessage = fallback || `Request failed: ${res.status}`;
  const errData = await res.json().catch(() => null);
  const detail = errData?.detail?.detail || errData?.detail || fallbackMessage;
  throw new APIError(typeof detail === 'string' ? detail : fallbackMessage, res.status);
}

/**
 * Handle a fetch Response: if 401, logout and redirect immediately.
 * Otherwise throw an APIError (with the parsed RFC 7807 detail) on non-ok.
 */
async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    await handleProblemDetail(res);
  }
  return res.json() as Promise<T>;
}

/**
 * Handle a response that returns no JSON body (e.g. 204 No Content).
 * Applies the same 401 redirect and problem-detail semantics as handleResponse.
 */
async function handleVoidResponse(res: Response): Promise<void> {
  if (!res.ok) {
    await handleProblemDetail(res);
  }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// REQUEST HELPERS â€” standardized auth + error handling for every endpoint
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/** GET that parses a JSON response. */
async function get<T>(path: string, options?: { signal?: AbortSignal }): Promise<T> {
  const url = `${BASE_URL}${path}`;
  const headers = authHeaders();
  let response: Response;
  try {
    response = await fetch(url, {
      headers,
      signal: options?.signal,
    });
  } catch (err) {
    // Some test runtimes (jsdom + Node undici) reject cross-realm
    // AbortSignal instances before the request starts. Fall back to an
    // un-signalled fetch only for that specific incompatibility; real
    // browser aborts still propagate unchanged.
    if (
      options?.signal &&
      err instanceof TypeError &&
      /AbortSignal|Expected signal/i.test(err.message)
    ) {
      response = await fetch(url, { headers });
    } else {
      throw err;
    }
  }
  return handleResponse<T>(response);
}

/** GET that parses a JSON response, with no-store cache semantics. */
async function getNoStore<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: authHeaders(),
    cache: 'no-store',
  });
  return handleResponse<T>(response);
}

/** POST with a JSON body that parses a JSON response. */
async function post<T>(
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
      ...(extraHeaders || {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return handleResponse<T>(response);
}

/** POST with a JSON body and no response body expected. */
async function postVoid(path: string, body?: unknown): Promise<void> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return handleVoidResponse(response);
}

/** PATCH with a JSON body that parses a JSON response. */
async function patch<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(response);
}

/**
 * PATCH that preserves the backend's RFC 7807 detail message on failure.
 * Consolidation target for the problem-detail-preserving copies in
 * apiImportLeads / apiCreateEmployee / apiUpdateEmployee / apiCreateAgent /
 * postOffer (known drift) â€” new endpoints use this instead of a new copy.
 */
async function patchWithProblemDetail<T>(path: string, body: unknown, fallback: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await handleProblemDetail(response, fallback);
  }
  return response.json() as Promise<T>;
}

/** PUT helper preserving RFC 7807 problem detail (same contract as PATCH/POST). */
async function putWithProblemDetail<T>(path: string, body: unknown, fallback: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await handleProblemDetail(response, fallback);
  }
  return response.json() as Promise<T>;
}

/** DELETE with no response body expected. */
async function del(path: string): Promise<void> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handleVoidResponse(response);
}

/**
 * DELETE that preserves the backend's RFC 7807 detail message on failure,
 * with a JSON response body (mirrors postWithProblemDetail / patchWithProblemDetail).
 */
async function deleteWithProblemDetail<T>(path: string, fallback: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) {
    await handleProblemDetail(response, fallback);
  }
  return response.json() as Promise<T>;
}

/** Build a query string, skipping null/undefined/empty values. */
function toQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Normalize a list response that may be a bare array OR an `{ items }`
 * envelope (Â§10 trap). The backend is migrating the five deviating list
 * endpoints to the pagination envelope; shipping this tolerance FIRST means
 * the views keep working with the current bare arrays AND the future
 * envelope, so this half can land before the backend change. Callers keep
 * their existing array return types.
 */
export function unwrapItems<T>(d: unknown): T[] {
  if (Array.isArray(d)) return d as T[];
  const items = (d as { items?: unknown } | null | undefined)?.items;
  return Array.isArray(items) ? (items as T[]) : [];
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// AUTH â€” login + profile hydration (delegated from lib/auth.ts)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Exchange credentials for a JWT. POST /api/auth/login.
 *
 * On failure the parsed RFC 7807 body is thrown verbatim (not wrapped) so
 * Login.tsx can feed it to extractAuthError for the ORG_PENDING branch.
 */
export async function apiLogin(username: string, password: string): Promise<TokenResponse> {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    const error: unknown = await response.json();
    throw error;
  }
  return response.json() as Promise<TokenResponse>;
}

/**
 * Fetch the current operator's profile (role, scopes, org) for the caller's
 * Bearer token. GET /api/auth/me. Throws APIError on failure; a 401 is turned
 * into logout() + redirect by handleResponse (the session is dead).
 */
export async function apiGetMe(): Promise<OperatorProfile> {
  return get<OperatorProfile>('/api/auth/me');
}

/**
 * One active operator in the caller's organization. Powers the appointment
 * assignee picker (every caller may assign to anyone in the org) and the
 * admin/manager calendar team filter (direct reports keyed by manager_id).
 */
export interface OrgOperator {
  id: string;
  username: string;
  display_name: string;
  role: OperatorRole;
  manager_id: string | null;
}

/**
 * Fetch active operators in the caller's organization.
 * GET /api/auth/operators
 */
export async function apiGetOrgOperators(): Promise<OrgOperator[]> {
  return get<OrgOperator[]>('/api/auth/operators');
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// LEADS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Fetch a single lead by ID.
 */
export async function apiGetLead(id: string): Promise<Lead> {
  return get<Lead>(`/api/leads/${id}`);
}

/**
 * Fetch the Meta ad creative a lead clicked as an object URL for <img>/<video>.
 * GET /api/leads/{id}/ad-creative with the Bearer token in the Authorization
 * header (never the URL). Returns a blob: object URL the caller MUST revoke on
 * unmount. Throws APIError 404 when the lead has no attributable creative, so
 * callers treat it as "no media" rather than an error.
 */
export async function apiCreateLeadAdCreativeUrl(leadId: string): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/leads/${encodeURIComponent(leadId)}/ad-creative`, {
    headers: authHeaders(),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    throw new APIError(`Failed to load ad creative: ${response.status}`, response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/**
 * Fetch recent leads (limited for dashboard activity).
 * Returns the LeadListResponse with items, total, page, per_page, pages.
 */
export async function apiGetLeads(
  perPage?: number,
  options?: { signal?: AbortSignal },
): Promise<LeadListResponse> {
  const url = perPage ? `/api/leads?per_page=${perPage}` : '/api/leads';
  return get<LeadListResponse>(url, options);
}

/**
 * Fetch leads with arbitrary filters. Server-side pagination, search, stage /
 * source filters and whitelisted column sort. System no-answer list ids are
 * normalized slug -> UUID (known drift) so the members the dialer/seeds assign
 * actually appear.
 *
 * `pipeline_only` scopes to the active pipeline stages (the Leads list view) so
 * the client never downloads and discards Prospect/Agent Listing rows.
 */
export async function apiGetLeadsFiltered(params: {
  stage?: string;
  list_id?: string;
  agent_id?: string;
  search?: string;
  lead_source?: string;
  market?: string;
  pipeline_only?: boolean;
  buyer_intent?: boolean;
  sort_by?: string;
  sort_dir?: string;
  page?: number;
  per_page?: number;
  /** Phase 1 seller-prospect ownership filter: all | mine | unassigned | inactive | operator id. */
  assigned_representative?: string;
  /** Phase 5C opportunity responsibility filter: mine | unassigned | operator id. */
  opportunity_owner?: string;
  acquisition_method?: string;
}): Promise<LeadListResponse> {
  return getNoStore<LeadListResponse>(`/api/leads${toQuery(params)}`);
}

/**
 * Fetch the entire kanban board in a single slim request.
 *
 * GET /api/leads/board returns every lead in the active pipeline stages
 * (already stage-scoped server-side, no pagination, no call_logs join). The
 * board renders all five columns at once, so this replaces the previous
 * page-by-page walk of /api/leads.
 */
export async function apiGetLeadsBoard(): Promise<LeadBoardResponse> {
  return getNoStore<LeadBoardResponse>('/api/leads/board');
}

/**
 * Create a new lead manually.
 * POST /api/leads with lead data.
 */
export async function apiCreateLead(data: Record<string, unknown>): Promise<Lead> {
  return post<Lead>('/api/leads', data);
}

/**
 * Update arbitrary fields on a lead.
 * PATCH /api/leads/{leadId} with the provided partial body.
 */
export async function apiUpdateLead(leadId: string, updates: Record<string, unknown>): Promise<Lead> {
  return patch<Lead>(`/api/leads/${leadId}`, updates);
}

/**
 * Update a lead's kanban stage (dialer disposition / offer lifecycle).
 * PATCH /api/leads/{leadId}/stage with { kanban_stage: string }
 */
export async function apiUpdateLeadStage(leadId: string, kanbanStage: string): Promise<Lead> {
  return patch<Lead>(`/api/leads/${leadId}/stage`, { kanban_stage: kanbanStage });
}

/**
 * Schedule a follow-up for a lead by setting next_follow_up_at.
 * PATCH /api/leads/{leadId} with { next_follow_up_at: string }
 */
export async function apiScheduleFollowUp(leadId: string, followUpAt: string): Promise<Lead> {
  return patch<Lead>(`/api/leads/${leadId}`, { next_follow_up_at: followUpAt });
}

/**
 * Record a verbal offer for a lead.
 * POST /api/leads/{leadId}/verbal-offer
 * Idempotent: each lead can receive at most one verbal offer. The marker never
 * moves the lead's kanban stage (migration 054 retired the 'Verbal Offer
 * Submitted' stage); it renders as a card badge instead.
 */
export async function apiRecordVerbalOffer(leadId: string): Promise<Lead> {
  return post<Lead>(`/api/leads/${leadId}/verbal-offer`, {});
}

/**
 * Reassign a lead to the "No Answer" list.
 * PATCH /api/leads/{leadId} with { list_id: string }
 * The kanban_stage is NOT changed â€” remains as Prospect.
 */
export async function apiAssignToNoAnswerList(leadId: string, listId: string): Promise<Lead> {
  return patch<Lead>(`/api/leads/${leadId}`, { list_id: listId });
}

/**
 * Soft-delete a lead.
 */
export async function apiDeleteLead(leadId: string): Promise<void> {
  return del(`/api/leads/${leadId}`);
}

/**
 * Bulk-import leads from a parsed CSV.
 * POST /api/leads/import with { list_name, is_buyer_list, leads }
 * Preserves the backend's RFC 7807 detail message on failure.
 */
export interface BulkImportResponse {
  list_id: string;
  list_name: string;
  imported_count: number;
  lead_ids: string[];
  request_id?: string | null;
  skipped_count?: number;
  created_count?: number;
  enriched_count?: number;
  duplicate_count?: number;
  invalid_count?: number;
}

/** GET /api/leads/import/status â€” reconciles a timed-out import. */
export interface BulkImportStatusResponse {
  status: 'completed' | 'pending';
  request_id: string;
  list_id: string | null;
  list_name: string | null;
  imported_count: number;
  is_buyer_list: boolean;
}

export async function apiImportLeads(
  listName: string,
  leads: Record<string, unknown>[],
  options?: {
    isBuyerList?: boolean;
    requestId?: string;
    /** Explicit investment markets for a buyer campaign import (never inferred from mailing). */
    investmentMarkets?: Array<{ city?: string | null; state: string }>;
    /** Optional existing campaign to append to (Phase 3). */
    campaignListId?: string;
  },
): Promise<BulkImportResponse> {
  return postWithProblemDetail<BulkImportResponse>(
    '/api/leads/import',
    {
      list_name: listName,
      ...(options?.campaignListId ? { campaign_list_id: options.campaignListId } : {}),
      is_buyer_list: options?.isBuyerList ?? false,
      leads,
      ...(options?.requestId ? { request_id: options.requestId } : {}),
      ...(options?.investmentMarkets && options.investmentMarkets.length > 0
        ? { investment_markets: options.investmentMarkets }
        : {}),
    },
    'Import failed',
  );
}

/**
 * Look up whether an import with the given client request_id committed.
 * Used by the import hook to reconcile a gateway-timeout/network error so a
 * slow-but-successful import is shown as success, not "Import failed".
 */
export async function apiGetImportStatus(requestId: string): Promise<BulkImportStatusResponse> {
  return get<BulkImportStatusResponse>(
    `/api/leads/import/status?request_id=${encodeURIComponent(requestId)}`,
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// CAMPAIGN LISTS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface CampaignList {
  id: string;
  name: string;
  list_type?: string;
  /** Buyer list flag. Buyer lists are now list_type='BUYER' (migration 073). */
  is_buyer_list?: boolean;
  /** Directory list flag (migration 074): unconfirmed directory agents. */
  is_directory?: boolean;
  market_city?: string | null;
  market_state?: string | null;
  created_at: string;
  claimed_by_user_id?: string | null;
  claimed_by_name?: string | null;
  claimed_at?: string | null;
  /** Set when the list has been batch-texted (backend stamps it on /api/sms/batch). */
  last_texted_at?: string | null;
}

/**
 * Fetch campaign lists for the IDE-style list sidebars.
 * GET /api/prospects/lists?list_type=PROSPECT|AGENT
 */
export async function apiGetCampaignLists(listType: 'PROSPECT' | 'AGENT' | 'BUYER'): Promise<CampaignList[]> {
  return unwrapItems<CampaignList>(await get(`/api/prospects/lists?list_type=${listType}`));
}

/**
 * Create a custom campaign list. Any caller with the matching dialer scope may
 * create one; the backend rejects duplicate names per organization + type with
 * a 409 duplicate-resource problem detail (surfaced by the picker).
 * POST /api/lists
 */
export async function apiCreateCampaignList(
  name: string,
  listType: 'AGENT' | 'PROSPECT' | 'BUYER' = 'AGENT',
): Promise<CampaignList> {
  return postWithProblemDetail<CampaignList>(
    '/api/lists',
    { name, list_type: listType },
    'Failed to create list.',
  );
}

/**
 * Delete a campaign list (ADMIN only), moving every member prospect/agent
 * to its Trash page section. System lists are rejected by the backend.
 * DELETE /api/lists/{listId}
 */
export interface DeleteListResponse {
  list_id: string;
  list_name: string;
  trashed_prospects: number;
  trashed_agents: number;
  trashed_buyers?: number;
  message: string;
}

export async function apiDeleteCampaignList(listId: string): Promise<DeleteListResponse> {
  return deleteWithProblemDetail<DeleteListResponse>(
    `/api/lists/${listId}`,
    'Failed to delete list.',
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// LIST CLAIMING
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface ClaimState {
  list_id: string;
  list_name: string;
  claimed_by_user_id: string | null;
  claimed_by_name: string | null;
  claimed_at: string | null;
  message: string;
}

/**
 * POST helper that preserves the backend's RFC 7807 detail message on failure.
 * `body` is optional (the claim endpoints post an empty body); `fallback` is
 * used when the response carries no parseable problem detail.
 */
async function postWithProblemDetail<T>(
  path: string,
  body?: unknown,
  fallback?: string,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json', ...(extraHeaders || {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    await handleProblemDetail(response, fallback);
  }
  return response.json() as Promise<T>;
}

/**
 * Claim a campaign list for the current caller.
 * POST /api/lists/{listId}/claim
 */
export async function apiClaimList(listId: string): Promise<ClaimState> {
  return postWithProblemDetail<ClaimState>(`/api/lists/${listId}/claim`);
}

/**
 * Release a claimed list (owner unclaim, or admin force release).
 * POST /api/lists/{listId}/unclaim
 */
export async function apiUnclaimList(listId: string): Promise<ClaimState> {
  return postWithProblemDetail<ClaimState>(`/api/lists/${listId}/unclaim`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// ORGANIZATION ONBOARDING (PUBLIC)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface OrgSignupRequest {
  organization_name: string;
  first_name: string;
  last_name: string;
  email: string;
  password: string;
}

export interface OrgSignupResponse {
  organization_id: string;
  organization_name: string;
  is_approved: boolean;
  message: string;
}

/**
 * Register a new organization (public â€” no auth token required).
 * POST /api/organizations/signup
 */
export async function apiSignupOrganization(body: OrgSignupRequest): Promise<OrgSignupResponse> {
  const response = await fetch(`${BASE_URL}/api/organizations/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Registration failed');
  }
  return response.json() as Promise<OrgSignupResponse>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// ADMIN TEAM MANAGEMENT
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Mirrors the backend operators_role_check CHECK constraint (migration 013)
// and the OperatorRole union in lib/auth.ts.
export type TeamRole = 'admin' | 'manager' | 'employee';

export interface TeamEmployee {
  id: string;
  first_name: string | null;
  last_name: string | null;
  display_name: string;
  email: string | null;
  username: string;
  role: TeamRole;
  is_active: boolean;
  prospect_dialer_access: boolean;
  agent_dialer_access: boolean;
  buyer_dialer_access: boolean;
  /**
   * Whether this operator is rung by inbound calls and counted as "online"
   * for offline call forwarding. Opt an app/ops admin out so their presence
   * never blocks a forward to the configured cell.
   */
  receives_inbound_calls: boolean;
  can_send_draft_offers?: boolean;
  can_send_official_offers?: boolean;
  can_manage_dispositions?: boolean;
  can_prepare_buyer_marketing?: boolean;
  can_approve_buyer_marketing?: boolean;
  can_coordinate_transactions?: boolean;
  manager_id: string | null;
  manager_name: string | null;
  claimed_lists: Array<{ id: string; name: string; list_type: string }>;
  created_at: string;
  // DBA Academy qualification + continuing education compliance (Team column).
  training_required?: boolean;
  qualification_status?: QualificationStatusSlug;
  qualification_status_label?: string;
  qualification_progress_percent?: number;
  qualification_lessons_total?: number;
  qualification_lessons_completed?: number;
  training_qualified_at?: string | null;
  requalification_required?: boolean;
  awaiting_configuration?: boolean;
  restricted?: boolean;
  compliance_status?: ComplianceStatusSlug;
  compliance_status_label?: string;
  ce_outstanding_lessons?: number;
  ce_overdue_lessons?: number;
  training_display_label?: string;
  assigned_program_ids?: string[];
  // Phase 1 departmental affiliation + operational responsibilities
  // (descriptive metadata; never changes authorization).
  primary_department?: string | null;
  primary_department_label?: string | null;
  departments?: string[];
  department_labels?: string[];
  responsibilities?: string[];
  responsibility_labels?: string[];
}

export interface EmployeeCreatePayload {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  role: TeamRole;
  prospect_dialer_access: boolean;
  agent_dialer_access: boolean;
  /** Independent buyer/disposition scope; new accounts default false. */
  buyer_dialer_access: boolean;
  /** Explicit employee offer-dispatch capabilities (default false). */
  can_send_draft_offers?: boolean;
  can_send_official_offers?: boolean;
  can_manage_dispositions?: boolean;
  can_prepare_buyer_marketing?: boolean;
  can_approve_buyer_marketing?: boolean;
  can_coordinate_transactions?: boolean;
  manager_id: string | null;
  /** DBA Academy programs to assign (new employees are always training-required). */
  program_ids?: string[];
  primary_department?: string | null;
  additional_departments?: string[];
  responsibility_preset?: string | null;
  responsibilities?: string[];
}

export interface EmployeeUpdatePayload {
  is_active?: boolean;
  role?: TeamRole;
  prospect_dialer_access?: boolean;
  agent_dialer_access?: boolean;
  buyer_dialer_access?: boolean;
  /** Whether this operator receives/answers inbound calls. */
  receives_inbound_calls?: boolean;
  /** Explicit employee offer-dispatch capabilities. */
  can_send_draft_offers?: boolean;
  can_send_official_offers?: boolean;
  can_manage_dispositions?: boolean;
  can_prepare_buyer_marketing?: boolean;
  can_approve_buyer_marketing?: boolean;
  can_coordinate_transactions?: boolean;
  /** Omitted = unchanged; explicit null = clear the assignment. */
  manager_id?: string | null;
  /** DBA Academy program assignment / requalification controls. */
  program_ids?: string[];
  training_required?: boolean;
  require_requalification?: boolean;
  primary_department?: string | null;
  additional_departments?: string[];
  responsibility_preset?: string | null;
  responsibilities?: string[];
  confirm_preset_change?: boolean;
}

export interface DepartmentCatalogItem {
  id: string;
  label: string;
}

export interface ResponsibilityCatalogItem {
  id: string;
  label: string;
  department_id: string;
}

export interface ResponsibilityPreset {
  id: string;
  label: string;
  default_department: string;
  responsibilities: string[];
}

export interface TeamCatalogResponse {
  departments: DepartmentCatalogItem[];
  responsibilities: ResponsibilityCatalogItem[];
  presets: ResponsibilityPreset[];
}

export interface DeactivationImpact {
  employee_id: string;
  owned_agents: number;
  owned_buyers: number;
  assigned_leads: number;
  assigned_prospects: number;
  outstanding_follow_ups: number;
  assigned_conversations: number;
}

export async function apiGetTeamCatalog(): Promise<TeamCatalogResponse> {
  return get<TeamCatalogResponse>('/api/admin/team/catalog');
}

export async function apiGetDeactivationImpact(employeeId: string): Promise<DeactivationImpact> {
  return get<DeactivationImpact>(
    `/api/admin/team/${encodeURIComponent(employeeId)}/deactivation-impact`,
  );
}

/**
 * Fetch all team members (ADMIN only).
 * GET /api/admin/team
 */
export async function apiGetTeam(): Promise<TeamEmployee[]> {
  return unwrapItems<TeamEmployee>(await get('/api/admin/team'));
}

/**
 * Create an employee account (ADMIN only).
 * POST /api/admin/team
 */
export async function apiCreateEmployee(payload: EmployeeCreatePayload): Promise<TeamEmployee> {
  const response = await fetch(`${BASE_URL}/api/admin/team`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Failed to create employee');
  }
  clearAnalyticsQueryCache();
  return response.json() as Promise<TeamEmployee>;
}

/**
 * Update an employee's activation state, role, or scopes (ADMIN only).
 * PATCH /api/admin/team/{employeeId}
 * Preserves the backend's RFC 7807 detail message on failure.
 */
export async function apiUpdateEmployee(employeeId: string, updates: EmployeeUpdatePayload): Promise<TeamEmployee> {
  const response = await fetch(`${BASE_URL}/api/admin/team/${employeeId}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Failed to update employee');
  }
  clearAnalyticsQueryCache();
  return response.json() as Promise<TeamEmployee>;
}

/** Organization telephony settings (ADMIN only) â€” mirrors OrgSettingsResponse. */
export interface OrgSettings {
  /** Twilio call recording is a recording-only switch; calling is unaffected. */
  call_recordings_enabled: boolean;
  /** When true, AMD-detected machines get the automatic TTS voicemail drop. */
  auto_tts_voicemail_enabled: boolean;
  /** Script the automatic voicemail drop speaks. */
  voicemail_tts_message: string;
  /**
   * Phone numbers that receive Meta/Facebook lead SMS alerts: the Instant
   * Form answers when a new lead is ingested, and the property address once
   * the seller completes the website form. Empty disables the alerts.
   */
  facebook_lead_sms_numbers: string[];
  /**
   * Phone number that receives inbound calls while no operator is online in
   * the CRM (e.g. the owner's cell). The forwarded leg shows the Twilio
   * number the caller dialed as its caller ID. Empty disables the overflow.
   */
  offline_forward_number: string;
}

/** Partial PATCH body â€” omitted fields are left unchanged server-side. */
export type OrgSettingsUpdate = Partial<OrgSettings>;

/**
 * Read organization telephony settings (ADMIN only).
 * GET /api/admin/settings
 */
export async function apiGetOrgSettings(): Promise<OrgSettings> {
  return get<OrgSettings>('/api/admin/settings');
}

/**
 * Update organization telephony settings (ADMIN only).
 * PATCH /api/admin/settings
 * Preserves the backend's RFC 7807 detail message on failure.
 */
export async function apiUpdateOrgSettings(payload: OrgSettingsUpdate): Promise<OrgSettings> {
  return patchWithProblemDetail<OrgSettings>(
    '/api/admin/settings',
    payload,
    'Failed to update organization settings',
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// API KEYS (per-operator, Settings â†’ API Keys)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * List view of an operator API key. The raw secret and its hash are never
 * returned by the API â€” only the display prefix and lifecycle timestamps.
 */
export interface ApiKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/**
 * Response of POST /api/api-keys â€” the ONLY payload that ever carries the
 * raw key. The UI must show it once and discard it.
 */
export interface ApiKeyCreateResponse extends ApiKeySummary {
  key: string;
}

/**
 * List the current operator's API keys (newest first).
 * GET /api/api-keys
 */
export async function apiListApiKeys(): Promise<ApiKeySummary[]> {
  // Bare array or {items} wrapper are both tolerated (Â§10 envelope tolerance).
  return unwrapItems<ApiKeySummary>(await get('/api/api-keys'));
}

/**
 * Create a new ingest-scoped API key. The response carries the raw key
 * exactly once â€” callers must not persist it beyond the show-once modal.
 * POST /api/api-keys
 */
export async function apiCreateApiKey(name: string): Promise<ApiKeyCreateResponse> {
  return post<ApiKeyCreateResponse>('/api/api-keys', { name });
}

/**
 * Revoke (soft-delete) one of the current operator's API keys.
 * DELETE /api/api-keys/{keyId}
 */
export async function apiRevokeApiKey(keyId: string): Promise<void> {
  return del(`/api/api-keys/${keyId}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// AGENTS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface AgentListResponse {
  items: Agent[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

/**
 * Fetch a single agent by ID.
 * Returns the Agent on success, throws on non-ok response.
 */
export async function apiGetAgent(id: string): Promise<Agent> {
  return get<Agent>(`/api/agents/${id}`);
}

/**
 * Fetch agents with optional list/market filter and pagination.
 * GET /api/agents?list_id=&market=&status=&exclude_market_lists=&page=&per_page=
 */
export async function apiGetAgents(params: {
  list_id?: string;
  status?: string;
  market?: string;
  exclude_market_lists?: boolean;
  queue_order?: boolean;
  page?: number;
  per_page?: number;
  owner?: string;
  acquisition_method?: string;
}): Promise<AgentListResponse> {
  return get<AgentListResponse>(`/api/agents${toQuery(params)}`);
}

/** One audited relationship-ownership change (agent or buyer). */
export interface OwnershipHistoryEntry {
  id: string;
  entity_type: 'agent' | 'buyer' | string;
  entity_id: string;
  previous_owner_operator_id: string | null;
  previous_owner_name: string | null;
  new_owner_operator_id: string | null;
  new_owner_name: string | null;
  changed_by_operator_id: string | null;
  changed_by_name: string | null;
  action: 'assigned' | 'reassigned' | 'removed' | 'auto_assigned' | string;
  trigger_source: string | null;
  reason?: string | null;
  operation_id?: string | null;
  created_at: string;
}

export interface BulkOwnershipUpdateResponse {
  updated: number;
  entity_ids: string[];
  operation_id?: string | null;
}

/** Assign, reassign (operator id), or remove (null) an agent's owner. */
export async function apiUpdateAgentOwner(
  agentId: string,
  ownerOperatorId: string | null,
  reason?: string | null,
): Promise<Agent> {
  return putWithProblemDetail<Agent>(
    `/api/agents/${encodeURIComponent(agentId)}/owner`,
    { owner_operator_id: ownerOperatorId, ...(reason ? { reason } : {}) },
    'Failed to update agent ownership.',
  );
}

export async function apiBulkUpdateAgentOwner(
  agentIds: string[],
  ownerOperatorId: string | null,
  reason?: string | null,
): Promise<BulkOwnershipUpdateResponse> {
  return postWithProblemDetail<BulkOwnershipUpdateResponse>(
    '/api/agents/bulk-ownership',
    {
      agent_ids: agentIds,
      owner_operator_id: ownerOperatorId,
      ...(reason ? { reason } : {}),
    },
    'Failed to update agent ownership.',
  );
}

// â”€â”€ Phase 1 relationship lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface RelationshipConfigResponse {
  relationships: {
    statuses: Array<{
      id: RelationshipStatus;
      label: string;
      definition: string;
      default_maintenance_interval_days: number | null;
      preserves_check_in_override: boolean;
    }>;
    reasons: Record<string, Array<{ id: string; label: string }>>;
    reason_required_statuses: string[];
    auto_ownership_statuses: string[];
    legacy_status_aliases: Record<string, string>;
    established_statuses: string[];
  };
  acquisition: { methods: Array<{ id: string; label: string }> };
}

export async function apiGetRelationshipConfig(): Promise<RelationshipConfigResponse> {
  return get<RelationshipConfigResponse>('/api/relationships/config');
}

export interface RelationshipHistoryEntry {
  id: string;
  entity_type: string;
  entity_id: string;
  previous_status: string | null;
  new_status: string;
  reason: string | null;
  notes: string | null;
  changed_by_operator_id: string | null;
  changed_by_name: string | null;
  trigger_source: string | null;
  previous_next_check_in_at: string | null;
  metadata?: unknown;
  created_at: string;
}

export interface RelationshipUpdatePayload {
  status: string;
  reason?: string | null;
  notes?: string | null;
  next_check_in_at?: string | null;
}

export async function apiUpdateAgentRelationship(
  agentId: string,
  payload: RelationshipUpdatePayload,
): Promise<Agent> {
  return patchWithProblemDetail<Agent>(
    `/api/agents/${encodeURIComponent(agentId)}/relationship`,
    payload,
    'Failed to update relationship status.',
  );
}

export async function apiUpdateBuyerRelationship(
  buyerId: string,
  payload: RelationshipUpdatePayload,
): Promise<Buyer> {
  return patchWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}/relationship`,
    payload,
    'Failed to update relationship status.',
  );
}

export async function apiRecordAgentMeaningfulInteraction(
  agentId: string,
  body: { notes?: string | null; call_sid?: string | null },
): Promise<Agent> {
  return postWithProblemDetail<Agent>(
    `/api/agents/${encodeURIComponent(agentId)}/meaningful-interaction`,
    body,
    'Failed to log conversation.',
  );
}

export async function apiRecordBuyerMeaningfulInteraction(
  buyerId: string,
  body: { notes?: string | null; call_sid?: string | null },
): Promise<Buyer> {
  return postWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}/meaningful-interaction`,
    body,
    'Failed to log conversation.',
  );
}

// â”€â”€ Phase 1 durable campaign memberships â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function apiGetDurableCampaigns(
  entityType: 'agent' | 'buyer' | 'lead',
): Promise<CampaignList[]> {
  return get<CampaignList[]>(`/api/lists/durable-campaigns?entity_type=${entityType}`);
}

export async function apiGetCampaignMemberships(
  entityType: 'agent' | 'buyer' | 'lead',
  entityId: string,
): Promise<CampaignMembership[]> {
  return get<CampaignMembership[]>(
    `/api/campaign-memberships/${entityType}/${encodeURIComponent(entityId)}`,
  );
}

export async function apiAddCampaignMembership(
  entityType: 'agent' | 'buyer' | 'lead',
  entityId: string,
  campaignListId: string,
): Promise<{ id: string }> {
  return postWithProblemDetail<{ id: string }>(
    '/api/campaign-memberships',
    { entity_type: entityType, entity_id: entityId, campaign_list_id: campaignListId },
    'Failed to add campaign membership.',
  );
}

export async function apiRemoveCampaignMembership(
  entityType: 'agent' | 'buyer' | 'lead',
  entityId: string,
  campaignListId: string,
): Promise<{ removed: boolean }> {
  return deleteWithProblemDetail<{ removed: boolean }>(
    `/api/campaign-memberships/${entityType}/${encodeURIComponent(entityId)}/${encodeURIComponent(campaignListId)}`,
    'Failed to remove campaign membership.',
  );
}

// â”€â”€ Phase 1 seller-prospect assignment â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function apiUpdateLeadAssignment(
  leadId: string,
  ownerOperatorId: string | null,
  reason?: string | null,
): Promise<Lead> {
  return putWithProblemDetail<Lead>(
    `/api/leads/${encodeURIComponent(leadId)}/assigned-representative`,
    { owner_operator_id: ownerOperatorId, ...(reason ? { reason } : {}) },
    'Failed to update assigned representative.',
  );
}

export async function apiBulkUpdateLeadAssignment(
  leadIds: string[],
  ownerOperatorId: string | null,
  reason?: string | null,
): Promise<BulkOwnershipUpdateResponse> {
  return postWithProblemDetail<BulkOwnershipUpdateResponse>(
    '/api/leads/bulk-assignment',
    {
      agent_ids: leadIds,
      owner_operator_id: ownerOperatorId,
      ...(reason ? { reason } : {}),
    },
    'Failed to update assigned representatives.',
  );
}

export async function apiGetLeadAssignmentHistory(
  leadId: string,
): Promise<OwnershipHistoryEntry[]> {
  return get<OwnershipHistoryEntry[]>(
    `/api/leads/${encodeURIComponent(leadId)}/assignment-history`,
  );
}

export async function apiGetAgentOwnershipHistory(
  agentId: string,
): Promise<OwnershipHistoryEntry[]> {
  return get<OwnershipHistoryEntry[]>(
    `/api/agents/${encodeURIComponent(agentId)}/ownership-history`,
  );
}

/** Assign, reassign (operator id), or remove (null) a buyer's owner. */
export async function apiUpdateBuyerOwner(
  buyerId: string,
  ownerOperatorId: string | null,
  reason?: string | null,
): Promise<Buyer> {
  return putWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}/owner`,
    { owner_operator_id: ownerOperatorId, ...(reason ? { reason } : {}) },
    'Failed to update buyer ownership.',
  );
}

export async function apiBulkUpdateBuyerOwner(
  buyerIds: string[],
  ownerOperatorId: string | null,
  reason?: string | null,
): Promise<BulkOwnershipUpdateResponse> {
  return postWithProblemDetail<BulkOwnershipUpdateResponse>(
    '/api/buyers/bulk-ownership',
    {
      buyer_ids: buyerIds,
      owner_operator_id: ownerOperatorId,
      ...(reason ? { reason } : {}),
    },
    'Failed to update buyer ownership.',
  );
}

export async function apiGetBuyerOwnershipHistory(
  buyerId: string,
): Promise<OwnershipHistoryEntry[]> {
  return get<OwnershipHistoryEntry[]>(
    `/api/buyers/${encodeURIComponent(buyerId)}/ownership-history`,
  );
}

/**
 * Search agents by name.
 * GET /api/agents?search=...&per_page=10
 */
export async function apiSearchAgents(search: string): Promise<Agent[]> {
  const data = await get<{ items: Agent[] }>(`/api/agents?search=${encodeURIComponent(search)}&per_page=10`);
  return data.items;
}

/**
 * Search leads by address/owner identity fields.
 * GET /api/leads?search=...&per_page=10
 */
export async function apiSearchLeads(search: string): Promise<Lead[]> {
  const data = await get<{ items: Lead[] }>(`/api/leads?search=${encodeURIComponent(search)}&per_page=10`);
  return data.items;
}

/**
 * Create a new agent.
 * POST /api/agents with { full_name, phone, email, source?, ... }
 * Throws APIError with the server's detail message on 409 duplicate email.
 */
export async function apiCreateAgent(data: {
  full_name: string;
  phone: string;
  email?: string | null;
  source?: string | null;
  state_licensed?: boolean;
  license_number?: string | null;
  list_id?: string | null;
}): Promise<Agent> {
  const response = await fetch(`${BASE_URL}/api/agents`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Failed to create agent');
  }
  return response.json() as Promise<Agent>;
}

/**
 * Update an agent (e.g., saving notes/descriptions in the modal)
 */
export async function apiUpdateAgent(agentId: string, updates: Record<string, unknown>): Promise<Agent> {
  return patch<Agent>(`/api/agents/${agentId}`, updates);
}

/**
 * Record a directory agent's personal phone number from the agent power
 * dialer. Promotes the personal number to the dialed primary (phone_type
 * 'direct') and preserves the old directory number as phone_secondary.
 * POST /api/agents/{id}/personal-phone
 */
export async function apiSetAgentPersonalPhone(agentId: string, phone: string): Promise<Agent> {
  return post<Agent>(`/api/agents/${agentId}/personal-phone`, { phone });
}

/**
 * Record a power-dialer No Answer disposition for an agent: increments
 * no_answer_count, reassigns to the No-Answer redial list, and stamps
 * last_contacted_at. This is the ONLY surface that may increment the counter
 * (the details-modal status change no longer offers No Answer), so the redial
 * queue is guaranteed to terminate.
 */
export async function apiRecordAgentNoAnswer(
  agentId: string,
  payload: { description?: string | null } = {},
): Promise<Agent> {
  return post<Agent>(`/api/agents/${agentId}/no-answer`, payload);
}

/**
 * Soft-delete an agent.
 */
export async function apiDeleteAgent(agentId: string): Promise<void> {
  return del(`/api/agents/${agentId}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// EVENTS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface EventRecord {
  id: string;
  lead_id: string | null;
  agent_id: string | null;
  // Buyer follow-ups (Task 0.6): set on buyer-owned events.
  buyer_id?: string | null;
  event_time: string;
  notes: string;
  // Optional at the boundary: older payloads may omit it â€” treat missing as 'Pending'.
  status?: EventStatus;
  created_at?: string;
  // Attribution + assignee (migration 086). `operator_id` is the creator's
  // username; assignee fields are absent on legacy unassigned rows.
  operator_id?: string | null;
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  // Follow-up attribution (migration 089).
  assigned_by_operator_id?: string | null;
  assigned_by_operator_name?: string | null;
  booked_by_operator_id?: string | null;
  booked_by_operator_name?: string | null;
  conducted_by_operator_id?: string | null;
  no_show_by_operator_id?: string | null;
  completion_evidence_type?: string | null;
  completion_evidence_id?: string | null;
  event_purpose?: 'follow_up' | 'appointment' | 'callback' | string;
  assigned_at?: string | null;
  completed_by_operator_id?: string | null;
  completed_by_operator_name?: string | null;
  completed_at?: string | null;
  created_by_operator_name?: string | null;
  // Recurring-series fields (migration 025): set on every instance of a
  // weekly recurring follow-up, null/absent on plain one-off events.
  recurrence_id?: string | null;
  recurrence_start?: string | null;
  recurrence_weekdays?: number[] | null;
  recurrence_times?: Record<string, string> | null;
  recurrence_until?: string | null;
  recurrence_canceled_at?: string | null;
}

/**
 * Response shape when POST /api/events creates a recurring series: the
 * backend materializes every instance up front and hands back the series
 * handle (recurrence_id cancels the whole series later, next_occurrence
 * drives lead-level next_follow_up_at).
 */
export interface RecurringEventCreateResponse {
  recurrence_id: string;
  event_count: number;
  next_occurrence: string;
}

/**
 * Create a polymorphic event (lead follow-up or agent meeting).
 * POST /api/events with { lead_id?, agent_id?, event_time, notes }
 * Polymorphic constraint: exactly one of lead_id or agent_id must be provided.
 * With recurrence_weekdays + recurrence_times the request creates a weekly
 * recurring follow-up series and resolves to RecurringEventCreateResponse.
 */
export async function apiCreateEvent(params: {
  lead_id?: string | null;
  agent_id?: string | null;
  buyer_id?: string | null;
  event_time: string;
  notes: string;
  /** Operator the appointment is for (operators.id). Omitted = caller. */
  assigned_operator_id?: string | null;
  recurrence_weekdays?: number[];
  recurrence_times?: Record<string, string>;
  recurrence_until?: string | null;
  /** Phase 4C: explicit calendar taxonomy (appointment/follow_up/callback). */
  event_purpose?: 'follow_up' | 'appointment' | 'callback';
}): Promise<EventRecord | RecurringEventCreateResponse> {
  return post('/api/events', params);
}

/**
 * Stop a whole recurring follow-up series and remove it from the calendar:
 * every remaining instance is soft-deleted (moved to trash) so no occurrence
 * shows on any day and no new instances are generated.
 * POST /api/events/recurrence/{recurrence_id}/stop
 */
export async function apiStopRecurringEvents(
  recurrenceId: string,
): Promise<{ recurrence_id: string; removed_count: number }> {
  return post(`/api/events/recurrence/${encodeURIComponent(recurrenceId)}/stop`);
}

/**
 * Fetch events for a single day (agenda sidebar / conflict detection).
 * GET /api/events?date=YYYY-MM-DD
 */
export async function apiGetEventsByDate(date: string): Promise<{ items: EventRecord[] }> {
  return { items: unwrapItems<EventRecord>(await get(`/api/events?date=${encodeURIComponent(date)}`)) };
}

/**
 * Fetch events for an agent. The backend may return a bare array or an
 * { items } wrapper; both shapes are normalized to an array here (Â§10).
 * GET /api/events?agent_id=...
 */
export async function apiGetAgentEvents(agentId: string): Promise<{ items?: EventRecord[] } | EventRecord[]> {
  return unwrapItems<EventRecord>(await get(`/api/events?agent_id=${encodeURIComponent(agentId)}`));
}

/**
 * Fetch buyer follow-up events (buyer profile section / dialer refresh).
 * GET /api/events?buyer_id=...
 */
export async function apiGetBuyerEvents(buyerId: string): Promise<EventRecord[]> {
  return unwrapItems<EventRecord>(await get(`/api/events?buyer_id=${encodeURIComponent(buyerId)}`));
}

/** Fetch follow-up events for a seller lead (callback schedule reuse picker). */
export async function apiGetLeadEvents(leadId: string): Promise<EventRecord[]> {
  return unwrapItems<EventRecord>(await get(`/api/events?lead_id=${encodeURIComponent(leadId)}`));
}

/** Fetch pending non-recurring follow-up events compatible with a callback. */
export async function apiGetContactPendingEvents(
  contactType: 'agent' | 'buyer' | 'lead' | null | undefined,
  contactId: string | null | undefined,
): Promise<EventRecord[]> {
  if (!contactType || !contactId) return [];
  let events: EventRecord[] = [];
  if (contactType === 'agent') {
    events = unwrapItems<EventRecord>(await apiGetAgentEvents(contactId));
  } else if (contactType === 'buyer') {
    events = await apiGetBuyerEvents(contactId);
  } else {
    events = await apiGetLeadEvents(contactId);
  }
  return events.filter(
    (ev) =>
      ev.status === 'Pending' &&
      !(ev as any).deleted_at &&
      !(ev as any).recurrence_id,
  );
}

/**
 * Search buyers for the calendar Add Event modal (prospect scoped).
 * GET /api/buyers?search=...&per_page=10
 */
export async function apiSearchBuyers(search: string): Promise<Buyer[]> {
  const data = await get<BuyerListResponse>(`/api/buyers${toQuery({ search, per_page: 10 })}`);
  return data.items;
}

/**
 * Update an existing event: notes, event_time (reschedule), or an explicit
 * lifecycle status ('Completed' for finished meetings/calls, 'Canceled' for
 * called-off ones, 'No Show' for missed appointments, 'Pending' to reopen).
 * Status changes never trash the event.
 */
export async function apiUpdateEvent(eventId: string, updates: {
  notes?: string;
  event_time?: string;
  status?: EventStatus;
  assigned_operator_id?: string | null;
  /** Phase 4C appointment integrity fields. */
  conducted_by_operator_id?: string | null;
  completion_evidence_type?: string | null;
  completion_evidence_id?: string | null;
  reschedule_reason?: string | null;
}): Promise<EventRecord> {
  // Calendar/contact follow-up forms work in local wall-clock time. For
  // callback-linked events the backend requires an explicit timezone to derive
  // the authoritative UTC deadline/scheduled_for from event_time.
  const timezone = updates.event_time
    ? Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
    : undefined;
  return patch<EventRecord>(`/api/events/${eventId}`, {
    ...updates,
    ...(timezone ? { timezone } : {}),
  });
}

/**
 * Soft-delete an event.
 */
export async function apiDeleteEvent(eventId: string): Promise<void> {
  return del(`/api/events/${eventId}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// MARKETS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Fetch all markets for the Market Search Engine.
 * GET /api/markets
 */
export async function apiGetMarkets(): Promise<Market[]> {
  // Extract the 'items' array from the backend response wrapper
  const data = await get<{ items: Market[] }>('/api/markets');
  return data.items;
}

/**
 * Create a tracked market (admin).
 * POST /api/markets
 */
export async function apiCreateMarket(data: MarketPayload): Promise<Market> {
  return post<Market>('/api/markets', data);
}

/**
 * Update a tracked market (admin).
 * PATCH /api/markets/{marketId}
 */
export async function apiUpdateMarket(
  marketId: string,
  updates: Partial<MarketPayload>,
): Promise<Market> {
  return patchWithProblemDetail<Market>(
    `/api/markets/${marketId}`,
    updates,
    'Failed to update market',
  );
}

/**
 * Soft-delete a tracked market (admin).
 * DELETE /api/markets/{marketId}
 */
export async function apiDeleteMarket(marketId: string): Promise<void> {
  return del(`/api/markets/${marketId}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// COMMUNICATIONS / DRIP / LOI
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface EmailLink {
  template_key: string;
  label: string;
  href: string;
}

export interface SmsLink {
  template_key: string;
  label: string;
  href: string;
}

export interface CommunicationsResponse {
  lead_id: string;
  email_links: EmailLink[];
  sms_links: SmsLink[];
}

/**
 * Fetch direct-contact links (email/sms templates) for a lead.
 * GET /api/leads/{leadId}/communications
 */
export async function apiGetCommunications(leadId: string): Promise<CommunicationsResponse> {
  return get<CommunicationsResponse>(`/api/leads/${leadId}/communications`);
}

/**
 * Generate a Letter of Intent PDF.
 * POST /api/loi/generate
 */
export async function apiGenerateLoi(body: Record<string, unknown>): Promise<{ pdf_url: string }> {
  return post<{ pdf_url: string }>('/api/loi/generate', body);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DASHBOARD
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface TimeBucket {
  count: number;
  target: number;
  progress_percent: number;
}

export interface MetricsResponse {
  offers: {
    daily: TimeBucket;
    monthly: TimeBucket;
    yearly: TimeBucket;
  };
  contracts: {
    daily: TimeBucket;
    monthly: TimeBucket;
    yearly: TimeBucket;
  };
  reset_at: string;
}

/**
 * Fetch dashboard KPI metrics.
 * GET /api/dashboard/metrics
 */
export async function apiGetDashboardMetrics(): Promise<MetricsResponse> {
  return get<MetricsResponse>('/api/dashboard/metrics');
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TWILIO VOICE
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface CallLog {
  id: string;
  recording_sid: string | null;
  direction: string;
  duration: number;
  recording_url: string | null;
  disposition: string | null;
  created_at: string;
  // Stable operator identifier (username/JWT sub per existing call_logs
  // convention) plus hydrated display name; inbound calls answered by an
  // operator carry their attribution, unattributed/legacy rows stay null.
  operator_id?: string | null;
  operator_name?: string | null;
}

export interface CallerDetails {
  type: 'agent' | 'prospect' | 'unknown';
  name: string;
  detail: string;
  id: string | null;
}

/**
 * Fetch a Twilio Voice access token for the WebRTC Device.
 * `expires_in` (seconds) mirrors the token's TTL so the device owner can
 * schedule the SDK refresh window without decoding the JWT.
 * Uses no-store so a browser cache can never hand back an already-expired
 * token to the auto-refresh loop (a stale token would reproduce 20104
 * forever).
 * GET /api/twilio/token
 */
export async function apiGetTwilioToken(): Promise<{ token: string; expires_in?: number; mock?: boolean }> {
  return getNoStore<{ token: string; expires_in?: number; mock?: boolean }>('/api/twilio/token');
}


/** POST /api/twilio/mock-call â€” simulated call bootstrap for dev */
export async function apiPostMockCall(
  leadId: string | null,
  agentId: string | null,
  buyerId: string | null = null,
  callbackObligationId: string | null = null,
  toNumber: string | null = null,
  dialMode: 'queue' | 'adhoc' | 'direct' = 'queue',
  queueContext?: DialerQueueContext,
): Promise<{
  call_sid: string;
  id: string;
  callback_obligation_id?: string | null;
  reservation_id?: string | null;
}> {
  return post<{
    call_sid: string;
    id: string;
    callback_obligation_id?: string | null;
    reservation_id?: string | null;
  }>('/api/twilio/mock-call', {
    lead_id: leadId,
    agent_id: agentId,
    buyer_id: buyerId,
    callback_obligation_id: callbackObligationId,
    to_number: toNumber,
    dial_mode: dialMode,
    ...(queueContext?.queue_mode ? { queue_mode: queueContext.queue_mode } : {}),
    ...(queueContext?.queue_owner_operator_id ? { queue_owner_operator_id: queueContext.queue_owner_operator_id } : {}),
    ...(queueContext?.queue_list_id ? { queue_list_id: queueContext.queue_list_id } : {}),
  });
}

/** Simulated provider call-end for dev mock calls (releases confirmed reservation). */
export async function apiEndMockCall(
  callSid: string,
  simulatedResult?: 'no_answer' | 'voicemail' | 'busy' | 'failed' | null,
): Promise<{ status: string; call_sid: string; call_id?: string; outcome?: any }> {
  const query = simulatedResult
    ? `?simulated_result=${encodeURIComponent(simulatedResult)}`
    : '';
  return post<{ status: string; call_sid: string; call_id?: string; outcome?: any }>(
    `/api/twilio/mock-call/${encodeURIComponent(callSid)}/end${query}`,
  );
}

/** Effective callback workflow activation/config contract. */
export async function apiGetCallbackWorkflowConfig(): Promise<{
  enabled: boolean;
  priority_ring_seconds: number;
  pool_ring_seconds: number;
  overdue_grace_minutes: number;
  overdue_worker_enabled: boolean;
}> {
  return getNoStore('/api/callbacks/config');
}

/**
 * POST /api/twilio/calls/attribute â€” attribute an answered inbound call to
 * the operator who accepted it. Inbound call_logs rows are created without
 * an operator (the webhook cannot know who will answer), so the accepting
 * operator's browser tags the call right after accept. Idempotent: the first
 * acceptor wins.
 */
export async function apiAttachInboundCallOperator(callSid: string): Promise<{
  status: string;
  operator_id: string | null;
  callback_obligation?: {
    obligation_id: string;
    state: string;
    context_key: string;
    assigned_operator_id: string | null;
    call_log_id: string;
    call_sid: string;
    source_role: string;
  } | null;
}> {
  return post<{
    status: string;
    operator_id: string | null;
    callback_obligation?: {
      obligation_id: string;
      state: string;
      context_key: string;
      assigned_operator_id: string | null;
      call_log_id: string;
      call_sid: string;
      source_role: string;
    } | null;
  }>('/api/twilio/calls/attribute', {
    call_sid: callSid,
  });
}

/**
 * Fetch call history logs for a lead or agent.
 * GET /api/twilio/call-logs?lead_id=|agent_id=
 */
export async function apiGetCallLogs(params: {
  leadId?: string | null;
  agentId?: string | null;
  buyerId?: string | null;
  operatorId?: string | null;
}): Promise<CallLog[]> {
  const query = params.leadId
    ? `lead_id=${encodeURIComponent(params.leadId)}`
    : params.buyerId
      ? `buyer_id=${encodeURIComponent(params.buyerId)}`
      : `agent_id=${encodeURIComponent(params.agentId ?? '')}`;
  const operatorQuery = params.operatorId
    ? `&operator_id=${encodeURIComponent(params.operatorId)}`
    : '';
  return get<CallLog[]>(`/api/twilio/call-logs?${query}${operatorQuery}`);
}

/**
 * Phase 2B centralized Calls workspace.
 * GET /api/calls â€” server-side paginated organization-scoped call history.
 */
export async function apiListCalls(params: CallsQuery = {}): Promise<CallListResponse> {
  return get<CallListResponse>(`/api/calls${toQuery(params as Record<string, any>)}`);
}

/** GET /api/calls/needs-callback â€” grouped outstanding callback obligations. */
export async function apiListNeedsCallback(
  params: NeedsCallbackQuery = {},
): Promise<NeedsCallbackResponse> {
  return get<NeedsCallbackResponse>(
    `/api/calls/needs-callback${toQuery(params as Record<string, any>)}`,
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// POST-CALL OUTCOMES (Phase 2D)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

/** GET /api/post-call/context â€” contact, relationship, callback, outcome permissions. */
export async function apiGetPostCallContext(params: {
  callId?: string | null;
  callSid?: string | null;
}): Promise<PostCallContext> {
  return get<PostCallContext>(
    `/api/post-call/context${toQuery({ call_id: params.callId, call_sid: params.callSid })}`,
  );
}

/** GET /api/post-call/outstanding â€” required outcomes still awaiting classification. */
export async function apiGetOutstandingOutcomes(limit = 25): Promise<OutstandingOutcomesResponse> {
  return get<OutstandingOutcomesResponse>(
    `/api/post-call/outstanding${toQuery({ limit })}`,
  );
}

/** POST /api/post-call/outcomes â€” coordinated transactional post-call submission. */
export async function apiSubmitPostCallOutcome(
  payload: PostCallOutcomeSubmitPayload,
  submissionId: string,
): Promise<PostCallOutcomeResponse> {
  return post<PostCallOutcomeResponse>(
    '/api/post-call/outcomes',
    payload,
    { 'Idempotency-Key': submissionId },
  );
}

/** POST /api/post-call/calls/{call_id}/correction â€” audited outcome correction. */
export async function apiCorrectPostCallOutcome(
  callId: string,
  payload: {
    business_outcome: string;
    reason: string;
    meaningful_confirmed?: boolean;
    actions?: PostCallActionPayload[];
    requested_callback_scheduled_for?: string | null;
    requested_callback_timezone?: string | null;
    requested_callback_assignee_id?: string | null;
    note?: string | null;
  },
  submissionId: string,
): Promise<PostCallOutcomeResponse> {
  return post<PostCallOutcomeResponse>(
    `/api/post-call/calls/${encodeURIComponent(callId)}/correction`,
    payload,
    { 'Idempotency-Key': submissionId },
  );
}

/** GET /api/calls/{call_id} â€” call details, contact context, notes, history. */
export async function apiGetCallDetail(callId: string): Promise<CallDetail> {
  return get<CallDetail>(`/api/calls/${encodeURIComponent(callId)}`);
}

/** GET /api/calls/obligations/{id} â€” grouped callback details (read-only). */
export async function apiGetCallObligation(obligationId: string): Promise<ObligationDetail> {
  return get<ObligationDetail>(
    `/api/calls/obligations/${encodeURIComponent(obligationId)}`,
  );
}

/** GET /api/callbacks â€” Phase 2C actionable callback workspace list. */
export async function apiListCallbacks(params: CallbackQuery = {}): Promise<CallbackListResponse> {
  return getNoStore<CallbackListResponse>(`/api/callbacks${toQuery(params as Record<string, any>)}`);
}

/** GET /api/callbacks/summary â€” Calls navigation badge and work-pipeline counts. */
export async function apiGetCallbackSummary(): Promise<CallbackSummary> {
  return getNoStore<CallbackSummary>('/api/callbacks/summary');
}

/** GET /api/callbacks/{id} â€” actionable callback detail incl. timeline candidates. */
export async function apiGetCallbackDetail(obligationId: string): Promise<CallbackDetailResponse> {
  return getNoStore<CallbackDetailResponse>(`/api/callbacks/${encodeURIComponent(obligationId)}`);
}

/** GET /api/callbacks/{id}/timeline â€” sources, audit events, notes, merges. */
export async function apiGetCallbackTimeline(obligationId: string): Promise<CallbackTimelineResponse> {
  return getNoStore<CallbackTimelineResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/timeline`,
  );
}

export async function apiClaimCallback(obligationId: string): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(`/api/callbacks/${encodeURIComponent(obligationId)}/claim`);
}

export async function apiAssignCallback(
  obligationId: string,
  assignedOperatorId: string,
  note?: string,
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/assign`,
    { assigned_operator_id: assignedOperatorId, note },
  );
}

export async function apiReleaseCallback(
  obligationId: string,
  note?: string,
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/release`,
    { note },
  );
}

export async function apiScheduleCallback(
  obligationId: string,
  body: {
    scheduled_for: string;
    timezone: string;
    event_id?: string | null;
    notes?: string | null;
    assigned_operator_id?: string | null;
    successful_contact?: boolean;
    successful_contact_call_sid?: string | null;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/schedule`,
    body,
  );
}

export async function apiRescheduleCallback(
  obligationId: string,
  body: {
    scheduled_for: string;
    timezone: string;
    notes?: string | null;
    assigned_operator_id?: string | null;
    successful_contact?: boolean;
    successful_contact_call_sid?: string | null;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/reschedule`,
    body,
  );
}

export async function apiCancelCallbackSchedule(obligationId: string): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/cancel-schedule`,
  );
}

export async function apiAddCallbackNote(obligationId: string, body: string): Promise<{ note: any }> {
  return post<{ note: any }>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/note`,
    { body },
  );
}

export async function apiResolveCallback(
  obligationId: string,
  body: {
    reason?: string | null;
    note?: string | null;
    channel?: 'call' | 'sms' | 'email' | 'internal' | 'in_person' | 'other' | 'manual';
    source_type?: 'call_log' | 'sms_message' | null;
    source_id?: string | null;
    successful_contact?: boolean;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/resolve`,
    body,
  );
}

export async function apiDismissCallback(
  obligationId: string,
  body: { reason: string; notes?: string | null },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/dismiss`,
    body,
  );
}

export async function apiReopenCallback(
  obligationId: string,
  body: { reason?: string | null; note?: string | null } = {},
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/reopen`,
    body,
  );
}

export async function apiAssociateCallbackContact(
  obligationId: string,
  body: {
    contact_type: 'agent' | 'buyer' | 'lead';
    contact_id: string;
    persist_phone_association?: boolean;
    label?: string | null;
    confirm_correction?: boolean;
    remove_previous_phone_association?: boolean;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/associate`,
    body,
  );
}

export async function apiCreateCallbackContact(
  obligationId: string,
  body: {
    contact_type: 'agent' | 'buyer' | 'lead';
    full_name?: string | null;
    email?: string | null;
    address?: string | null;
    lead_source?: string | null;
    brokerage?: string | null;
    is_nationwide?: boolean;
    markets?: Array<Record<string, unknown>>;
    confirm_duplicate?: boolean;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/create-contact`,
    body,
  );
}

export async function apiClassifyCallbackPhone(
  obligationId: string,
  body: {
    classification: 'spam' | 'vendor' | 'wrong_number' | 'unrelated';
    notes?: string | null;
    confirm: boolean;
    persist?: boolean;
    dismiss_current?: boolean;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/classify`,
    body,
  );
}

export async function apiClearCallbackClassification(
  obligationId: string,
  body: {
    classification: 'spam' | 'vendor' | 'wrong_number' | 'unrelated';
    notes?: string | null;
    contact_type?: 'agent' | 'buyer' | 'lead' | null;
    contact_id?: string | null;
  },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/clear-classification`,
    body,
  );
}

export interface PrepareCallbackCallResponse {
  obligation: CallbackDetailResponse['obligation'];
  phone: string;
  reservation_id: string;
  reservation_expires_at: string;
  assigned_operator_id: string;
  callback_obligation_id: string;
}

export async function apiPrepareCallbackCall(
  obligationId: string,
): Promise<PrepareCallbackCallResponse> {
  return post<PrepareCallbackCallResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/prepare-call`,
  );
}

export async function apiReleaseCallbackReservation(obligationId: string): Promise<{ released: boolean }> {
  return post<{ released: boolean }>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/release-reservation`,
  );
}

export async function apiKeepCallbackOutstanding(
  obligationId: string,
  body: { call_sid?: string | null; successful_contact?: boolean; note?: string | null },
): Promise<CallbackDetailResponse> {
  return post<CallbackDetailResponse>(
    `/api/callbacks/${encodeURIComponent(obligationId)}/keep-outstanding`,
    body,
  );
}

export async function apiReviewForwardedCall(
  callId: string,
  body: { action: 'confirm_handling' | 'create_callback'; notes?: string | null },
): Promise<any> {
  return post<any>(`/api/callbacks/forwarded/${encodeURIComponent(callId)}/review`, body);
}

export async function apiListLegacyReview(params: {
  status?: string;
  page?: number;
  per_page?: number;
} = {}): Promise<{ items: LegacyReviewItem[]; total: number; page: number; per_page: number; pages: number }> {
  return getNoStore(`/api/callbacks/legacy-review${toQuery(params)}`);
}

export async function apiResolveLegacyReview(
  reviewId: string,
  body: {
    action: 'convert' | 'dismiss';
    contact_type?: 'agent' | 'buyer' | 'lead' | null;
    contact_id?: string | null;
    notes?: string | null;
  },
): Promise<any> {
  return post<any>(
    `/api/callbacks/legacy-review/${encodeURIComponent(reviewId)}/resolve`,
    body,
  );
}

export async function apiFindOpenCallbackMatch(params: {
  phone: string;
  contact_type?: string | null;
  contact_id?: string | null;
}): Promise<{ match: any | null }> {
  return getNoStore(`/api/callbacks/open-match${toQuery(params as Record<string, any>)}`);
}

/** GET /api/calls/filter-options â€” authorized controls for the Calls page. */
export async function apiGetCallFilterOptions(): Promise<CallFilterOptions> {
  return get<CallFilterOptions>('/api/calls/filter-options');
}

/**
 * Look up CRM identity for an inbound caller's phone number.
 * GET /api/twilio/caller-lookup?phone=
 */
export async function apiLookupCaller(phone: string): Promise<CallerDetails> {
  return get<CallerDetails>(`/api/twilio/caller-lookup?phone=${encodeURIComponent(phone)}`);
}

/**
 * Fetch a call recording's audio as an object URL for <audio> playback.
 * GET /api/twilio/recordings/{recordingSid}/audio with the Bearer token in the
 * Authorization header â€” never in the URL query string (P1-6: query-string
 * tokens leak into proxy/server access logs and browser history).
 *
 * Returns a blob: object URL. The caller MUST revoke it with
 * URL.revokeObjectURL() when the player unmounts.
 */
export async function apiCreateRecordingAudioUrl(recordingSid: string): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/twilio/recordings/${encodeURIComponent(recordingSid)}/audio`, {
    headers: authHeaders(),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    throw new APIError(`Failed to load recording: ${response.status}`, response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/**
 * Tag a call with a canonical disposition for analytics.
 * POST /api/twilio/disposition-cleanup
 */
export async function apiTagDisposition(callSid: string, disposition: string): Promise<void> {
  return postVoid('/api/twilio/disposition-cleanup', { call_sid: callSid, disposition });
}

/**
 * Report this operator's WebRTC device presence (POST /api/twilio/presence).
 *
 * Presence drives offline call forwarding: while NO operator in the
 * organization is online, inbound calls are forwarded to the org's
 * offline-forward number instead of ringing browser clients that will never
 * answer. The heartbeat is sent while the SDK device is registered and cleared
 * on unregister/unload.
 */
export async function apiSetPresence(online: boolean): Promise<void> {
  return postVoid('/api/twilio/presence', { online });
}

/**
 * Best-effort presence=offline beacon for pagehide/beforeunload.
 *
 * A normal fetch is cancelled when the tab closes, so this uses
 * `keepalive: true`. It intentionally bypasses handleVoidResponse (there is no
 * time to react to a 401 during unload); the server-side presence TTL is the
 * backstop if the beacon never lands.
 */
export function apiSetPresenceOnUnload(online: boolean): void {
  try {
    void fetch(`${BASE_URL}/api/twilio/presence`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ online }),
      keepalive: true,
    });
  } catch {
    /* best-effort during unload */
  }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DIALER â€” LIVE COACHING (manager/admin)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// â”€â”€ Shared power dialer queue (migration 089) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type DialerQueueEntityType = 'lead' | 'agent' | 'buyer';
export type DialerQueueMode = 'shared' | 'mine' | 'owner';

export interface DialerQueueNextParams {
  entity_type: DialerQueueEntityType;
  list_id?: string | null;
  market?: string | null;
  mode?: DialerQueueMode;
  owner_operator_id?: string | null;
  exclude_ids?: string[];
  ad_hoc?: boolean;
  filters?: Record<string, unknown> | null;
  ttl_seconds?: number | null;
}

export interface DialerQueueReservation {
  id: string;
  entity_type: DialerQueueEntityType;
  entity_id: string;
  operator_id: string;
  list_id: string | null;
  acquired_at: string;
  expires_at: string;
}

export interface DialerQueueNextResponse {
  entity_type: DialerQueueEntityType;
  contact: Record<string, unknown> | null;
  reservation: DialerQueueReservation | null;
}

/**
 * Atomically allocate and reserve the next eligible contact from the backend
 * shared queue. POST /api/dialer/queue/next
 */
export async function apiAcquireNextDialerContact(
  params: DialerQueueNextParams,
): Promise<DialerQueueNextResponse> {
  return postWithProblemDetail<DialerQueueNextResponse>(
    '/api/dialer/queue/next',
    params,
    'Failed to load the next contact.',
  );
}

export interface DialerQueueEligibilityResponse {
  entity_type: DialerQueueEntityType;
  mode: DialerQueueMode;
  list_id: string | null;
  ad_hoc: boolean;
  scope_total: number;
  eligible_count: number;
  eligible_available_count: number;
  excluded: Record<string, number>;
  dominant_reason: string | null;
  dominant_reason_label: string | null;
  reason_labels: Record<string, string>;
}

export interface DialerQueueContext {
  queue_mode?: DialerQueueMode | null;
  queue_owner_operator_id?: string | null;
  queue_list_id?: string | null;
}

export interface CampaignDispatchCheckResponse {
  allowed: boolean;
  reason: string | null;
  detail: string | null;
}

export async function apiGetDialerQueueEligibility(
  params: DialerQueueNextParams,
): Promise<DialerQueueEligibilityResponse> {
  return postWithProblemDetail<DialerQueueEligibilityResponse>(
    '/api/dialer/queue/eligibility',
    params,
    'Failed to load queue eligibility.',
  );
}

export async function apiCheckCampaignDispatch(body: {
  entity_type: DialerQueueEntityType;
  entity_id: string;
  dial_mode: 'queue' | 'adhoc' | 'direct';
  queue_mode?: DialerQueueMode | null;
  queue_owner_operator_id?: string | null;
  queue_list_id?: string | null;
  to_number?: string | null;
}): Promise<CampaignDispatchCheckResponse> {
  return postWithProblemDetail<CampaignDispatchCheckResponse>(
    '/api/dialer/dispatch-check',
    body,
    'Failed to validate contact eligibility.',
  );
}

export async function apiReleaseDialerReservation(
  reservationId: string,
): Promise<{ released: boolean }> {
  return post<{ released: boolean }>(
    `/api/dialer/reservations/${encodeURIComponent(reservationId)}/release`,
  );
}

export async function apiRenewDialerReservation(
  reservationId: string,
): Promise<{ renewed: boolean; expires_at: string | null }> {
  return post<{ renewed: boolean; expires_at: string | null }>(
    `/api/dialer/reservations/${encodeURIComponent(reservationId)}/renew`,
  );
}

export async function apiReleaseDialerEntityReservation(
  entityType: DialerQueueEntityType,
  entityId: string,
): Promise<{ released: boolean }> {
  return post<{ released: boolean }>('/api/dialer/reservations/release', {
    entity_type: entityType,
    entity_id: entityId,
    reason: 'skip',
  });
}

/** Mirrors the VALID_COACHING_MODES constant in backend dialer/schemas.py. */
export type CoachingMode = 'listen' | 'whisper' | 'barge';

/** A live call visible to a manager/admin (GET /api/dialer/active-calls). */
export interface ActiveCall {
  call_id: string;
  operator_id: string;
  operator_name: string;
  lead_name: string | null;
  lead_phone: string | null;
  lead_type: 'prospect' | 'agent' | 'buyer';
  duration_seconds: number;
}

export async function apiGetActiveCalls(): Promise<ActiveCall[]> {
  return unwrapItems<ActiveCall>(await get('/api/dialer/active-calls'));
}

/** Response of POST /api/dialer/coaching/join. */
export interface CoachingJoinResponse {
  call_id: string;
  mode: CoachingMode;
  conference: string;
  coach_call_sid: string | null;
  token: string;
}

/**
 * Join a live call as listen / whisper / barge (manager/admin only).
 * Returns a fresh WebRTC token plus the conference to connect to.
 */
export async function apiJoinCoaching(callId: string, mode: CoachingMode): Promise<CoachingJoinResponse> {
  return post<CoachingJoinResponse>('/api/dialer/coaching/join', { call_id: callId, mode });
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DOCUMENSO OFFERS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface OfferRequest {
  /**
   * Lead/agent id to resolve. Omitted (undefined / null) means manual-entry
   * mode: the document renders purely from the operator-supplied fields and
   * no lead or agent record is read, created, or mutated.
   */
  prospect_or_lead_id?: string;
  dialer_source: 'prospects' | 'agents';
  /**
   * Subject property address â€” required context in manual-entry mode
   * (overrides the lead record when both are present).
   */
  property_address?: string;
  /**
   * Operator-edited copy of the base template (seeded from
   * `apiGetOfferTemplateSource`). When present the server renders it for THIS
   * generation only; the base template file is never modified. Manager/admin
   * capability.
   */
  custom_html?: string;
  purchase_price: number;
  seller_name?: string;
  seller_email?: string;
  agent_name?: string;
  agent_email?: string;
  require_agent_signature?: boolean;
  // Contract-language modifiers (default true = historical wording).
  include_emd?: boolean;
  buyer_pays_agent_fees?: boolean;
  include_included_items?: boolean;
  seller_belongings_days?: number | null;
  // Creative (seller-financing) terms â€” rendered by the agent creative agreement
  creative_deal?: boolean;
  down_payment?: number;
  amortization_period?: number;
  interest_rate?: number;
  balloon?: number;
  // Novation (flip) terms â€” rendered by the direct-to-seller novation agreement
  novation_deal?: boolean;
  seller_net?: number;
  flip_days?: number;
  // Subject-To (existing-financing) terms â€” rendered by the subject-to agreement
  subto_deal?: boolean;
  cash_to_seller?: number;
  loan_balance?: number;
  existing_interest_rate?: number;
  monthly_payment?: number;
  arrears_amount?: number;
  loan_servicer?: string;
  loan_number?: string;
}

export interface DraftOfferResponse {
  mock?: boolean;
  draft_sent_to?: string;
}

export interface SendOfferResponse {
  mock?: boolean;
  document_id?: string;
}

/**
 * Extract a human-readable error message from a failed offer response.
 * Handles RFC 7807 detail strings/objects and validation error arrays.
 */
async function extractOfferError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    const detail = data?.detail;
    if (typeof detail === 'string') return detail;
    if (detail?.detail) return detail.detail;
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      return data.errors.map((e: any) => e.message || e).join(', ');
    }
  } catch {
    // Non-JSON error body â€” fall through to the generic message.
  }
  return `${fallback} (HTTP ${res.status})`;
}

async function postOffer<T>(path: string, body: OfferRequest, fallback: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    throw new APIError(await extractOfferError(response, fallback), response.status);
  }
  return response.json() as Promise<T>;
}

/**
 * Email a flat draft offer PDF to the listing agent (Resend draft path).
 * POST /api/documenso/draft-offer
 */
export async function apiDraftOffer(body: OfferRequest): Promise<DraftOfferResponse> {
  return postOffer<DraftOfferResponse>('/api/documenso/draft-offer', body, 'Failed to email draft');
}

/**
 * Dispatch the official e-signature envelope via Documenso.
 * POST /api/documenso/send-offer
 */
export async function apiSendOffer(body: OfferRequest): Promise<SendOfferResponse> {
  return postOffer<SendOfferResponse>('/api/documenso/send-offer', body, 'Failed to send envelope');
}

export interface PreviewOfferRequest extends OfferRequest {
  /**
   * Which render variant to produce:
   * - 'draft'    -> the token-free draft PDF the listing agent would receive
   * - 'official' -> the token-bearing e-signature contract the parties would sign
   */
  preview_mode: 'draft' | 'official';
}

/**
 * Render a contract PDF in RAM on the server and return it as a blob â€” no
 * email, no envelope, no DB writes, no lead mutations (zero side effects).
 * POST /api/documenso/preview-offer
 *
 * The caller opens the blob URL in the browser's native PDF viewer (new tab)
 * and MUST revoke it with URL.revokeObjectURL() once the viewer has loaded.
 */
export async function apiPreviewOffer(body: PreviewOfferRequest): Promise<Blob> {
  const response = await fetch(`${BASE_URL}/api/documenso/preview-offer`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    throw new APIError(await extractOfferError(response, 'Failed to render preview'), response.status);
  }
  return response.blob();
}

export interface OfferTemplateSourceRequest {
  dialer_source?: 'prospects' | 'agents';
  creative_deal?: boolean;
  novation_deal?: boolean;
  subto_deal?: boolean;
}

export interface OfferTemplateSourceResponse {
  template_key: string;
  /** Untouched base template source (HTML/Jinja) â€” never a saved override. */
  html_content: string;
}

/**
 * Fetch the UNTOUCHED base template source a given deal configuration would
 * render, to seed the per-generation document editor. Manager/admin only.
 * POST /api/documenso/template-source
 */
export async function apiGetOfferTemplateSource(
  body: OfferTemplateSourceRequest,
): Promise<OfferTemplateSourceResponse> {
  const response = await fetch(`${BASE_URL}/api/documenso/template-source`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    throw new APIError(await extractOfferError(response, 'Failed to load the base template'), response.status);
  }
  return response.json() as Promise<OfferTemplateSourceResponse>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TRASH
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Fetch all trashed leads.
 */
export async function apiGetTrashedLeads(isProspect: boolean = false, page: number = 1, perPage: number = 50): Promise<LeadListResponse> {
  return get<LeadListResponse>(`/api/leads/trash?is_prospect=${isProspect}&page=${page}&per_page=${perPage}`);
}

/**
 * Restore a trashed lead.
 */
export async function apiRestoreLead(leadId: string): Promise<Lead> {
  return post<Lead>(`/api/leads/${leadId}/restore`);
}

/**
 * Permanently delete a trashed lead.
 */
export async function apiPermanentDeleteLead(leadId: string): Promise<void> {
  return del(`/api/leads/${leadId}/permanent`);
}

/**
 * Fetch all trashed agents.
 */
export async function apiGetTrashedAgents(page: number = 1, perPage: number = 50): Promise<{ items: Agent[]; total: number; page: number; per_page: number; pages: number }> {
  return get(`/api/agents/trash?page=${page}&per_page=${perPage}`);
}

/**
 * Restore a trashed agent.
 */
export async function apiRestoreAgent(agentId: string): Promise<Agent> {
  return post<Agent>(`/api/agents/${agentId}/restore`);
}

/**
 * Permanently delete a trashed agent.
 */
export async function apiPermanentDeleteAgent(agentId: string): Promise<void> {
  return del(`/api/agents/${agentId}/permanent`);
}

/**
 * Fetch all trashed buyers.
 */
export async function apiGetTrashedBuyers(page: number = 1, perPage: number = 50): Promise<BuyerListResponse> {
  return get<BuyerListResponse>(`/api/buyers/trash${toQuery({ page, per_page: perPage })}`);
}

/**
 * Fetch all trashed events.
 */
export async function apiGetTrashedEvents(page: number = 1, perPage: number = 50): Promise<{ items: TrashEvent[]; total: number; page: number; per_page: number; pages: number }> {
  return get(`/api/events/trash?page=${page}&per_page=${perPage}`);
}

/**
 * Restore a trashed event.
 */
export async function apiRestoreEvent(eventId: string): Promise<TrashEvent> {
  return post<TrashEvent>(`/api/events/${eventId}/restore`);
}

/**
 * Permanently delete a trashed event.
 */
export async function apiPermanentDeleteEvent(eventId: string): Promise<void> {
  return del(`/api/events/${eventId}/permanent`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// BULK TRASH ACTIONS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Shared response for the bulk trash actions (bulk restore / permanent-delete
 * / empty). Mirrors the backend trash routers, which return exactly one of
 * these two counters.
 */
export interface BulkActionResult {
  restored_count?: number;
  deleted_count?: number;
}

async function _bulkAction(url: string, payload: Record<string, unknown>): Promise<BulkActionResult> {
  return post<BulkActionResult>(url, payload);
}

export const apiBulkRestoreLeads = (ids: string[]) => _bulkAction('/api/leads/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteLeads = (ids: string[]) => _bulkAction('/api/leads/trash/bulk-permanent-delete', { ids });
export const apiEmptyLeadsTrash = (isProspect: boolean) => _bulkAction(`/api/leads/trash/empty?is_prospect=${isProspect}`, {});

export const apiBulkRestoreAgents = (ids: string[]) => _bulkAction('/api/agents/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteAgents = (ids: string[]) => _bulkAction('/api/agents/trash/bulk-permanent-delete', { ids });
export const apiEmptyAgentsTrash = () => _bulkAction('/api/agents/trash/empty', {});

export const apiBulkRestoreBuyers = (ids: string[]) => _bulkAction('/api/buyers/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteBuyers = (ids: string[]) => _bulkAction('/api/buyers/trash/bulk-permanent-delete', { ids });
export const apiEmptyBuyersTrash = () => _bulkAction('/api/buyers/trash/empty', {});

export const apiBulkRestoreEvents = (ids: string[]) => _bulkAction('/api/events/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteEvents = (ids: string[]) => _bulkAction('/api/events/trash/bulk-permanent-delete', { ids });
export const apiEmptyEventsTrash = () => _bulkAction('/api/events/trash/empty', {});

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// ANALYTICS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type AnalyticsPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'all';

/** GET /api/analytics/activity â€” call/offer/sourcing/scheduling counters. */
export interface AnalyticsActivityResponse {
  period: AnalyticsPeriod;
  period_start: string;
  period_end: string;
  calls: {
    /** All outbound dials placed in the period. */
    total_dials: number;
    /** Explicit alias of total_dials. */
    total_outbound_dials?: number;
    /** Mutually exclusive outbound categories; sum === total_dials. */
    prospect_dials: number;
    agent_dials: number;
    /** Outbound dials where buyer_id is set (migration 073 buyers). */
    buyer_dials?: number;
    /** Combined calls = total_dials + inbound_calls. */
    combined_calls?: number;
    conversations: number;
    outbound_conversations?: number;
    inbound_conversations?: number;
    /** Inbound calls with duration > 0 that were not missed/busy. */
    inbound_answered?: number;
    /** Legacy alias of combined_conversation_rate (kept for compatibility). */
    contact_rate: number;
    /** Outbound qualifying conversations / total_dials. */
    outbound_contact_rate?: number;
    /** Inbound answered / inbound_calls. */
    inbound_answer_rate?: number;
    /** Qualifying conversations / combined_calls. */
    combined_conversation_rate?: number;
    /** Mean duration of qualifying calls (duration-based estimate). */
    avg_conversation_seconds: number;
    conversation_metric_basis?: string;
    inbound_calls: number;
    missed_inbound: number;
    vm_drops: number;
  };
  offers: {
    offers_submitted: number;
    drafts_sent: number;
    offers_sent: number;
    verbal_offers_given?: number;
    contracts_signed: number;
  };
  sourcing: {
    agents_scraped: number;
    prospects_imported: number;
    sms_sent: number;
    sms_failed: number;
  };
  scheduling: {
    followups_scheduled: number;
    followups_completed: number;
    followups_overdue: number;
  };
}

export interface AnalyticsFunnelStage {
  stage: string;
  current_count: number;
  entries: number;
  unique_leads: number;
}

export interface AnalyticsLeadTransition {
  lane: string;
  from_stage: string;
  to_stage: string;
  base: number;
  converted: number;
  rate: number;
  skips_stage: boolean;
}

export interface AnalyticsAgentFunnelStage {
  status: string;
  current_count: number;
  transitions_in: number;
}

/** GET /api/analytics/funnel â€” lead + agent pipeline stage flow and speed. */
export interface AnalyticsFunnelResponse {
  period: AnalyticsPeriod;
  period_start: string;
  period_end: string;
  lead_funnel: AnalyticsFunnelStage[];
  lead_transitions: AnalyticsLeadTransition[];
  agent_funnel: AnalyticsAgentFunnelStage[];
  pocket_listings_per_active_agent?: number;
  speed: {
    median_hours_to_first_call: number | null;
    median_days_to_draft: number | null;
    median_days_draft_to_offer: number | null;
    median_days_to_offer: number | null;
    median_days_offer_to_contract: number | null;
  };
}

/** Off-market / inbound seller sources â€” the only population sent offers
 *  without a listing agent. */
export interface AnalyticsSellerSourceRow {
  lead_source: string;
  leads: number;
  dials: number;
  inbound_calls?: number;
  conversations: number;
  /** Combined conversations / (dials + inbound_calls). */
  contact_rate: number;
  drafts: number;
  offers: number;
  offer_rate: number;
  contracts: number;
  contract_rate: number;
  avg_days_to_offer: number | null;
}

/** Agent pocket-listing sources. No dials column: those calls are logged
 *  against the agent dialer, not the lead. */
export interface AnalyticsListingSourceRow {
  lead_source: string;
  listings: number;
  drafts: number;
  draft_rate: number;
  offers: number;
  draft_to_offer_rate: number;
  contracts: number;
  contract_rate: number;
  avg_days_listing_to_draft: number | null;
  avg_days_draft_to_offer: number | null;
}

/** Buyer acquisition sources (period cohort + qualification events). */
export interface AnalyticsBuyerSourceRow {
  lead_source: string;
  buyer_contacts: number;
  dials: number;
  inbound_calls?: number;
  conversations: number;
  /** Conversations / (dials + inbound_calls). */
  contact_rate: number;
  /** Cohort contacts with qualified_at set (first explicit qualification). */
  qualified_buyers: number;
  /** First-qualification events whose qualified_at falls in the period. */
  qualified_in_period?: number;
  /** qualified_buyers / buyer_contacts. */
  qualification_rate: number;
}

/** Current buyer inventory vs qualifications occurring in the period. */
export interface AnalyticsBuyerPipelineSnapshot {
  total_buyers: number;
  qualified_buyers: number;
  unqualified_buyers: number;
  qualified_in_period: number;
}

export interface AnalyticsAgentSourceRow {
  source: string;
  agents: number;
  dials: number;
  contact_rate: number;
  nurtured: number;
  active_deals: number;
  conversion_rate: number;
}

/** GET /api/analytics/sources â€” source performance split by population. */
export interface AnalyticsSourcesResponse {
  period: AnalyticsPeriod;
  period_start: string;
  period_end: string;
  seller_sources: AnalyticsSellerSourceRow[];
  listing_sources: AnalyticsListingSourceRow[];
  buyer_sources: AnalyticsBuyerSourceRow[];
  agent_sources?: AnalyticsAgentSourceRow[];
  buyer_pipeline?: AnalyticsBuyerPipelineSnapshot;
}

export interface AnalyticsOperatorRow {
  operator_id: string;
  dials: number;
  prospect_dials?: number;
  agent_dials?: number;
  buyer_dials?: number;
  inbound_calls?: number;
  conversations: number;
  outbound_conversations?: number;
  inbound_conversations?: number;
  contact_rate: number;
  outbound_contact_rate?: number;
  inbound_answer_rate?: number;
  combined_conversation_rate?: number;
  avg_conversation_seconds: number;
  followups_scheduled: number;
  offers_submitted: number;
  contracts_signed: number;
}

/** GET /api/analytics/operators â€” per-operator leaderboard rows. */
export interface AnalyticsOperatorsResponse {
  operators: AnalyticsOperatorRow[];
}

export async function apiGetAnalyticsActivity(period: AnalyticsPeriod): Promise<AnalyticsActivityResponse> {
  return get<AnalyticsActivityResponse>(`/api/analytics/activity?period=${period}`);
}

export async function apiGetAnalyticsFunnel(period: AnalyticsPeriod = 'monthly'): Promise<AnalyticsFunnelResponse> {
  return get<AnalyticsFunnelResponse>(`/api/analytics/funnel?period=${period}`);
}

export async function apiGetAnalyticsSources(period: AnalyticsPeriod = 'monthly'): Promise<AnalyticsSourcesResponse> {
  return get<AnalyticsSourcesResponse>(`/api/analytics/sources?period=${period}`);
}

export async function apiGetAnalyticsOperators(period: AnalyticsPeriod): Promise<AnalyticsOperatorsResponse> {
  return get<AnalyticsOperatorsResponse>(`/api/analytics/operators?period=${period}`);
}

/**
 * Team-performance leaderboard (admin/manager roles only).
 * GET /api/analytics/team?days=N
 * Managers see themselves + direct reports; admins see the whole organization.
 */
export interface TeamOperatorStats {
  operator_id: string;
  operator_name: string;
  dials_count: number;
  buyer_dials_count?: number;
  talk_time_seconds: number;
  leads_claimed: number;
  leads_converted: number;
}

export interface TeamMetricsResponse {
  days: number;
  period_start: string;
  period_end: string;
  operators: TeamOperatorStats[];
}

export async function apiGetTeamMetrics(days: number = 30): Promise<TeamMetricsResponse> {
  return get<TeamMetricsResponse>(`/api/analytics/team?days=${days}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// CALENDAR
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Fetch calendar data for a given year/month.
 * Returns the CalendarResponse with day_counts for badge indicators.
 *
 * Visibility (migration 086): with no options the backend defaults to the
 * caller's own appointments (assigned to them or created by them) plus legacy
 * unassigned rows. Pass `assigneeId` to view one team member's appointments
 * (admin: anyone; manager: self + direct reports) or `scope: 'all'` for every
 * appointment the caller may view (admin: organization; manager: team).
 */
export async function apiGetCalendar(
  year: number,
  month: number,
  options?: {
    assigneeId?: string | null;
    scope?: 'all' | null;
    signal?: AbortSignal;
  },
): Promise<CalendarResponse> {
  return get<CalendarResponse>(
    `/api/calendar${toQuery({
      year,
      month,
      assignee_id: options?.assigneeId,
      scope: options?.scope,
    })}`,
    { signal: options?.signal },
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// BILLING (ADMIN only) â€” infrastructure expenses + Twilio usage costs
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/** Mirrors VALID_EXPENSE_CADENCES in backend billing/schemas.py and the
 *  expense_items CHECK constraint (migration 009) â€” change all three together. */
export type ExpenseCadence = 'monthly' | 'yearly' | 'one_time';

/** Mirrors VALID_TAX_CATEGORIES (backend billing/schemas.py) and the
 *  expense_items.tax_category CHECK constraint (migration 039). */
export const TAX_CATEGORIES = [
  'advertising',
  'telecommunications',
  'software',
  'hosting',
  'professional_services',
  'office',
  'travel',
  'equipment',
  'insurance',
  'other',
] as const;

export type TaxCategory = (typeof TAX_CATEGORIES)[number];

/** All amounts are dollar floats on the wire (backend stores integer cents). */
export interface ExpenseItem {
  id: string;
  name: string;
  vendor: string;
  amount: number;
  cadence: ExpenseCadence;
  start_date: string;
  end_date: string | null;
  notes: string | null;
  /** Vendor invoice / receipt reference (tax audit). */
  invoice_number: string | null;
  tax_category: TaxCategory;
  /** Date the cost was paid (YYYY-MM-DD); null when unrecorded. */
  payment_date: string | null;
  /** Whether the cost is a deductible business expense. */
  tax_deductible: boolean;
  /** Monthly-equivalent dollars (yearly / 12); null for one_time. */
  monthly_equivalent: number | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseListResponse {
  items: ExpenseItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface ExpenseCreatePayload {
  name: string;
  vendor: string;
  /** Dollar amount per cadence period. */
  amount: number;
  cadence: ExpenseCadence;
  start_date: string;
  end_date?: string | null;
  notes?: string | null;
  invoice_number?: string | null;
  tax_category?: TaxCategory;
  payment_date?: string | null;
  tax_deductible?: boolean;
}

export type ExpenseUpdatePayload = Partial<ExpenseCreatePayload>;

export interface BillingSummary {
  monthly_run_rate: number;
  mtd_static: number;
  mtd_twilio: number;
  mtd_meta: number;
  mtd_total: number;
  active_expense_count: number;
  twilio_configured: boolean;
  twilio_stale: boolean;
  twilio_synced_at: string | null;
  meta_configured: boolean;
  meta_stale: boolean;
  meta_synced_at: string | null;
}

export interface TwilioUsageCategoryTotal {
  category: string;
  usage_quantity: string | null;
  usage_unit: string | null;
  amount: number;
}

export interface TwilioUsageDay {
  date: string;
  category: string;
  usage_quantity: string | null;
  usage_unit: string | null;
  amount: number;
}

export interface TwilioUsageResponse {
  days: number;
  configured: boolean;
  stale: boolean;
  synced_at: string | null;
  totals_by_category: TwilioUsageCategoryTotal[];
  daily: TwilioUsageDay[];
}

export interface TwilioSyncResponse {
  synced: boolean;
  records_upserted: number;
  categories: string[];
  synced_at: string;
}

export interface MetaUsageDay {
  date: string;
  amount: number;
  currency: string;
}

export interface MetaUsageResponse {
  days: number;
  configured: boolean;
  stale: boolean;
  synced_at: string | null;
  currency: string;
  total_amount: number;
  daily: MetaUsageDay[];
}

export interface MetaSyncResponse {
  synced: boolean;
  records_upserted: number;
  ad_account_id: string | null;
  synced_at: string;
}

/**
 * Billing summary: run rate + month-to-date actuals (ADMIN only).
 * GET /api/billing/summary
 */
export async function apiGetBillingSummary(): Promise<BillingSummary> {
  return get<BillingSummary>('/api/billing/summary');
}

/**
 * List static infrastructure expenses (ADMIN only).
 * GET /api/billing/expenses
 */
export async function apiGetBillingExpenses(params?: {
  page?: number;
  per_page?: number;
}): Promise<ExpenseListResponse> {
  return get<ExpenseListResponse>(`/api/billing/expenses${toQuery(params ?? {})}`);
}

/**
 * Create a static expense (ADMIN only).
 * POST /api/billing/expenses
 */
export async function apiCreateExpense(payload: ExpenseCreatePayload): Promise<ExpenseItem> {
  return post<ExpenseItem>('/api/billing/expenses', payload);
}

/**
 * Update a static expense (ADMIN only). Omitted fields are left untouched;
 * pass explicit null to clear nullable fields.
 * PATCH /api/billing/expenses/{expenseId}
 */
export async function apiUpdateExpense(expenseId: string, updates: ExpenseUpdatePayload): Promise<ExpenseItem> {
  return patch<ExpenseItem>(`/api/billing/expenses/${expenseId}`, updates);
}

/**
 * Soft-delete a static expense (ADMIN only).
 * DELETE /api/billing/expenses/{expenseId}
 */
export async function apiDeleteExpense(expenseId: string): Promise<void> {
  return del(`/api/billing/expenses/${expenseId}`);
}

/**
 * Twilio usage costs by category and day (ADMIN only).
 * GET /api/billing/twilio-usage?days=
 */
export async function apiGetTwilioUsage(days: number = 30): Promise<TwilioUsageResponse> {
  return get<TwilioUsageResponse>(`/api/billing/twilio-usage${toQuery({ days })}`);
}

/**
 * Force a Twilio usage sync (ADMIN only, rate-limited).
 * POST /api/billing/twilio-usage/sync
 */
export async function apiSyncTwilioUsage(): Promise<TwilioSyncResponse> {
  return post<TwilioSyncResponse>('/api/billing/twilio-usage/sync');
}

/**
 * Meta ad spend by day (ADMIN only).
 * GET /api/billing/meta-usage?days=
 */
export async function apiGetMetaUsage(days: number = 30): Promise<MetaUsageResponse> {
  return get<MetaUsageResponse>(`/api/billing/meta-usage${toQuery({ days })}`);
}

/**
 * Force a Meta ad spend sync (ADMIN only, rate-limited).
 * POST /api/billing/meta-usage/sync
 */
export async function apiSyncMetaUsage(): Promise<MetaSyncResponse> {
  return post<MetaSyncResponse>('/api/billing/meta-usage/sync');
}

/** Extract a filename from a Content-Disposition header, or null. */
function _attachmentFilename(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(header);
  return match ? decodeURIComponent(match[1].replace(/["']/g, '').trim()) : fallback;
}

/**
 * Download the month-to-date expense report as a CSV (ADMIN only).
 * GET /api/billing/report?format=csv
 *
 * Fetches with the Bearer token (never in the URL), then triggers a browser
 * download from a blob object URL â€” the same authenticated-blob pattern as
 * apiCreateLeadAdCreativeUrl. Returns when the download has been initiated.
 */
export async function apiDownloadExpenseReport(): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/billing/report?format=csv`, {
    headers: authHeaders(),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new APIError(body || `Request failed: ${response.status}`, response.status);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const filename = _attachmentFilename(
    response.headers.get('Content-Disposition'),
    'billing-expense-report.csv',
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DOCUMENTS â€” library registry (Phase 1: read-only registry + timelines)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface DocumentRecord {
  id: string;
  organization_id: string | null;
  lead_id: string | null;
  agent_id: string | null;
  kind: string;
  template_key: string;
  title: string;
  status: string;
  documenso_document_id: string | null;
  pdf_storage_key: string | null;
  created_by: string | null;
  payload_json: string | null;
  recipient_json: string | null;
  created_at: string;
  updated_at: string;
  viewed_at: string | null;
  completed_at: string | null;
  deleted_at: string | null;
}

export interface DocumentEvent {
  id: string;
  document_id: string;
  event_type: string;
  actor: string | null;
  meta_json: string | null;
  created_at: string;
}

export interface LeadDocumentsResponse {
  items: DocumentRecord[];
  timelines: Record<string, DocumentEvent[]>;
}

export interface DocumentTimelineResponse {
  document: DocumentRecord;
  events: DocumentEvent[];
}

export interface RecentDocumentsResponse {
  items: DocumentRecord[];
  total: number;
}

export interface ContractTemplate {
  id: string;
  organization_id: string | null;
  template_key: string;
  label: string;
  version: number;
  defaults_json: string | null;
  config_json: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * List documents with optional filters (org-scoped).
 * GET /api/documents?lead_id=&agent_id=&kind=&status=&template_key=&created_by=&date_from=&date_to=&search=&page=&per_page=
 */
export async function apiGetDocuments(params: {
  lead_id?: string;
  agent_id?: string;
  kind?: string;
  status?: string;
  template_key?: string;
  created_by?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
  page?: number;
  per_page?: number;
} = {}): Promise<{ items: DocumentRecord[]; total: number; page: number; per_page: number; pages: number }> {
  return get(`/api/documents${toQuery(params as Record<string, string | number | boolean | null | undefined>)}`);
}

/**
 * Recent documents for the dashboard widget.
 * GET /api/documents/recent?limit=
 */
export async function apiGetRecentDocuments(limit = 5): Promise<RecentDocumentsResponse> {
  return get<RecentDocumentsResponse>(`/api/documents/recent${toQuery({ limit })}`);
}

/**
 * Documents for a single lead (history timeline).
 * GET /api/documents/lead/{leadId}
 */
export async function apiGetLeadDocuments(leadId: string): Promise<LeadDocumentsResponse> {
  return get<LeadDocumentsResponse>(`/api/documents/lead/${encodeURIComponent(leadId)}`);
}

/**
 * Single document + its audit trail.
 * GET /api/documents/{documentId}
 */
export async function apiGetDocument(documentId: string): Promise<DocumentTimelineResponse> {
  return get<DocumentTimelineResponse>(`/api/documents/${encodeURIComponent(documentId)}`);
}

/**
 * Fetch a signed contract PDF as a blob: object URL (Gatekeeper download).
 * GET /api/documents/{documentId}/pdf with the Bearer JWT in the Authorization
 * header â€” never in the URL query string (P1-6: query-string tokens leak into
 * proxy/server access logs and browser history).
 *
 * The backend streams the permanent archived PDF binary directly from R2.
 * This fetches those bytes through the Gatekeeper and returns a blob: URL the
 * browser's native PDF viewer can render. The caller MUST revoke the returned
 * URL with URL.revokeObjectURL() once the viewer has loaded it.
 * Returns null when the backend cannot serve the contract yet (404 not found).
 */
export async function apiGetDocumentPdfUrl(documentId: string): Promise<string | null> {
  const response = await fetch(`${BASE_URL}/api/documents/${encodeURIComponent(documentId)}/pdf`, {
    headers: authHeaders(),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (response.status === 404 || response.status === 409) {
    return null;
  }
  if (!response.ok) {
    throw new APIError(`Failed to load contract: ${response.status}`, response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/**
 * Active contract templates (global + per-org defaults).
 * GET /api/contract-templates
 */
export async function apiGetContractTemplates(): Promise<ContractTemplate[]> {
  return unwrapItems<ContractTemplate>(await get('/api/contract-templates'));
}

/**
 * Patch per-org contract defaults (ADMIN only).
 * PATCH /api/contract-templates/{templateKey}
 */
export interface ContractTemplatePatch {
  label?: string;
  earnest_money?: number;
  closing_days?: number;
  due_diligence_days?: number;
  flip_days?: number;
}

export async function apiPatchContractTemplate(templateKey: string, body: ContractTemplatePatch): Promise<ContractTemplate> {
  return patch<ContractTemplate>(`/api/contract-templates/${encodeURIComponent(templateKey)}`, body);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// REPORTS (email report subscriptions â€” ADMIN only)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * One resolved report subscription (org row shadowed by global default).
 * Mirrors ReportSubscriptionResponse in backend/reports/schemas.py.
 */
export interface ReportSubscription {
  report_type: string;
  label: string;
  description: string;
  default_schedule: string;
  allowed_schedules: string[];
  recipients: string[];
  schedule: string;
  enabled: boolean;
  is_org_override: boolean;
  last_sent_at: string | null;
}

export interface ReportSettingsResponse {
  items: ReportSubscription[];
}

/**
 * List report subscriptions for the admin's organization.
 * GET /api/admin/report-settings (ADMIN only)
 */
export async function apiGetReportSettings(): Promise<ReportSubscription[]> {
  return unwrapItems<ReportSubscription>(await get('/api/admin/report-settings'));
}

/**
 * Set report recipients, schedule, and enabled flag (ADMIN only).
 * PATCH /api/admin/report-settings/{reportType}
 */
export async function apiUpdateReportSetting(
  reportType: string,
  body: { recipients: string[]; schedule: string; enabled: boolean },
): Promise<ReportSubscription> {
  return patch<ReportSubscription>(
    `/api/admin/report-settings/${encodeURIComponent(reportType)}`,
    body,
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// BUYERS & BLASTS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Public buyer self-registration from the main website form.
 * POST /api/buyers/signup â€” no auth token (mirrors apiSignupOrganization).
 * Throws APIError with the server's RFC 7807 detail on failure (409 dup email).
 */
export async function apiBuyerSignup(body: BuyerPayload): Promise<Buyer> {
  const response = await fetch(`${BASE_URL}/api/buyers/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Registration failed');
  }
  return response.json() as Promise<Buyer>;
}

/**
 * List buyers with pagination and optional filters (buyer scope).
 * GET /api/buyers?page=&per_page=&search=&buyer_type=&source=&market=&
 *     qualification_status=&purchasing_availability=&investment_strategy=&
 *     funding_method=&assigned_representative_id=
 */
export async function apiGetBuyers(params?: {
  page?: number;
  per_page?: number;
  search?: string;
  buyer_type?: string;
  source?: string;
  market?: string;
  list_id?: string;
  queue_order?: boolean;
  /** Structured investor profile filters (Task 1.1). */
  qualification_status?: string;
  purchasing_availability?: string;
  investment_strategy?: string;
  funding_method?: string;
  assigned_representative_id?: string;
  /** Unified ownership filter: all | mine | unassigned | operator id. */
  owner?: string;
  relationship_status?: string;
  acquisition_method?: string;
  /** Investment intelligence numeric bounds (latest vendor observation). */
  min_transactions?: number;
  max_transactions?: number;
  min_properties_owned?: number;
  max_properties_owned?: number;
  min_avg_sale_price?: number;
  max_avg_sale_price?: number;
  /** Investment intelligence sort whitelist + direction. */
  sort_by?: 'total_transactions' | 'properties_owned' | 'avg_sale_price';
  sort_dir?: 'asc' | 'desc';
}): Promise<BuyerListResponse> {
  return get<BuyerListResponse>(`/api/buyers${toQuery(params ?? {})}`);
}

/**
 * Relationship-representative options (active operators, buyer scope).
 * GET /api/buyers/representatives
 */
export async function apiGetBuyerRepresentatives(): Promise<BuyerRepresentative[]> {
  return get<BuyerRepresentative[]>('/api/buyers/representatives');
}

/**
 * Auditable qualification/profile change history for a buyer (newest first).
 * GET /api/buyers/{buyerId}/qualification-history
 */
export async function apiGetBuyerQualificationHistory(
  buyerId: string,
): Promise<BuyerQualificationHistoryEntry[]> {
  return get<BuyerQualificationHistoryEntry[]>(
    `/api/buyers/${encodeURIComponent(buyerId)}/qualification-history`,
  );
}

/**
 * Explicit authorized verification action (proof of funds + qualification).
 * POST /api/buyers/{buyerId}/verify â€” never inferred from vendor data.
 */
export async function apiVerifyBuyer(
  buyerId: string,
  body?: { note?: string | null },
): Promise<Buyer> {
  return postWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}/verify`,
    body ?? {},
    'Failed to verify investor.',
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// STRUCTURED INVESTMENT BUY BOXES (Task 1.2, migration 085)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

/** List a buyer's buy boxes. Archived boxes require include_archived=true. */
export async function apiGetBuyerBuyBoxes(
  buyerId: string,
  options?: { include_archived?: boolean },
): Promise<BuyerBuyBoxListResponse> {
  const query = toQuery({
    include_archived: options?.include_archived ? true : undefined,
  });
  return get<BuyerBuyBoxListResponse>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes${query}`,
  );
}

/** Create a buy box (only `name` is required â€” progressive disclosure). */
export async function apiCreateBuyerBuyBox(
  buyerId: string,
  body: BuyerBuyBoxPayload,
): Promise<BuyerBuyBox> {
  return postWithProblemDetail<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes`,
    body,
    'Failed to create buy box.',
  );
}

/** Fetch one buy box (archived boxes remain readable by id). */
export async function apiGetBuyerBuyBox(
  buyerId: string,
  boxId: string,
): Promise<BuyerBuyBox> {
  return get<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}`,
  );
}

/** Edit a buy box: omitted fields stay unchanged, explicit null clears. */
export async function apiUpdateBuyerBuyBox(
  buyerId: string,
  boxId: string,
  body: BuyerBuyBoxPayload,
): Promise<BuyerBuyBox> {
  return patchWithProblemDetail<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}`,
    body,
    'Failed to update buy box.',
  );
}

/** Duplicate a buy box into a new inactive independent box. */
export async function apiDuplicateBuyerBuyBox(
  buyerId: string,
  boxId: string,
  body?: { name?: string | null },
): Promise<BuyerBuyBox> {
  return postWithProblemDetail<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}/duplicate`,
    body ?? {},
    'Failed to duplicate buy box.',
  );
}

/** Deactivate a buy box (kept, excluded from active matching). */
export async function apiDeactivateBuyerBuyBox(
  buyerId: string,
  boxId: string,
): Promise<BuyerBuyBox> {
  return postWithProblemDetail<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}/deactivate`,
    {},
    'Failed to deactivate buy box.',
  );
}

/** Reactivate an inactive buy box. */
export async function apiReactivateBuyerBuyBox(
  buyerId: string,
  boxId: string,
): Promise<BuyerBuyBox> {
  return postWithProblemDetail<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}/reactivate`,
    {},
    'Failed to reactivate buy box.',
  );
}

/** Archive a buy box: historical access only, never part of active matching. */
export async function apiArchiveBuyerBuyBox(
  buyerId: string,
  boxId: string,
): Promise<BuyerBuyBox> {
  return postWithProblemDetail<BuyerBuyBox>(
    `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}/archive`,
    {},
    'Failed to archive buy box.',
  );
}

/** Auditable buy box change history for a buyer (optionally one box). */
export async function apiGetBuyerBuyBoxHistory(
  buyerId: string,
  boxId?: string,
): Promise<BuyerBuyBoxHistoryEntry[]> {
  const path = boxId
    ? `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/${encodeURIComponent(boxId)}/history`
    : `/api/buyers/${encodeURIComponent(buyerId)}/buy-boxes/history`;
  return get<BuyerBuyBoxHistoryEntry[]>(path);
}

/** Effective market attribution (manual buy boxes override inferred rows). */
export async function apiGetBuyerMarketAttribution(
  buyerId: string,
): Promise<BuyerMarketAttribution> {
  return get<BuyerMarketAttribution>(
    `/api/buyers/${encodeURIComponent(buyerId)}/market-attribution`,
  );
}

/**
 * Fetch one buyer (prospect scope) â€” used by the dialer drawer/refresh paths.
 * GET /api/buyers/{buyerId}
 */
export async function apiGetBuyer(buyerId: string): Promise<Buyer> {
  return get<Buyer>(`/api/buyers/${encodeURIComponent(buyerId)}`);
}

/** Distinct buyer markets for the Buyers page filter picker. */
export async function apiGetBuyerMarkets(): Promise<BuyerMarketOption[]> {
  return get<BuyerMarketOption[]>('/api/buyers/markets');
}

/**
 * Move a buyer to a buyer list (power-dialer Nurture / Call Again / custom).
 * POST /api/buyers/{buyerId}/list
 */
export async function apiMoveBuyer(
  buyerId: string,
  listId: string,
  notes?: string | null,
): Promise<Buyer> {
  return postWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}/list`,
    { list_id: listId, ...(notes !== undefined ? { notes } : {}) },
    'Failed to move buyer.',
  );
}

/**
 * Record a No Answer disposition: increments the buyer's attempt counter and
 * parks them on the buyer No-Answer queue. POST /api/buyers/{buyerId}/no-answer
 */
export async function apiRecordBuyerNoAnswer(
  buyerId: string,
  market?: string | null,
  notes?: string | null,
): Promise<Buyer> {
  return postWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}/no-answer`,
    { market: market ?? null, ...(notes !== undefined ? { notes } : {}) },
    'Failed to record No Answer.',
  );
}

/**
 * Create a buyer manually (ADMIN only).
 * POST /api/buyers
 */
export async function apiCreateBuyer(body: BuyerPayload): Promise<Buyer> {
  return post<Buyer>('/api/buyers', body);
}

/**
 * Update a buyer's relationship/qualification fields (buyer scope; `markets`
 * stays administrator-only). PATCH /api/buyers/{buyerId}
 */
export async function apiUpdateBuyer(buyerId: string, body: Partial<BuyerPayload>): Promise<Buyer> {
  return patchWithProblemDetail<Buyer>(
    `/api/buyers/${encodeURIComponent(buyerId)}`,
    body,
    'Failed to update buyer.',
  );
}

/**
 * Soft-delete a buyer (ADMIN only).
 * DELETE /api/buyers/{buyerId}
 */
export async function apiDeleteBuyer(buyerId: string): Promise<void> {
  return del(`/api/buyers/${encodeURIComponent(buyerId)}`);
}

/**
 * Upgrade a prospect lead to a buyer ("Qualify to Buyer" in the power dialer).
 * Creates the buyer from the lead's contact info + address market and moves
 * the prospect to trash. Prospect-scope (not admin-only) so dialer operators
 * can qualify. POST /api/buyers/from-lead/{leadId}
 */
export async function apiQualifyBuyerFromLead(leadId: string): Promise<Buyer> {
  return postWithProblemDetail<Buyer>(
    `/api/buyers/from-lead/${encodeURIComponent(leadId)}`,
    {},
    'Failed to qualify buyer.',
  );
}

export interface DealMarketingPermissions {
  can_prepare: boolean;
  can_approve: boolean;
  can_view: boolean;
  is_disposition_owner?: boolean;
  is_disposition_collaborator?: boolean;
  is_manager_in_scope?: boolean;
}

export interface DealMarketingOverview {
  lead_id: string;
  distribution: BuyerDistribution | null;
  blast: {
    id: string;
    lead_id: string | null;
    status: BlastStatus;
    recipient_count: number;
    sent_count: number;
    failed_count?: number;
    suppressed_count?: number;
    error: string | null;
    created_at: string;
    started_at: string | null;
    completed_at: string | null;
    approved_by?: string | null;
    approved_at?: string | null;
    distribution_id?: string | null;
  } | null;
  preview: BlastApprovalPreview | null;
  permissions: DealMarketingPermissions;
}

/**
 * Phase 5D.3 deal-scoped buyer-marketing overview: distribution, latest blast,
 * preview/readiness blockers, and the caller's marketing permissions.
 * GET /api/buyers/marketing/{leadId}/overview
 */
export async function apiGetDealMarketingOverview(
  leadId: string,
): Promise<DealMarketingOverview> {
  return get<DealMarketingOverview>(
    `/api/buyers/marketing/${encodeURIComponent(leadId)}/overview`,
  );
}

/**
 * Queue a buyer blast for a lead (ADMIN only). 202 Accepted â€” the blast waits
 * in `awaiting_approval`; nothing is emailed until apiApproveBlast.
 * force=true cancels any active blast and queues a fresh one.
 * POST /api/buyers/blasts/{leadId}
 */
export async function apiTriggerBlast(leadId: string, force = false): Promise<BlastResponse> {
  const response = await fetch(`${BASE_URL}/api/buyers/blasts/${encodeURIComponent(leadId)}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ force }),
  });
  if (!response.ok) {
    await handleProblemDetail(response);
  }
  return response.json() as Promise<BlastResponse>;
}

/**
 * Approve a queued buyer blast (ADMIN only). 202 Accepted â€” this is the human
 * gate that lets the background task email the recipients. 409 when the blast
 * is no longer awaiting approval, matched zero buyers, buyer-facing pricing is
 * missing, or the supplied preview_hash is stale.
 * POST /api/buyers/blasts/{blastId}/approve
 */
export async function apiApproveBlast(
  blastId: string,
  previewHash?: string | null,
): Promise<BlastResponse> {
  return postWithProblemDetail<BlastResponse>(
    `/api/buyers/blasts/${encodeURIComponent(blastId)}/approve`,
    previewHash ? { preview_hash: previewHash } : undefined,
    'Failed to approve the buyer blast.',
  );
}

/**
 * Exact approval preview for a buyer blast: subject, rendered email body,
 * buyer-facing price, recipient count, selected attachments, missing required
 * information, and the preview hash to echo back on approval.
 * GET /api/buyers/blasts/{blastId}/preview
 */
export async function apiGetBlastPreview(blastId: string): Promise<BlastApprovalPreview> {
  return get<BlastApprovalPreview>(
    `/api/buyers/blasts/${encodeURIComponent(blastId)}/preview`,
  );
}

/**
 * Buyer-facing distribution terms for a lead (ADMIN only); null until saved.
 * GET /api/buyers/distributions/{leadId}
 */
export async function apiGetBuyerDistribution(
  leadId: string,
): Promise<BuyerDistribution | null> {
  return get<BuyerDistribution | null>(
    `/api/buyers/distributions/${encodeURIComponent(leadId)}`,
  );
}

/**
 * Save buyer-facing distribution terms (ADMIN only). Monetary values are
 * dollars on the wire (integer cents in storage); material edits invalidate
 * active blast approvals so the preview must be reviewed again.
 * PUT /api/buyers/distributions/{leadId}
 */
export async function apiUpdateBuyerDistribution(
  leadId: string,
  payload: BuyerDistributionPayload,
): Promise<BuyerDistribution> {
  return putWithProblemDetail<BuyerDistribution>(
    `/api/buyers/distributions/${encodeURIComponent(leadId)}`,
    payload,
    'Failed to save buyer-facing terms.',
  );
}

/**
 * Cancel a queued buyer blast without emailing anyone (ADMIN only).
 * POST /api/buyers/blasts/{blastId}/cancel
 */
export async function apiCancelBlast(blastId: string): Promise<BlastResponse> {
  return postWithProblemDetail<BlastResponse>(
    `/api/buyers/blasts/${encodeURIComponent(blastId)}/cancel`,
    undefined,
    'Failed to cancel the buyer blast.',
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// SOURCING (Prospects page "Source Prospects" modal)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Destination vocabulary for a sourcing job. Mirrors the backend
 * `Destination` Literal and the sourcing_jobs.destination CHECK.
 */
export const SOURCING_DESTINATIONS = [
  { value: 'prospect', label: 'Prospects' },
  { value: 'buyer', label: 'Buyers' },
  { value: 'agent', label: 'Agents' },
] as const;

export type SourcingDestination = (typeof SOURCING_DESTINATIONS)[number]['value'];

/** One registry adapter eligible for the selected market/destination. */
export interface SourcingAdapterInfo {
  slug: string;
  tier: string;
  includes_phone: boolean;
  has_zip: boolean;
}

/** Per-source progress entry from sourcing_jobs.sources_json. */
export interface SourcingSourceProgress {
  slug: string;
  tier: string;
  /** pending | done | skipped | failed */
  status: string;
  found: number;
  phones: number;
  error: string | null;
  note: string | null;
}

export type SourcingJobStatus =
  | 'pending'
  | 'running'
  | 'enriching'
  | 'completed'
  | 'failed'
  | 'discarded'
  | 'committed';

/** Polled job payload (GET /api/sourcing/jobs/{id}). */
export interface SourcingJob {
  id: string;
  status: SourcingJobStatus;
  market_city: string | null;
  market_state: string;
  zip_codes: string[];
  destination: SourcingDestination;
  include_paid: boolean;
  max_enrich_limit: number | null;
  list_name: string | null;
  found_count: number;
  phone_count: number;
  enriched_count: number;
  sources: SourcingSourceProgress[];
  error: string | null;
  committed_list_id: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
}

/** 202 response for POST /api/sourcing/jobs. */
export interface SourcingJobCreated {
  job_id: string;
}

/** One normalized candidate row (internal dedupe keys are not exposed). */
export interface SourcingCandidate {
  id: string;
  business_name: string | null;
  owner_name: string | null;
  phone: string | null;
  email: string | null;
  address: string;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  source_slug: string;
  source_url: string | null;
  lead_source: string;
  kind: string;
  has_phone: boolean;
  created_at: string;
}

/** Paged candidate preview envelope. */
export interface SourcingCandidateListResponse {
  items: SourcingCandidate[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

/** Commit result (idempotent for an already-committed job). */
export interface SourcingCommitResult {
  list_id: string;
  list_name: string;
  imported_count: number;
}

/** POST /api/sourcing/jobs body. */
export interface SourcingJobPayload {
  market_state: string;
  market_city?: string;
  zip_codes?: string[];
  destination: SourcingDestination;
  include_paid?: boolean;
  max_enrich_limit?: number;
  list_name: string;
}

/**
 * Registry-filtered adapter preview for the modal. An empty array is a valid
 * answer â€” the modal disables Start Sourcing.
 * GET /api/sourcing/adapters
 */
export async function apiGetSourcingAdapters(params: {
  market_state: string;
  market_city?: string;
  destination: SourcingDestination;
  include_paid?: boolean;
}): Promise<SourcingAdapterInfo[]> {
  return get<SourcingAdapterInfo[]>(
    `/api/sourcing/adapters${toQuery({
      market_state: params.market_state,
      market_city: params.market_city,
      destination: params.destination,
      include_paid: params.include_paid ?? false,
    })}`,
  );
}

/**
 * Start a sourcing job. 202 Accepted; the backend BackgroundTask fills the
 * candidate table while the modal polls GET /jobs/{id}.
 * POST /api/sourcing/jobs
 */
export async function apiStartSourcingJob(body: SourcingJobPayload): Promise<SourcingJobCreated> {
  return postWithProblemDetail<SourcingJobCreated>(
    '/api/sourcing/jobs',
    body,
    'Failed to start sourcing.',
  );
}

/**
 * Poll a sourcing job (status, derived counts, per-source progress).
 * GET /api/sourcing/jobs/{id}
 */
export async function apiGetSourcingJob(jobId: string): Promise<SourcingJob> {
  return get<SourcingJob>(`/api/sourcing/jobs/${encodeURIComponent(jobId)}`);
}

/**
 * Paged candidate preview for a job (source / phone / ZIP filters supported).
 * GET /api/sourcing/jobs/{id}/candidates
 */
export async function apiGetSourcingCandidates(
  jobId: string,
  params: {
    source_slug?: string;
    has_phone?: boolean;
    zip_code?: string;
    page?: number;
    per_page?: number;
  } = {},
): Promise<SourcingCandidateListResponse> {
  return get<SourcingCandidateListResponse>(
    `/api/sourcing/jobs/${encodeURIComponent(jobId)}/candidates${toQuery({
      source_slug: params.source_slug,
      has_phone: params.has_phone,
      zip_code: params.zip_code,
      page: params.page,
      per_page: params.per_page,
    })}`,
  );
}

/**
 * Commit a completed job into a campaign list (idempotent). The optional
 * list_name overrides the name stored on the job.
 * POST /api/sourcing/jobs/{id}/commit
 */
export async function apiCommitSourcingJob(
  jobId: string,
  body?: { list_name?: string },
): Promise<SourcingCommitResult> {
  return postWithProblemDetail<SourcingCommitResult>(
    `/api/sourcing/jobs/${encodeURIComponent(jobId)}/commit`,
    body ?? {},
    'Failed to commit sourced contacts.',
  );
}

/**
 * Discard a job and delete its candidates (committed jobs refuse with 409).
 * DELETE /api/sourcing/jobs/{id}
 */
export async function apiDiscardSourcingJob(jobId: string): Promise<void> {
  return del(`/api/sourcing/jobs/${encodeURIComponent(jobId)}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// COMMUNICATIONS / SMS (Messages page + batch texting)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type SmsEntityKind = 'agent' | 'prospect' | 'buyer' | 'unknown';

export interface SmsConversation {
  id: string;
  entity_kind: SmsEntityKind;
  entity_id: string | null;
  contact_name: string | null;
  contact_phone: string;
  status: 'open' | 'closed';
  unread_count: number;
  last_message_at: string;
  last_message_body: string | null;
  last_message_direction: 'inbound' | 'outbound' | null;
  opted_out_at?: string | null;
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  assignment_source?: 'conversation' | 'relationship' | 'unassigned' | string;
  conversation_assigned_manually?: boolean;
  relationship_owner_operator_id?: string | null;
  relationship_owner_name?: string | null;
}

export interface SmsMessageMedia {
  id: string;
  content_type: string;
  byte_size: number;
  filename: string | null;
}

export interface SmsMessage {
  id: string;
  conversation_id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  status: 'queued' | 'accepted' | 'sent' | 'delivered' | 'failed' | 'undelivered';
  created_at: string;
  // Attachment count; media[] fills in once the backend finishes storing them
  // (num_media > media.length => render a loading placeholder).
  num_media: number;
  media: SmsMessageMedia[];
  operator_id?: string | null;
  operator_name?: string | null;
  sender_operator_id?: string | null;
  from_phone?: string | null;
  to_phone?: string | null;
  company_number?: string | null;
  origin?: string | null;
  classification?: string | null;
  provider_status?: string | null;
  error_code?: string | null;
  batch_id?: string | null;
  template_key?: string | null;
  is_batch?: boolean;
  reply_to_message_id?: string | null;
  retry_of_message_id?: string | null;
  status_updated_at?: string | null;
}

/** Result of POST /api/sms/media â€” a staged outbound image upload. */
export interface SmsMediaUpload {
  id: string;
  content_type: string;
  byte_size: number;
  filename: string | null;
}

export interface SmsListResponse {
  items: SmsConversation[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface SmsMessagesResponse {
  items: SmsMessage[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface SmsBatchRecipient {
  kind: 'agent' | 'prospect' | 'buyer';
  entity_id: string;
}

export interface SmsBatchRequest {
  template_key?: string;
  body?: string;
  recipients: SmsBatchRecipient[];
  /** Campaign lists this batch originates from â€” the backend stamps them as Texted. */
  list_ids?: string[];
}

export interface SmsBatchSkipped {
  entity_id: string;
  kind: string;
  reason: string;
}

export interface SmsBatchResult {
  queued_count: number;
  skipped_count: number;
  suppressed_count?: number;
  skipped: SmsBatchSkipped[];
  batch_id?: string | null;
}

export interface SmsUnreadCounts {
  total: number;
  by_kind: Record<SmsEntityKind, number>;
}

/**
 * Campaign template key â€” a stable slug stored on message_logs. Templates are
 * managed at runtime via /api/sms/templates (see SmsTemplate below), so this is
 * a plain string rather than a closed union. The seven canonical keys live in
 * lib/smsTemplates.ts as the pre-fetch fallback.
 */
export type SmsTemplateKey = string;

/**
 * Send a 1:1 SMS/MMS to an agent, prospect, or buyer.
 * POST /api/sms  {entity_kind, entity_id, body, media_ids}
 *
 * `mediaIds` attach images previously staged via apiUploadSmsMedia; the body
 * may be empty when at least one image is attached. Preserves the backend's
 * RFC 7807 detail (403 opted-out / 409 unavailable / 422 bad attachment).
 */
export async function apiSendSms(
  kind: SmsEntityKind,
  entityId: string,
  body: string,
  mediaIds: string[] = [],
): Promise<SmsMessage> {
  const response = await fetch(`${BASE_URL}/api/sms`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      entity_kind: kind,
      entity_id: entityId,
      body,
      ...(mediaIds.length > 0 ? { media_ids: mediaIds } : {}),
    }),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Failed to send text');
  }
  return response.json() as Promise<SmsMessage>;
}

/**
 * Stage an outbound image attachment (JPEG/PNG/GIF only, <= 5 MB).
 * POST /api/sms/media (multipart). The browser sets the Content-Type boundary.
 * Returns an id to pass back in apiSendSms's mediaIds.
 */
export async function apiUploadSmsMedia(file: File): Promise<SmsMediaUpload> {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`${BASE_URL}/api/sms/media`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Failed to upload image');
  }
  return response.json() as Promise<SmsMediaUpload>;
}

/**
 * Fetch a stored message attachment as a blob: object URL for <img> rendering.
 * GET /api/sms/media/{mediaId} with the Bearer token in the Authorization
 * header â€” never in the URL query string (P1-6: query-string tokens leak into
 * proxy/server logs and browser history).
 *
 * The caller MUST revoke the returned URL with URL.revokeObjectURL() when the
 * image unmounts (see useSmsMediaUrl, which owns that lifecycle).
 */
export async function apiGetSmsMediaBlobUrl(mediaId: string): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/sms/media/${encodeURIComponent(mediaId)}`, {
    headers: authHeaders(),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (!response.ok) {
    throw new APIError(`Failed to load image: ${response.status}`, response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/**
 * Queue a batch text (202 Accepted â€” sends run in the background).
 * POST /api/sms/batch  {template_key | body, recipients, list_ids?}
 *
 * `listIds` are the campaign lists the recipients came from; the backend
 * stamps them last_texted_at so the sidebars can show the "Texted" tag.
 */
export async function apiSendSmsBatch(
  templateKey: SmsTemplateKey | null,
  recipients: SmsBatchRecipient[],
  body?: string,
  listIds?: string[],
): Promise<SmsBatchResult> {
  const response = await fetch(`${BASE_URL}/api/sms/batch`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(templateKey ? { template_key: templateKey } : {}),
      ...(body ? { body } : {}),
      recipients,
      ...(listIds && listIds.length > 0 ? { list_ids: listIds } : {}),
    }),
  });
  if (!response.ok) {
    await handleProblemDetail(response, 'Failed to queue batch');
  }
  return response.json() as Promise<SmsBatchResult>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// COMMUNICATION ELIGIBILITY (central suppression / consent / DNC)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface CommunicationEligibilityInput {
  channel: 'email' | 'sms' | 'call';
  purpose?: 'promotional' | 'transactional' | 'internal';
  entity_type?: 'lead' | 'prospect' | 'agent' | 'buyer';
  entity_id?: string;
  email?: string;
  phone?: string;
  is_test?: boolean;
}

export interface CommunicationEligibilityResult {
  eligible: boolean;
  reason: string;
  /** Safe explanation (never contains contact PII). */
  message: string;
}

/**
 * Preflight eligibility check.
 * POST /api/communications/eligibility
 * The server re-checks eligibility again at actual dispatch; this is for
 * explaining why an action is unavailable in the UI.
 */
export async function apiCheckCommunicationEligibility(
  input: CommunicationEligibilityInput,
): Promise<CommunicationEligibilityResult> {
  return postWithProblemDetail<CommunicationEligibilityResult>(
    '/api/communications/eligibility',
    input,
    'Failed to check communication eligibility',
  );
}

/**
 * One campaign text template (mirrors backend/sms/schemas.py SmsTemplateItem).
 * Resolved per org: an org row shadows the global seed of the same key.
 */
export interface SmsTemplate {
  id: string;
  organization_id: string | null;
  template_key: SmsTemplateKey;
  label: string;
  audience: 'agent' | 'prospect' | 'buyer';
  body: string;
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SmsTemplateCreateInput {
  template_key: SmsTemplateKey;
  label: string;
  audience: 'agent' | 'prospect' | 'buyer';
  body: string;
}

export interface SmsTemplatePatch {
  label?: string;
  audience?: 'agent' | 'prospect' | 'buyer';
  body?: string;
  is_active?: boolean;
}

/**
 * List campaign text templates resolved for the caller's org.
 * GET /api/sms/templates â€” readable by any authenticated operator.
 */
export async function apiGetSmsTemplates(): Promise<SmsTemplate[]> {
  return unwrapItems<SmsTemplate>(await get('/api/sms/templates'));
}

/** Create a campaign text template (ADMIN only). POST /api/sms/templates */
export async function apiCreateSmsTemplate(body: SmsTemplateCreateInput): Promise<SmsTemplate> {
  return post<SmsTemplate>('/api/sms/templates', body);
}

/** Update a campaign text template (ADMIN only). PATCH /api/sms/templates/{key} */
export async function apiUpdateSmsTemplate(
  templateKey: string,
  body: SmsTemplatePatch,
): Promise<SmsTemplate> {
  return patch<SmsTemplate>(`/api/sms/templates/${encodeURIComponent(templateKey)}`, body);
}

/** Retire a campaign text template (ADMIN only, soft-delete). DELETE /api/sms/templates/{key} */
export async function apiDeleteSmsTemplate(templateKey: string): Promise<void> {
  return del(`/api/sms/templates/${encodeURIComponent(templateKey)}`);
}

/**
 * List SMS conversations for the Messages rail.
 * GET /api/sms/conversations?page=&per_page=&only_unread=&kind=
 *     &entity_kind=&entity_id=
 *
 * The rail lists conversations with an inbound reply, plus Facebook/Meta
 * ad-lead outreach (which surfaces before a reply). Pass BOTH entity_kind
 * AND entity_id to resolve one specific thread (the deep-link lookup),
 * which bypasses the rail rule entirely.
 */
export async function apiGetSmsConversations(params: {
  page?: number;
  per_page?: number;
  only_unread?: boolean;
  kind?: SmsEntityKind;
  entity_kind?: SmsEntityKind;
  entity_id?: string;
  inbox?: string;
}): Promise<SmsListResponse> {
  return get<SmsListResponse>(`/api/sms/conversations${toQuery(params)}`);
}

/**
 * Assign or clear conversation responsibility without touching relationship
 * ownership. PUT /api/sms/conversations/{id}/assignment
 */
export interface SmsConversationAssignment {
  id: string;
  assigned_operator_id: string | null;
  assigned_operator_name: string | null;
  assignment_source: string;
  conversation_assigned_manually: boolean;
}

export async function apiAssignSmsConversation(
  conversationId: string,
  operatorId: string | null,
): Promise<SmsConversationAssignment> {
  return putWithProblemDetail<SmsConversationAssignment>(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/assignment`,
    { operator_id: operatorId },
    'Failed to update conversation assignment.',
  );
}

/**
 * List messages in one thread (oldest first on the wire).
 * GET /api/sms/conversations/{conversationId}/messages?page=&per_page=
 */
export async function apiGetSmsMessages(
  conversationId: string,
  page?: number,
  perPage?: number,
): Promise<SmsMessagesResponse> {
  return get<SmsMessagesResponse>(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/messages${toQuery({
      page,
      per_page: perPage,
    })}`,
  );
}

/**
 * Mark one conversation read for the caller (explicit POST â€” navigation
 * alone never marks read).
 * POST /api/sms/conversations/{conversationId}/read
 */
export async function apiMarkSmsConversationRead(conversationId: string): Promise<void> {
  return postVoid(`/api/sms/conversations/${encodeURIComponent(conversationId)}/read`);
}

/**
 * Aggregate unread SMS counts for the nav dot and the rail.
 * GET /api/sms/unread-counts â€” no-store so the badge is never browser-cached.
 */
export async function apiGetSmsUnreadCounts(): Promise<SmsUnreadCounts> {
  return getNoStore<SmsUnreadCounts>('/api/sms/unread-counts');
}

// â”€â”€ Phase 2E Messages workspace / response workflows â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type SmsWorkspaceView =
  | 'needs_response'
  | 'mine'
  | 'unassigned'
  | 'awaiting'
  | 'scheduled'
  | 'overdue'
  | 'all'
  | 'unread'
  | 'unknown'
  | 'resolved'
  | 'dismissed'
  | 'restricted';

export type SmsResponseState = 'needs_response' | 'awaiting_reply' | 'resolved' | 'dismissed' | 'none';

export interface SmsWorkspaceConversation {
  id: string;
  organization_id?: string;
  entity_kind: SmsEntityKind;
  entity_id: string | null;
  contact_name: string | null;
  contact_phone: string;
  status: 'open' | 'closed';
  unread_count: number;
  last_message_at: string;
  last_message_body: string | null;
  last_message_direction: 'inbound' | 'outbound' | null;
  last_message_origin?: string | null;
  last_message_is_batch?: number | boolean | null;
  last_message_classification?: string | null;
  opted_out_at?: string | null;
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  assignment_source?: string;
  conversation_assigned_manually?: boolean;
  relationship_owner_operator_id?: string | null;
  relationship_owner_name?: string | null;
  response_state: SmsResponseState;
  has_open_obligation?: boolean;
  obligation_id?: string | null;
  due_at?: string | null;
  is_overdue: boolean;
  is_overdue_response?: boolean;
  has_overdue_commitment?: boolean;
  is_scheduled: boolean;
  is_restricted: boolean;
  is_unknown: boolean;
  cycle_started_at?: string | null;
  first_addressed_at?: string | null;
  resolved_at?: string | null;
  dismissed_at?: string | null;
  dismissal_reason?: string | null;
  resolution_reason?: string | null;
  resolution_channel?: string | null;
  reopened_count?: number;
  last_meaningful_at?: string | null;
  next_commitment_at?: string | null;
  next_commitment_type?: string | null;
  overdue_commitment_at?: string | null;
  latest_outbound_company_number?: string | null;
  latest_inbound_contact_phone?: string | null;
  preferred_reply_phone?: string | null;
  preferred_from_number?: string | null;
}

export interface SmsWorkspaceCounts {
  needs_response: number;
  mine: number;
  unassigned: number;
  awaiting: number;
  scheduled: number;
  overdue: number;
  all: number;
  unread: number;
  unknown: number;
  resolved: number;
  dismissed: number;
  restricted: number;
  badge: number;
  unread_messages: number;
  unread_conversations: number;
  overdue_total: number;
}

export interface SmsResponseSettings {
  organization_id: string;
  overdue_monitoring_enabled: boolean;
  timezone: string;
  business_days: number[];
  business_start_minutes: number;
  business_end_minutes: number;
  response_threshold_minutes: number;
  is_persisted?: boolean;
  updated_by_operator_id?: string | null;
  updated_at?: string | null;
}

export interface SmsWorkspaceListResponse {
  items: SmsWorkspaceConversation[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
  counts: SmsWorkspaceCounts;
  settings: SmsResponseSettings;
  workflow_enabled: boolean;
}

export interface SmsWorkspaceSummaryResponse {
  counts: SmsWorkspaceCounts;
  settings: SmsResponseSettings;
  workflow_enabled: boolean;
}

export interface SmsConversationContextResponse {
  conversation: SmsWorkspaceConversation;
  contact: {
    type: SmsEntityKind;
    id: string | null;
    name: string | null;
    phone: string | null;
    phones: Array<{ label: string; phone: string }>;
    relationship_status?: string | null;
    owner_operator_id?: string | null;
    owner_name?: string | null;
    property_address?: string | null;
    kanban_stage?: string | null;
    lead_source?: string | null;
    opportunity_summary?: string | null;
    [key: string]: unknown;
  };
  obligations: Record<string, unknown>[];
  obligation: Record<string, unknown> | null;
  commitments: Record<string, unknown>[];
  notes: Record<string, unknown>[];
  recent_calls: Record<string, unknown>[];
  permissions: {
    can_view: boolean;
    can_reply: boolean;
    can_assign: boolean;
    can_resolve: boolean;
    can_manage_identity: boolean;
  };
}

export async function apiGetSmsWorkspaceConversations(params: {
  view?: SmsWorkspaceView;
  q?: string;
  entity_kind?: SmsEntityKind;
  assignee_operator_id?: string;
  relationship_owner_operator_id?: string;
  unread_only?: boolean;
  unknown_only?: boolean;
  restricted_only?: boolean;
  response_state?: SmsResponseState;
  sort?: string;
  page?: number;
  per_page?: number;
}): Promise<SmsWorkspaceListResponse> {
  return getNoStore<SmsWorkspaceListResponse>(`/api/sms/workspace/conversations${toQuery(params)}`);
}

export async function apiGetSmsWorkspaceSummary(): Promise<SmsWorkspaceSummaryResponse> {
  return getNoStore<SmsWorkspaceSummaryResponse>('/api/sms/workspace/summary');
}

export async function apiGetSmsConversationContext(
  conversationId: string,
): Promise<SmsConversationContextResponse> {
  return get<SmsConversationContextResponse>(
    `/api/sms/workspace/conversations/${encodeURIComponent(conversationId)}/context`,
  );
}

export interface SmsConversationSendInput {
  body: string;
  media_ids?: string[];
  client_request_id: string;
  contact_phone?: string;
  reply_to_message_id?: string;
  retry_of_message_id?: string;
}

export async function apiSendSmsConversationMessage(
  conversationId: string,
  input: SmsConversationSendInput,
): Promise<SmsMessage> {
  return postWithProblemDetail<SmsMessage>(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/messages`,
    input,
    'Failed to send text',
  );
}

export async function apiResolveSmsObligation(
  conversationId: string,
  body: { reason: string; channel?: string; source_type?: string; source_id?: string; notes?: string },
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/obligation/resolve`,
    body,
    'Failed to address conversation',
  );
}

export async function apiDismissSmsObligation(
  conversationId: string,
  body: { reason: string; notes?: string; source_type?: string; source_id?: string },
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/obligation/dismiss`,
    body,
    'Failed to dismiss conversation',
  );
}

export async function apiReopenSmsObligation(
  conversationId: string,
  body: { reason?: string } = {},
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/obligation/reopen`,
    body,
    'Failed to reopen conversation',
  );
}

export async function apiLogSmsMeaningful(
  conversationId: string,
  notes?: string,
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/meaningful`,
    { notes },
    'Failed to log meaningful exchange',
  );
}

export async function apiScheduleSmsCommitment(
  conversationId: string,
  body: {
    commitment_type: 'follow_up' | 'callback' | 'appointment';
    scheduled_for: string;
    notes?: string;
    assigned_operator_id?: string;
    mark_addressed?: boolean;
    resolution_reason?: string;
  },
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/schedule`,
    body,
    'Failed to schedule follow-up',
  );
}

export async function apiGetSmsConversationNotes(
  conversationId: string,
): Promise<{ items: Record<string, unknown>[] }> {
  return get(`/api/sms/conversations/${encodeURIComponent(conversationId)}/notes`);
}

export async function apiAddSmsConversationNote(
  conversationId: string,
  body: string,
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/notes`,
    { body },
    'Failed to add internal note',
  );
}

export interface SmsContactSearchItem {
  entity_kind: 'prospect' | 'agent' | 'buyer';
  entity_id: string;
  name: string;
  subtitle: string;
  phone: string | null;
  phones: Array<{ label: string; phone: string }>;
  suggested?: boolean;
  existing_conversation_id?: string | null;
}

export interface SmsContactSearchResponse {
  items: SmsContactSearchItem[];
  total: number;
}

export async function apiSearchSmsContacts(params: {
  q?: string;
  kind?: 'prospect' | 'agent' | 'buyer' | 'lead';
  conversation_id?: string;
  limit?: number;
}): Promise<SmsContactSearchResponse> {
  return get<SmsContactSearchResponse>(`/api/sms/contacts/search${toQuery(params)}`);
}

export interface SmsContactEvidenceMessage {
  id: string;
  conversation_id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  created_at: string;
  operator_id?: string | null;
  sender_operator_id?: string | null;
  operator_name?: string | null;
  status?: string | null;
  classification?: string | null;
  origin?: string | null;
  from_phone?: string | null;
  to_phone?: string | null;
  company_number?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
}

export async function apiGetContactSmsEvidence(params: {
  contact_type?: string | null;
  contact_id?: string | null;
  phone_key?: string | null;
  limit?: number;
}): Promise<{ items: SmsContactEvidenceMessage[] }> {
  return get<{ items: SmsContactEvidenceMessage[] }>(
    `/api/sms/contact-messages${toQuery(params)}`,
  );
}

export async function apiAssociateSmsConversation(
  conversationId: string,
  body: {
    action: 'associate' | 'create';
    entity_kind?: 'prospect' | 'agent' | 'buyer';
    entity_id?: string;
    name?: string;
    address?: string;
    confirm_merge?: boolean;
    reason?: string;
  },
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/associate`,
    body,
    'Failed to update contact association',
  );
}

export async function apiDetachSmsConversation(
  conversationId: string,
  reason?: string,
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/detach`,
    { reason },
    'Failed to detach contact',
  );
}

export async function apiClassifySmsConversation(
  conversationId: string,
  body: { classification: 'spam' | 'wrong_number' | 'vendor' | 'unrelated'; notes?: string; clear?: boolean },
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/classify`,
    body,
    'Failed to classify conversation',
  );
}

export async function apiApplySmsDnc(
  conversationId: string,
  notes?: string,
): Promise<Record<string, unknown>> {
  return postWithProblemDetail(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/dnc`,
    { notes },
    'Failed to apply Do Not Contact',
  );
}

export async function apiRetrySmsMessage(
  conversationId: string,
  messageId: string,
  body: { client_request_id: string; contact_phone?: string },
): Promise<SmsMessage> {
  return postWithProblemDetail<SmsMessage>(
    `/api/sms/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/retry`,
    body,
    'Failed to retry message',
  );
}

export async function apiGetSmsResponseSettings(): Promise<SmsResponseSettings> {
  return get<SmsResponseSettings>('/api/sms/response-settings');
}

export async function apiUpdateSmsResponseSettings(
  body: Omit<SmsResponseSettings, 'organization_id' | 'is_persisted' | 'updated_by_operator_id' | 'updated_at'>,
): Promise<SmsResponseSettings> {
  return putWithProblemDetail<SmsResponseSettings>(
    '/api/sms/response-settings',
    body,
    'Failed to update response settings',
  );
}

/**
 * Buyer blast history (ADMIN only).
 * GET /api/buyers/blasts?page=&per_page=
 */
export async function apiGetBlastHistory(params?: { page?: number; per_page?: number }): Promise<BlastHistoryResponse> {
  return get<BlastHistoryResponse>(`/api/buyers/blasts${toQuery(params ?? {})}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// NOTIFICATIONS â€” bell feed + two-tier preferences (Settings â†’ Notifications)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Tier vocabulary â€” mirrors the backend NOTIFICATION_CATALOG (two-tier model):
 * mandatory events are controlled organization-wide by admins only; optional
 * events are controlled per-operator.
 */
export type NotificationTier = 'mandatory' | 'optional';

/** One feed row returned by GET /api/notifications. */
export interface AppNotification {
  id: string;
  event_type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: AppNotification[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface NotificationUnreadCount {
  unread_count: number;
}

/** One toggle row for the Settings â†’ Notifications panel. */
export interface NotificationPreferenceItem {
  event_type: string;
  tier: NotificationTier;
  label: string;
  description: string;
  enabled: boolean;
}

export interface NotificationPreferencesResponse {
  items: NotificationPreferenceItem[];
}

/**
 * The current operator's notification feed, unread first (bell dropdown).
 * GET /api/notifications?page=&per_page=
 */
export async function apiGetNotifications(page = 1, perPage = 20): Promise<NotificationListResponse> {
  return get<NotificationListResponse>(`/api/notifications${toQuery({ page, per_page: perPage })}`);
}

/**
 * Unread badge count for the bell icon.
 * GET /api/notifications/unread-count
 */
export async function apiGetUnreadNotificationCount(): Promise<NotificationUnreadCount> {
  return getNoStore<NotificationUnreadCount>('/api/notifications/unread-count');
}

/**
 * Mark one notification read (the recipient may only mark their own).
 * POST /api/notifications/{notificationId}/read
 */
export async function apiMarkNotificationRead(notificationId: string): Promise<AppNotification> {
  return post<AppNotification>(`/api/notifications/${encodeURIComponent(notificationId)}/read`);
}

/**
 * Mark every unread notification read; returns the count updated.
 * POST /api/notifications/read-all
 */
export async function apiMarkAllNotificationsRead(): Promise<NotificationUnreadCount> {
  return post<NotificationUnreadCount>('/api/notifications/read-all');
}

/**
 * Full event catalog with effective enabled state: mandatory items reflect
 * the org-wide admin switch; optional items reflect the caller's own toggle.
 * GET /api/notifications/preferences
 */
export async function apiGetNotificationPreferences(): Promise<NotificationPreferenceItem[]> {
  const data = await get<NotificationPreferencesResponse>('/api/notifications/preferences');
  return data.items ?? [];
}

/**
 * Toggle one OPTIONAL-tier event for the caller.
 * PATCH /api/notifications/preferences { event_type, enabled }
 */
export async function apiUpdateNotificationPreference(eventType: string, enabled: boolean): Promise<NotificationPreferenceItem> {
  return patch<NotificationPreferenceItem>('/api/notifications/preferences', { event_type: eventType, enabled });
}

/**
 * Mandatory-tier org-wide switches (ADMIN only).
 * GET /api/notifications/preferences/org
 */
export async function apiGetOrgNotificationPreferences(): Promise<NotificationPreferenceItem[]> {
  const data = await get<NotificationPreferencesResponse>('/api/notifications/preferences/org');
  return data.items ?? [];
}

/**
 * Toggle one MANDATORY-tier event organization-wide (ADMIN only).
 * PATCH /api/notifications/preferences/org { event_type, enabled }
 */
export async function apiUpdateOrgNotificationPreference(eventType: string, enabled: boolean): Promise<NotificationPreferenceItem> {
  return patch<NotificationPreferenceItem>('/api/notifications/preferences/org', { event_type: eventType, enabled });
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// MARKETING (admin-only; broadcast fliers to buyers, offers to agents)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * List marketing entries (admin-only, org-scoped).
 * GET /api/marketing/entries
 */
export async function apiGetMarketingEntries(params: {
  kind?: string;
  status?: string;
  search?: string;
  page?: number;
  per_page?: number;
} = {}): Promise<MarketingEntryListResponse> {
  return get<MarketingEntryListResponse>(`/api/marketing/entries${toQuery(params)}`);
}

/**
 * Create a marketing entry.
 * POST /api/marketing/entries
 */
export async function apiCreateMarketingEntry(payload: MarketingEntryPayload): Promise<MarketingEntry> {
  return post<MarketingEntry>('/api/marketing/entries', payload);
}

/**
 * Partial-update a marketing entry.
 * PATCH /api/marketing/entries/{id}
 */
export async function apiUpdateMarketingEntry(
  entryId: string,
  payload: Partial<MarketingEntryPayload>,
): Promise<MarketingEntry> {
  return patch<MarketingEntry>(`/api/marketing/entries/${encodeURIComponent(entryId)}`, payload);
}

/**
 * Soft-delete a marketing entry.
 * DELETE /api/marketing/entries/{id}
 */
export async function apiDeleteMarketingEntry(entryId: string): Promise<void> {
  return del(`/api/marketing/entries/${encodeURIComponent(entryId)}`);
}

/**
 * Upload the entry's PDF (flier or offer). Multipart POST â€” the browser sets
 * the Content-Type boundary, so no manual Content-Type header is sent.
 * POST /api/marketing/entries/{id}/document
 */
export async function apiUploadMarketingDocument(entryId: string, file: File): Promise<MarketingEntry> {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`${BASE_URL}/api/marketing/entries/${encodeURIComponent(entryId)}/document`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  return handleResponse<MarketingEntry>(response);
}

/**
 * Fetch an entry's uploaded PDF as a blob: object URL (authenticated).
 * GET /api/marketing/entries/{id}/document
 *
 * The caller MUST revoke the returned URL with URL.revokeObjectURL() once the
 * viewer has loaded it. Returns null when no document is attached (404).
 */
export async function apiGetMarketingDocumentUrl(entryId: string): Promise<string | null> {
  const response = await fetch(`${BASE_URL}/api/marketing/entries/${encodeURIComponent(entryId)}/document`, {
    headers: authHeaders(),
  });
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new APIError(`Failed to load document: ${response.status}`, response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/**
 * Versioned generated-contract documents on a marketing entry (agent offers).
 * GET /api/marketing/entries/{id}/documents
 */
export async function apiGetMarketingEntryDocuments(
  entryId: string,
): Promise<MarketingEntryDocumentListResponse> {
  return get<MarketingEntryDocumentListResponse>(
    `/api/marketing/entries/${encodeURIComponent(entryId)}/documents`,
  );
}

/**
 * Generate (and version) one draft contract PDF per selected listing.
 * POST /api/marketing/entries/{id}/documents/generate â€” 201.
 */
export async function apiGenerateMarketingEntryDocuments(
  entryId: string,
  payload: MarketingContractGeneratePayload,
): Promise<MarketingEntryDocumentListResponse> {
  return post<MarketingEntryDocumentListResponse>(
    `/api/marketing/entries/${encodeURIComponent(entryId)}/documents/generate`,
    payload,
  );
}

/**
 * Revert a listing's current version to a previously generated one.
 * POST /api/marketing/entries/{id}/documents/{documentId}/revert
 */
export async function apiRevertMarketingEntryDocument(
  entryId: string,
  documentId: string,
): Promise<MarketingEntryDocumentListResponse> {
  return post<MarketingEntryDocumentListResponse>(
    `/api/marketing/entries/${encodeURIComponent(entryId)}/documents/${encodeURIComponent(documentId)}/revert`,
    {},
  );
}

export interface MarketingEnvelopeSendPayload {
  seller_name: string;
  seller_email: string;
  require_agent_signature?: boolean;
}

export interface MarketingEnvelopeSendResponse {
  status: string;
  entry_id: string;
  marketing_document_id: string;
  document_id: string;
  mock: boolean;
  contract_type: string | null;
}

/**
 * Send an official Documenso envelope for one generated marketing contract.
 * The server replays the contract's stored price, deal terms and
 * contract-language modifiers, so the envelope matches the draft.
 * POST /api/marketing/entries/{id}/documents/{documentId}/send-envelope
 */
export async function apiSendMarketingContractEnvelope(
  entryId: string,
  documentId: string,
  payload: MarketingEnvelopeSendPayload,
): Promise<MarketingEnvelopeSendResponse> {
  return post<MarketingEnvelopeSendResponse>(
    `/api/marketing/entries/${encodeURIComponent(entryId)}/documents/${encodeURIComponent(documentId)}/send-envelope`,
    payload,
  );
}

/**
 * Fetch one generated contract PDF as a blob: object URL (authenticated).
 * GET /api/marketing/entries/{id}/documents/{documentId}/pdf
 *
 * The caller MUST revoke the returned URL with URL.revokeObjectURL() once the
 * viewer has loaded it. Returns null when the document does not exist (404).
 */
export async function apiGetMarketingEntryDocumentUrl(
  entryId: string,
  documentId: string,
): Promise<string | null> {
  const response = await fetch(
    `${BASE_URL}/api/marketing/entries/${encodeURIComponent(entryId)}/documents/${encodeURIComponent(documentId)}/pdf`,
    { headers: authHeaders() },
  );
  if (response.status === 401) {
    await handleProblemDetail(response);
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new APIError(`Failed to load document: ${response.status}`, response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/**
 * Candidate recipients for a buyer broadcast (matched buyers + coverage).
 * GET /api/marketing/entries/{id}/recipients
 */
export async function apiGetMarketingRecipients(entryId: string): Promise<MarketingRecipientsResponse> {
  return get<MarketingRecipientsResponse>(`/api/marketing/entries/${encodeURIComponent(entryId)}/recipients`);
}

/**
 * Active broadcast markets with buyer coverage â€” the "markets to farm" view.
 * GET /api/marketing/markets
 */
export async function apiGetMarketsToSource(): Promise<MarketsToSourceResponse> {
  return get<MarketsToSourceResponse>('/api/marketing/markets');
}

/**
 * Trigger a send (buyer flier or agent offer). 202 Accepted.
 * `buyer_ids` selects specific buyers; omit to bulk-send to all matching.
 * POST /api/marketing/entries/{id}/send
 */
export async function apiSendMarketingEntry(
  entryId: string,
  audience: 'buyer' | 'agent',
  buyerIds?: string[] | null,
  documentIds?: string[] | null,
): Promise<MarketingSendResult> {
  return post<MarketingSendResult>(`/api/marketing/entries/${encodeURIComponent(entryId)}/send`, {
    audience,
    buyer_ids: buyerIds ?? null,
    document_ids: documentIds ?? null,
  });
}

/**
 * Send a single TEST email to one address (never reaches real recipients).
 * POST /api/marketing/entries/{id}/send-test
 */
export async function apiSendMarketingTest(
  entryId: string,
  recipientEmail?: string | null,
): Promise<MarketingSendResult> {
  return post<MarketingSendResult>(
    `/api/marketing/entries/${encodeURIComponent(entryId)}/send-test`,
    { recipient_email: recipientEmail ?? null },
  );
}

/**
 * Marketing test-safety settings (test mode + default test recipients).
 * GET /api/marketing/settings
 */
export async function apiGetMarketingSettings(): Promise<MarketingSettings> {
  return get<MarketingSettings>('/api/marketing/settings');
}

/**
 * Marketing send log (admin-only, org-scoped), optionally scoped to one entry.
 * GET /api/marketing/sends
 */
export async function apiGetMarketingSends(params: {
  entry_id?: string;
  page?: number;
  per_page?: number;
} = {}): Promise<MarketingSendLogResponse> {
  return get<MarketingSendLogResponse>(`/api/marketing/sends${toQuery(params)}`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// MARKETING SUBSCRIPTION (PUBLIC â€” token-gated, no session; /unsubscribe page)
// The email's unsubscribe link lands on the CRM page, which calls these.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function _subscriptionQuery(email: string, token: string): string {
  return `?e=${encodeURIComponent(email)}&t=${encodeURIComponent(token)}`;
}

/**
 * Read-only subscription status for the public /unsubscribe page.
 * GET /api/marketing/subscription?e=&t=
 */
export async function apiGetMarketingSubscription(email: string, token: string): Promise<SubscriptionStatus> {
  return get<SubscriptionStatus>(`/api/marketing/subscription${_subscriptionQuery(email, token)}`);
}

/**
 * Record an unsubscribe (public).
 * POST /api/marketing/unsubscribe?e=&t=
 */
export async function apiUnsubscribeMarketing(email: string, token: string): Promise<SubscriptionStatus> {
  return post<SubscriptionStatus>(`/api/marketing/unsubscribe${_subscriptionQuery(email, token)}`, {});
}

/**
 * Record a resubscribe (public).
 * POST /api/marketing/resubscribe?e=&t=
 */
export async function apiResubscribeMarketing(email: string, token: string): Promise<SubscriptionStatus> {
  return post<SubscriptionStatus>(`/api/marketing/resubscribe${_subscriptionQuery(email, token)}`, {});
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DBA ACADEMY (/api/training) â€” employee + administration
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function apiGetAcademyHome(): Promise<AcademyHome> {
  return get<AcademyHome>('/api/training/me');
}

export async function apiGetAcademyProgram(programId: string): Promise<AcademyProgramDetail> {
  return get<AcademyProgramDetail>(`/api/training/programs/${encodeURIComponent(programId)}`);
}

export async function apiGetAcademyLesson(lessonId: string): Promise<AcademyLessonDetail> {
  return get<AcademyLessonDetail>(`/api/training/lessons/${encodeURIComponent(lessonId)}`);
}

export async function apiStartAcademyLesson(lessonId: string): Promise<{
  lesson_id: string;
  started: boolean;
  completion: AcademyLessonDetail['completion'];
  is_completed: boolean;
}> {
  return post(`/api/training/lessons/${encodeURIComponent(lessonId)}/start`, {});
}

export async function apiAcknowledgeAcademyLesson(
  lessonId: string,
  acknowledged = true,
): Promise<{
  lesson_id: string;
  is_completed: boolean;
  completed_at: string;
  training_status: AcademyHome;
}> {
  return post(`/api/training/lessons/${encodeURIComponent(lessonId)}/complete`, { acknowledged });
}

export async function apiSubmitAcademyQuiz(
  lessonId: string,
  answers: Array<{ question_id: string; selected_option_ids: string[] }>,
): Promise<AcademyQuizSubmitResult> {
  return post(`/api/training/lessons/${encodeURIComponent(lessonId)}/quiz/attempts`, { answers });
}

export async function apiGetAcademyWorkspace(lessonId: string): Promise<AcademyPracticalWorkspace> {
  return get<AcademyPracticalWorkspace>(
    `/api/training/lessons/${encodeURIComponent(lessonId)}/workspace`,
  );
}

export async function apiSubmitAcademyAction(
  lessonId: string,
  actionKey: string,
  payload: Record<string, unknown>,
): Promise<AcademyPracticalActionResult> {
  return post(`/api/training/lessons/${encodeURIComponent(lessonId)}/actions`, {
    action_key: actionKey,
    payload,
  });
}

export async function apiResetAcademyWorkspace(lessonId: string): Promise<{
  workspace: AcademyPracticalWorkspace;
  reset: boolean;
  feedback: string;
}> {
  return post(`/api/training/lessons/${encodeURIComponent(lessonId)}/reset`, {});
}

export async function apiSubmitAcademyAssessment(lessonId: string): Promise<AcademyAssessmentResult> {
  return post(`/api/training/lessons/${encodeURIComponent(lessonId)}/assessment/submit`, {});
}

// Academy administration (ADMIN only)

export async function apiGetAcademyAdminPrograms(includeArchived = true): Promise<AcademyAdminProgram[]> {
  return get<AcademyAdminProgram[]>(
    `/api/training/admin/programs?include_archived=${includeArchived ? 'true' : 'false'}`,
  );
}

export async function apiCreateAcademyProgram(payload: {
  title: string;
  description?: string;
  display_order?: number;
  is_published?: boolean;
  is_ready_for_qualification?: boolean;
}): Promise<AcademyAdminProgram> {
  return postWithProblemDetail<AcademyAdminProgram>(
    '/api/training/admin/programs',
    payload,
    'Failed to create training program',
  );
}

export async function apiUpdateAcademyProgram(
  programId: string,
  payload: {
    title?: string;
    description?: string;
    display_order?: number;
    is_published?: boolean;
    is_archived?: boolean;
    is_ready_for_qualification?: boolean;
  },
): Promise<AcademyAdminProgram> {
  return patchWithProblemDetail<AcademyAdminProgram>(
    `/api/training/admin/programs/${encodeURIComponent(programId)}`,
    payload,
    'Failed to update training program',
  );
}

export async function apiReorderAcademyPrograms(ids: string[]): Promise<AcademyAdminProgram[]> {
  return post<AcademyAdminProgram[]>('/api/training/admin/programs/reorder', { ids });
}

export async function apiCreateAcademyUnit(payload: {
  program_id: string;
  title: string;
  description?: string;
  display_order?: number;
  completion_requirement?: string;
  is_published?: boolean;
}): Promise<AcademyAdminUnit> {
  return post<AcademyAdminUnit>('/api/training/admin/units', payload);
}

export async function apiUpdateAcademyUnit(
  unitId: string,
  payload: {
    title?: string;
    description?: string;
    display_order?: number;
    completion_requirement?: string;
    is_published?: boolean;
    is_archived?: boolean;
  },
): Promise<AcademyAdminUnit> {
  return patch<AcademyAdminUnit>(`/api/training/admin/units/${encodeURIComponent(unitId)}`, payload);
}

export async function apiReorderAcademyUnits(ids: string[]): Promise<AcademyAdminUnit[]> {
  return post<AcademyAdminUnit[]>('/api/training/admin/units/reorder', { ids });
}

export interface AcademyLessonAdminPayload {
  unit_id?: string;
  title?: string;
  description?: string;
  display_order?: number;
  lesson_type?: string;
  content?: unknown;
  completion_requirement?: string | null;
  passing_score?: number | null;
  prerequisite_lesson_id?: string | null;
  requirement_type?: 'qualification' | 'continuing_education' | 'optional';
  deadline_mode?: 'none' | 'fixed' | 'relative';
  deadline_date?: string | null;
  deadline_days?: number | null;
  assign_to_future_enrollees?: boolean;
  assign_to_current_enrollees?: boolean;
  is_published?: boolean;
  is_archived?: boolean;
  estimated_minutes?: number | null;
}

export async function apiCreateAcademyLesson(
  payload: AcademyLessonAdminPayload & { unit_id: string; title: string },
): Promise<AcademyAdminLesson> {
  return postWithProblemDetail<AcademyAdminLesson>(
    '/api/training/admin/lessons',
    payload,
    'Failed to create lesson',
  );
}

export async function apiUpdateAcademyLesson(
  lessonId: string,
  payload: AcademyLessonAdminPayload,
): Promise<AcademyAdminLesson> {
  return patchWithProblemDetail<AcademyAdminLesson>(
    `/api/training/admin/lessons/${encodeURIComponent(lessonId)}`,
    payload,
    'Failed to update lesson',
  );
}

export async function apiGetAcademyLessonPublishImpact(
  lessonId: string,
): Promise<AcademyPublishImpact> {
  return get<AcademyPublishImpact>(
    `/api/training/admin/lessons/${encodeURIComponent(lessonId)}/publish-impact`,
  );
}

export async function apiReorderAcademyLessons(ids: string[]): Promise<AcademyAdminLesson[]> {
  return post<AcademyAdminLesson[]>('/api/training/admin/lessons/reorder', { ids });
}

export interface AcademyQuizConfigPayload {
  passing_score: number;
  instructions: string;
  questions: Array<{
    question_type: 'multiple_choice' | 'multiple_selection' | 'true_false';
    prompt: string;
    explanation: string;
    display_order: number;
    points: number;
    options: Array<{ label: string; is_correct: boolean; display_order: number }>;
  }>;
}

export async function apiSetAcademyQuiz(
  lessonId: string,
  payload: AcademyQuizConfigPayload,
): Promise<AcademyAdminLesson> {
  return putWithProblemDetail<AcademyAdminLesson>(
    `/api/training/admin/lessons/${encodeURIComponent(lessonId)}/quiz`,
    payload,
    'Failed to save quiz',
  );
}

export async function apiGetAcademyAdminActions(): Promise<AcademyActionCatalog> {
  return get<AcademyActionCatalog>('/api/training/admin/actions');
}

export async function apiGetAcademyAdminEmployees(): Promise<AcademyEmployeeTrainingRow[]> {
  return get<AcademyEmployeeTrainingRow[]>('/api/training/admin/employees');
}

export async function apiGetAcademyAdminEmployee(employeeId: string): Promise<AcademyEmployeeDetail> {
  return get<AcademyEmployeeDetail>(
    `/api/training/admin/employees/${encodeURIComponent(employeeId)}`,
  );
}

export async function apiSetAcademyEmployeePrograms(
  employeeId: string,
  payload: { program_ids: string[]; training_required?: boolean },
): Promise<AcademyEmployeeDetail> {
  return putWithProblemDetail<AcademyEmployeeDetail>(
    `/api/training/admin/employees/${encodeURIComponent(employeeId)}/programs`,
    payload,
    'Failed to update training assignments',
  );
}

export async function apiRequireAcademyRequalification(
  employeeId: string,
  note?: string,
  confirm = true,
): Promise<AcademyEmployeeDetail> {
  return postWithProblemDetail<AcademyEmployeeDetail>(
    `/api/training/admin/employees/${encodeURIComponent(employeeId)}/require-requalification`,
    { confirm, ...(note ? { note } : {}) },
    'Failed to require requalification',
  );
}

export async function apiAssignAcademyCELesson(
  employeeId: string,
  payload: { lesson_id: string } & AcademyDeadlinePayload,
): Promise<AcademyEmployeeDetail> {
  return postWithProblemDetail<AcademyEmployeeDetail>(
    `/api/training/admin/employees/${encodeURIComponent(employeeId)}/assignments`,
    payload,
    'Failed to assign continuing education lesson',
  );
}

export async function apiUpdateAcademyAssignmentDeadline(
  employeeId: string,
  assignmentId: string,
  payload: AcademyDeadlinePayload,
): Promise<AcademyEmployeeDetail> {
  return patchWithProblemDetail<AcademyEmployeeDetail>(
    `/api/training/admin/employees/${encodeURIComponent(employeeId)}/assignments/${encodeURIComponent(assignmentId)}`,
    payload,
    'Failed to update continuing education deadline',
  );
}

// Read-only administrator preview mode (reuses student-facing payload shapes)

export async function apiGetAcademyPreviewProgram(
  programId: string,
): Promise<AcademyProgramDetail> {
  return get<AcademyProgramDetail>(
    `/api/training/admin/programs/${encodeURIComponent(programId)}/preview`,
  );
}

export async function apiGetAcademyPreviewLesson(
  lessonId: string,
): Promise<AcademyLessonDetail> {
  return get<AcademyLessonDetail>(
    `/api/training/admin/lessons/${encodeURIComponent(lessonId)}/preview`,
  );
}

export async function apiGetAcademyPreviewWorkspace(
  lessonId: string,
): Promise<AcademyPracticalWorkspace> {
  return get<AcademyPracticalWorkspace>(
    `/api/training/admin/lessons/${encodeURIComponent(lessonId)}/preview/workspace`,
  );
}

// â”€â”€ Phase 3 inventory / work queue configuration â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface Phase3Config {
  inventory_allocation_enabled: boolean;
  work_queues_enabled: boolean;
  continuous_allocation_enabled: boolean;
  continuous_allocation_available: boolean;
  continuous_allocation_batch_size: number;
  allocation_cap: number;
  retry_interval_minutes: number;
  no_contact_attempt_cap: number;
}

export interface Phase3ConfigEnvelope {
  flags: Record<string, boolean>;
  config: Phase3Config;
}

export async function apiGetInventoryConfig(): Promise<Phase3ConfigEnvelope> {
  return get<Phase3ConfigEnvelope>('/api/inventory/config');
}

// â”€â”€ Phase 3 shared inventory / allocation / Needs Review â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type InventoryDomain = 'agent' | 'buyer' | 'lead';

export interface InventoryCounts {
  unique_total: number;
  available: number;
  unallocated_blocked: number;
  assigned_unworked_ready: number;
  assigned_unworked_blocked: number;
  assigned_worked: number;
  worked_unowned: number;
  needs_review: number;
  established_relationships: number;
  disqualified: number;
  restricted: number;
}

export interface InventoryCampaign {
  id: string;
  organization_id?: string | null;
  name: string;
  domain: InventoryDomain;
  list_type: string;
  campaign_role: string;
  source_channel?: string | null;
  market_city?: string | null;
  market_state?: string | null;
  is_directory: boolean;
  is_system: boolean;
  shared_allocation_enabled: boolean;
  archived_at?: string | null;
  deleted_at?: string | null;
  created_at?: string | null;
  counts: InventoryCounts;
}

export interface InventoryCampaignListResponse {
  items: InventoryCampaign[];
  total: number;
}

export interface InventoryContactRow {
  id: string;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
  status?: string | null;
  acquisition_source?: string | null;
  acquisition_method?: string | null;
  owner_operator_id?: string | null;
  owner_username?: string | null;
  owner_name?: string | null;
  original_campaign_list_id?: string | null;
  created_at?: string | null;
  first_outreach_completed_at?: string | null;
  last_completed_outcome?: string | null;
  no_contact_attempt_count: number;
  inventory_state?: string | null;
  exclusion_reason?: string | null;
}

export interface InventoryContactListResponse {
  campaign: InventoryCampaign;
  view: string;
  items: InventoryContactRow[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface AllocationResponse {
  batch_id: string;
  domain: InventoryDomain;
  campaign_id: string;
  requested_count: number;
  allocated_count: number;
  status: string;
  contact_ids: string[];
  remaining_eligible: number;
  cap: number;
  active_unworked_before: number;
  cap_limited: boolean;
  cap_override_applied: boolean;
  idempotent_replay: boolean;
}

export interface BalancedAllocationResponse {
  requested_count: number;
  allocated_count: number;
  batches: AllocationResponse[];
  targets: string[];
}

export interface PersonalAllocationCapacity {
  domain: InventoryDomain;
  operator_id: string;
  cap: number;
  active_unworked: number;
  remaining_capacity: number;
}

export async function apiGetInventoryCapacity(domain: InventoryDomain): Promise<PersonalAllocationCapacity> {
  return get(`/api/inventory/capacity?domain=${encodeURIComponent(domain)}`);
}

export async function apiListInventoryCampaigns(
  domain: InventoryDomain,
  includeArchived = false,
): Promise<InventoryCampaignListResponse> {
  return get<InventoryCampaignListResponse>(
    `/api/inventory/campaigns?domain=${encodeURIComponent(domain)}&include_archived=${includeArchived ? 'true' : 'false'}`,
  );
}

export async function apiListInventoryCampaignContacts(
  campaignId: string,
  domain: InventoryDomain,
  view: string,
  opts: { page?: number; per_page?: number; market?: string; source?: string } = {},
): Promise<InventoryContactListResponse> {
  const params = toQuery({
    domain,
    view,
    page: opts.page,
    per_page: opts.per_page,
    market: opts.market,
    source: opts.source,
  });
  return get<InventoryContactListResponse>(
    `/api/inventory/campaigns/${encodeURIComponent(campaignId)}/contacts${params}`,
  );
}

export async function apiAllocateInventory(data: {
  domain: InventoryDomain;
  campaign_id: string;
  count: number;
  entity_id?: string;
  entity_ids?: string[];
  target_operator_id?: string;
  target_operator_ids?: string[];
  filters?: Record<string, unknown>;
  idempotency_key?: string;
  cap_override?: number;
  override_reason?: string;
  continuous?: boolean;
}): Promise<AllocationResponse | BalancedAllocationResponse> {
  return postWithProblemDetail<AllocationResponse | BalancedAllocationResponse>(
    '/api/inventory/allocations',
    data,
    'Could not allocate contacts.',
  );
}

export async function apiReturnUntouched(
  data: { domain: InventoryDomain; entity_ids: string[]; reason?: string },
): Promise<{ returned_count: number; skipped: { entity_id: string; reason: string }[] }> {
  return postWithProblemDetail(
    '/api/inventory/allocations/return',
    data,
    'Could not return contacts to shared inventory.',
  );
}

export async function apiArchiveInventoryCampaign(
  campaignId: string,
  domain: InventoryDomain,
  reason?: string,
): Promise<InventoryCampaign> {
  return postWithProblemDetail<InventoryCampaign>(
    `/api/inventory/campaigns/${encodeURIComponent(campaignId)}/archive?domain=${encodeURIComponent(domain)}`,
    { reason },
    'Could not archive campaign.',
  );
}

export async function apiRestoreInventoryCampaign(
  campaignId: string,
  domain: InventoryDomain,
): Promise<InventoryCampaign> {
  return postWithProblemDetail<InventoryCampaign>(
    `/api/inventory/campaigns/${encodeURIComponent(campaignId)}/restore?domain=${encodeURIComponent(domain)}`,
    undefined,
    'Could not restore campaign.',
  );
}

export async function apiListInventoryReview(
  domain: InventoryDomain,
  page = 1,
  perPage = 50,
): Promise<{ items: InventoryContactRow[]; total: number; page: number; per_page: number; pages: number }> {
  return get(`/api/inventory/review?domain=${encodeURIComponent(domain)}&page=${page}&per_page=${perPage}`);
}

export interface InventoryRepresentative {
  id: string;
  username: string;
  name: string;
  role: string;
  agent_access: boolean;
  buyer_access: boolean;
  lead_access: boolean;
}

export async function apiListInventoryRepresentatives(): Promise<{ items: InventoryRepresentative[]; total: number }> {
  return get('/api/inventory/representatives');
}

export interface WorkloadRow {
  operator_id: string;
  username: string;
  name: string;
  role: string;
  is_active: boolean;
  work_queue: number;
  blocked: number;
  assigned_worked: number;
  established_relationships: number;
  disqualified: number;
  restricted: number;
  other_owned: number;
  total_owned: number;
  oldest_unworked_allocated_at?: string | null;
  oldest_unworked_age_days?: number | null;
  last_activity_at?: string | null;
}

export async function apiGetInventoryWorkload(
  domain: InventoryDomain,
  includeInactive = true,
): Promise<{ domain: InventoryDomain; items: WorkloadRow[]; total: number; totals: Record<string, number> }> {
  return get(`/api/inventory/workload?domain=${encodeURIComponent(domain)}&include_inactive=${includeInactive}`);
}

export async function apiGetInventoryWorkloadContacts(
  domain: InventoryDomain,
  operatorId: string,
  bucket: string,
  search?: string,
): Promise<{ domain: InventoryDomain; operator_id: string; bucket: string; items: WorkItem[]; total: number }> {
  const params = toQuery({ domain, operator_id: operatorId, bucket, search });
  return get(`/api/inventory/workload/contacts${params}`);
}

export interface InventoryAttribution {
  domain: InventoryDomain;
  inventory: Record<string, number>;
  imports: { rows_received: number; unique_created: number; matched_existing: number; duplicates: number; invalid: number };
  allocations: Record<string, number>;
  outcomes: {
    attempts: number;
    contacts_attempted: number;
    contacts_with_human_outcome: number;
    contact_rate: number;
    meaningful_interactions: number;
    outreach_completed: number;
    median_hours_allocation_to_first_outreach: number | null;
  };
  by_representative: Array<Record<string, number | string | null>>;
  by_source: Array<{ source: string; contacts: number; available: number; assigned: number; worked: number; relationships: number }>;
}

export async function apiGetInventoryAttribution(domain: InventoryDomain): Promise<InventoryAttribution> {
  return get(`/api/inventory/attribution?domain=${encodeURIComponent(domain)}`);
}

export async function apiGetInventoryAttention(
  domain: InventoryDomain,
): Promise<{ domain: InventoryDomain; items: InventoryContactRow[]; total: number }> {
  return get(`/api/inventory/attention?domain=${encodeURIComponent(domain)}`);
}

export async function apiReassignInventory(data: {
  domain: InventoryDomain;
  entity_ids: string[];
  target_operator_id: string;
  transfer_commitments?: boolean;
  reason?: string;
}): Promise<{
  reassigned_count: number;
  skipped: { entity_id: string; reason: string }[];
  transferred: { events: number; callbacks: number; conversations: number };
}> {
  return postWithProblemDetail('/api/inventory/allocations/reassign', data, 'Could not reassign contacts.');
}

export async function apiReturnUntouchedForOperator(data: {
  operator_id: string;
  domain?: InventoryDomain;
  reason?: string;
}): Promise<{ returned_count: number; skipped: { entity_id: string; reason: string }[] }> {
  return postWithProblemDetail(
    '/api/inventory/allocations/return-for-operator',
    data,
    'Could not return untouched allocations.',
  );
}

export async function apiResolveInventoryReview(data: {
  domain: InventoryDomain;
  entity_ids: string[];
  action: 'assign' | 'not_inventory';
  target_operator_id?: string;
  reason?: string;
}): Promise<{ resolved_count: number; skipped: { entity_id: string; reason: string }[] }> {
  return postWithProblemDetail('/api/inventory/review/resolve', data, 'Could not resolve review items.');
}

// â”€â”€ Phase 3 personal work queues â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface WorkSummary {
  domain: InventoryDomain;
  operator_id: string;
  operator_name?: string | null;
  labels: Record<string, string>;
  dialer_queues: Record<string, string>;
  counts: {
    work_queue: number;
    blocked: number;
    no_answer: number;
    call_again: number;
    needs_followup: number;
    parked: number;
    not_interested: number;
    followups_due: number;
    overdue: number;
    check_in_due: number;
    relationships: { nurture: number; active: number; dormant: number };
    unworked_assigned: number;
    work_queue_ready: number;
    no_answer_ready: number;
    call_again_ready: number;
  };
  retry_interval_minutes: number;
  attempt_cap: number;
}

export interface WorkItem extends InventoryContactRow {
  allocated_at?: string | null;
  last_attempt_at?: string | null;
  manual_call_again_at?: string | null;
  parked_at?: string | null;
  parked_note?: string | null;
  parked_follow_up_at?: string | null;
  queue: string;
  queue_label: string;
  available_to_dial: boolean;
  dialer_key?: string | null;
  commitment_label?: string | null;
  commitment_type?: string | null;
  commitment_due_at?: string | null;
  commitment_action_url?: string | null;
}

export interface WorkListResponse {
  domain: InventoryDomain;
  operator_id: string;
  queue: string;
  queue_label: string;
  dialer_queue_key?: string | null;
  items: WorkItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export async function apiGetWorkSummary(
  domain: InventoryDomain,
  operatorId?: string,
): Promise<WorkSummary> {
  const params = toQuery({ domain, operator_id: operatorId });
  return get<WorkSummary>(`/api/work/summary${params}`);
}

export async function apiGetWorkItems(
  domain: InventoryDomain,
  queue: string,
  opts: {
    page?: number;
    per_page?: number;
    operator_id?: string;
    search?: string;
    market?: string;
    campaign_id?: string;
    source?: string;
    method?: string;
    status?: string;
    outcome?: string;
    readiness?: string;
    sort?: string;
    direction?: string;
  } = {},
): Promise<WorkListResponse> {
  const params = toQuery({
    domain, queue, page: opts.page, per_page: opts.per_page,
    operator_id: opts.operator_id, search: opts.search, market: opts.market,
    campaign_id: opts.campaign_id, source: opts.source, method: opts.method,
    status: opts.status, outcome: opts.outcome, readiness: opts.readiness,
    sort: opts.sort, direction: opts.direction,
  });
  return get<WorkListResponse>(`/api/work/items${params}`);
}

export async function apiMarkWorkCallAgain(domain: InventoryDomain, entityId: string): Promise<void> {
  await postWithProblemDetail(
    `/api/work/contacts/${domain}/${encodeURIComponent(entityId)}/call-again`,
    undefined,
    'Could not move contact to Call Again.',
  );
}

export async function apiClearWorkCallAgain(domain: InventoryDomain, entityId: string): Promise<void> {
  await postWithProblemDetail(
    `/api/work/contacts/${domain}/${encodeURIComponent(entityId)}/clear-call-again`,
    undefined,
    'Could not clear Call Again.',
  );
}

export async function apiParkWorkContact(
  domain: InventoryDomain,
  entityId: string,
  data: { note?: string; follow_up_at?: string } = {},
): Promise<void> {
  await postWithProblemDetail(
    `/api/work/contacts/${domain}/${encodeURIComponent(entityId)}/park`,
    data,
    'Could not park contact.',
  );
}

export async function apiUnparkWorkContact(domain: InventoryDomain, entityId: string): Promise<void> {
  await postWithProblemDetail(
    `/api/work/contacts/${domain}/${encodeURIComponent(entityId)}/unpark`,
    undefined,
    'Could not unpark contact.',
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// PHASE 4 â€” PERFORMANCE ANALYTICS, DEALS, CAMPAIGNS, COHORTS
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type PerformancePeriod =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'quarter'
  | 'year'
  | 'custom';

export interface MetricValue {
  key: string;
  label: string;
  category?: string | null;
  unit: 'count' | 'rate' | 'currency' | 'seconds' | 'days' | 'business_days' | string;
  value: number | null;
  numerator?: number | null;
  denominator?: number | null;
  sample_size?: number | null;
  threshold?: number | null;
  threshold_key?: string | null;
  sufficient_sample?: boolean | null;
  rankable?: boolean;
  basis: string;
  available: boolean;
  description?: string;
  note?: string;
  average_basis?: string;
  known_count?: number | null;
  unknown_count?: number | null;
  completeness?: 'complete' | 'partial' | 'unknown' | 'not_applicable' | string | null;
}

export type MetricGroup = Record<string, MetricValue>;
export type MetricGroups = {
  activity: MetricGroup;
  productivity: MetricGroup;
  conversion: MetricGroup;
  results: MetricGroup;
  dispositions: MetricGroup;
  workload: MetricGroup;
  relationships: MetricGroup;
  data_quality: MetricGroup;
};

export interface RoleScorecard {
  role: string;
  label: string;
  is_current: boolean;
  metric_groups: Record<string, MetricGroup>;
  all_metrics?: MetricGroups;
  thresholds?: Record<string, number>;
}

export interface PerformancePerson {
  operator_id: string;
  username?: string | null;
  name: string;
  role?: string | null;
  is_active: boolean;
  manager_id?: string | null;
  current_roles: string[];
  current_role_labels: string[];
  role_history_coverage: boolean;
  role_scorecards: Record<string, RoleScorecard>;
  metrics: MetricGroups | null;
  raw_counts: Record<string, number> | null;
}

export interface PerformancePeriodInfo {
  key: string;
  label: string;
  timezone: string;
  start: string;
  end: string;
  start_date: string;
  end_date: string;
  is_complete: boolean;
}

export interface PerformanceSettings {
  timezone: string;
  ranking_thresholds: Record<string, number>;
  workload_thresholds: Record<string, number>;
  cohort_windows: number[];
  updated_by_operator_id?: string | null;
  updated_at?: string | null;
  source?: string;
}

export interface PerformanceResponse {
  phase4: boolean;
  generated_at: string;
  period: PerformancePeriodInfo;
  settings: {
    timezone: string;
    ranking_thresholds: Record<string, number>;
    workload_thresholds: Record<string, number>;
    cohort_windows: number[];
  };
  scope: {
    is_admin: boolean;
    is_manager: boolean;
    selected_operator_id?: string | null;
    visible_operator_ids: string[];
    person_count: number;
  };
  people: PerformancePerson[];
  my_scorecard: PerformancePerson | null;
  single_person?: PerformancePerson | null;
  aggregate: { metrics: MetricGroups; raw_counts: Record<string, number> };
  team: { people_count: number; metrics: MetricGroups } | null;
  company: { people_count: number; metrics: MetricGroups } | null;
  unattributed: Record<string, number>;
  data_quality: { notes: string[]; metrics: MetricGroup | null };
  view?: string;
  sections?: string[];
}

export interface PerformanceQuery {
  period?: PerformancePeriod;
  start_date?: string;
  end_date?: string;
  operator_id?: string;
  domain?: string;
  view?: 'full' | 'detail' | 'team' | 'company';
  sections?: string;
}

function phase4Query(params: Record<string, string | number | undefined | null>): string {
  return toQuery(params);
}

export async function apiGetPhase4Config(): Promise<{
  enabled: boolean;
  features: { performance: boolean; deals: boolean };
}> {
  return get('/api/analytics/phase4-config');
}

export async function apiGetAnalyticsRegistry(): Promise<{
  categories: { key: string; label: string }[];
  metrics: MetricValue[];
  metrics_by_key: Record<string, MetricValue>;
  role_families: { key: string; label: string; metric_groups: Record<string, string[]> }[];
  threshold_labels: Record<string, string>;
  basis_labels: Record<string, string>;
}> {
  return get('/api/analytics/registry');
}

export async function apiGetAnalyticsSettings(): Promise<PerformanceSettings> {
  return get('/api/analytics/settings');
}

export async function apiUpdateAnalyticsSettings(payload: {
  timezone?: string;
  ranking_thresholds?: Record<string, number>;
  workload_thresholds?: Record<string, number>;
  cohort_windows?: number[];
}): Promise<PerformanceSettings> {
  return patch('/api/analytics/settings', payload);
}

export async function apiGetPerformance(
  params: PerformanceQuery = {},
  options?: { signal?: AbortSignal },
): Promise<PerformanceResponse> {
  return get(`/api/analytics/performance${phase4Query({
    period: params.period ?? 'this_month',
    start_date: params.start_date,
    end_date: params.end_date,
    operator_id: params.operator_id,
    view: params.view,
    sections: params.sections,
  })}`, options);
}

export interface DrilldownItem {
  operator_id?: string | null;
  employee_name?: string;
  occurred_at?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  label?: string;
  source_type?: string | null;
  source_id?: string | null;
  basis?: string | null;
  metadata?: Record<string, unknown>;
}

export interface DrilldownResponse {
  metric: string;
  label: string;
  description: string;
  basis: string;
  period: PerformancePeriodInfo;
  items: DrilldownItem[];
  total: number;
  limit: number;
  offset: number;
  people: { operator_id: string; name: string }[];
}

export async function apiGetPerformanceDrilldown(
  metric: string,
  params: PerformanceQuery & { limit?: number; offset?: number } = {},
  options?: { signal?: AbortSignal },
): Promise<DrilldownResponse> {
  return get(`/api/analytics/performance/drilldown${phase4Query({
    metric,
    period: params.period ?? 'this_month',
    start_date: params.start_date,
    end_date: params.end_date,
    operator_id: params.operator_id,
    limit: params.limit ?? 100,
    offset: params.offset ?? 0,
  })}`, options);
}

// â”€â”€ Campaigns / markets / cohorts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface CampaignFinancialCompletenessField {
  known_count: number;
  unknown_count: number;
  completeness: 'complete' | 'partial' | 'unknown' | 'not_applicable' | string;
}

export interface CampaignFinancialCompleteness {
  expected_assignment_fee: CampaignFinancialCompletenessField;
  actual_assignment_fee: CampaignFinancialCompletenessField;
  funds_received: CampaignFinancialCompletenessField;
}

export interface CampaignAggregate {
  contacts: number;
  leads: number;
  agents: number;
  buyers: number;
  allocated: number;
  worked: number;
  relationships: number;
  restricted: number;
  archived_or_trashed: number;
  human_contacted: number;
  meaningful: number;
  appointments_booked: number;
  offers: number;
  contracts_signed: number;
  buyers_qualified: number;
  assignments_secured: number;
  deals_closed: number;
  acquisition_contract_value: number | null;
  expected_assignment_fee: number | null;
  actual_assignment_fee: number | null;
  funds_received: number | null;
  avg_days_contract_to_assignment: number | null;
  avg_days_contract_to_close: number | null;
  worked_rate: number | null;
  contract_rate: number | null;
  source_normalized_count: number;
  source_unknown_count: number;
  raw_sources: Record<string, number>;
  financial_completeness?: CampaignFinancialCompleteness;
  financial_basis?: string;
}

export interface CampaignSummary extends CampaignAggregate {
  imported_rows_received: number;
  imported_created: number;
  matched_existing: number;
  duplicates: number;
  invalid: number;
  sourcing_exposures: number;
}

export interface CampaignSourceRow extends CampaignSummary {
  source: string;
  normalized: boolean;
  raw_labels: string[];
}

export interface CampaignRow extends CampaignSummary {
  campaign_id: string | null;
  campaign_name: string;
  campaign_role?: string | null;
  source_channel?: string | null;
  campaign_market: string;
  original_attribution: boolean;
  imported_rows_received: number;
  imported_created: number;
  matched_existing: number;
  duplicates: number;
  invalid: number;
  sourcing_exposures: number;
}

export interface MarketRow extends CampaignAggregate {
  dimension: string;
  market: string;
  non_additive: boolean;
}

export interface CampaignsResponse {
  phase4: boolean;
  period: PerformancePeriodInfo;
  domain: string;
  summary: CampaignSummary;
  sources: CampaignSourceRow[];
  campaigns: CampaignRow[];
  markets: MarketRow[];
  org_totals: { contacts: number; leads: number; agents: number; buyers: number };
  non_additive_markets: boolean;
  financial_basis?: string;
  financial_period_note?: string;
  notes: string[];
}

export async function apiGetCampaigns(
  params: PerformanceQuery = {},
  options?: { signal?: AbortSignal },
): Promise<CampaignsResponse> {
  return get(`/api/analytics/campaigns${phase4Query({
    period: params.period ?? 'this_month',
    start_date: params.start_date,
    end_date: params.end_date,
    domain: params.domain,
  })}`, options);
}

export interface CohortDomainBlock {
  domain: string;
  acquired: number;
  matured_contacts: number;
  immature_contacts: number;
  fully_matured: boolean;
  milestones: Record<string, number>;
  rates: Record<string, number | null>;
  pending: Record<string, number>;
}

export interface CohortsResponse {
  phase4: boolean;
  period: PerformancePeriodInfo;
  window_days: number;
  allowed_windows: number[];
  cohort_start_date: string;
  cohort_end_date: string;
  observe_until: string;
  matured: boolean;
  immature: boolean;
  partially_matured: boolean;
  elapsed_days: number;
  cohort_immature: boolean;
  pending_outcomes: string;
  domains: Record<string, CohortDomainBlock>;
  totals: {
    acquired: number;
    matured_contacts: number;
    immature_contacts: number;
    by_domain: Record<string, { acquired: number; matured_contacts: number; immature_contacts: number }>;
  };
  notes: string[];
}

export async function apiGetCohorts(
  params: PerformanceQuery & { window_days?: number } = {},
  options?: { signal?: AbortSignal },
): Promise<CohortsResponse> {
  return get(`/api/analytics/cohorts${phase4Query({
    period: params.period ?? 'this_month',
    start_date: params.start_date,
    end_date: params.end_date,
    window_days: params.window_days,
    domain: params.domain,
  })}`, options);
}

export interface WorkloadHealthResponse {
  phase4: boolean;
  period: PerformancePeriodInfo;
  people: { operator_id: string; name: string; is_active: boolean; metrics: MetricGroup }[];
  aggregate: { metrics: MetricGroup };
  notes: string[];
}

export async function apiGetWorkloadHealth(period: PerformancePeriod = 'this_month'): Promise<WorkloadHealthResponse> {
  return get(`/api/analytics/workload/health${phase4Query({ period })}`);
}

// â”€â”€ Deal lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export type DealStage =
  | 'not_started'
  | 'buyer_interest'
  | 'negotiating'
  | 'assignment_pending'
  | 'assignment_signed'
  | 'pending_closing'
  | 'closed'
  | 'fell_through';

export interface DealFinancialCompleteness {
  acquisition_price_known: boolean;
  expected_fee_known: boolean;
  actual_fee_known: boolean;
  actual_costs_known: boolean;
  funds_received_known: boolean;
  outstanding_known: boolean;
  gross_profit_known: boolean;
}

export interface DealRecord {
  deal_id: string | null;
  lead_id: string;
  organization_id: string;
  deal_exists: boolean;
  stage: DealStage;
  stage_label: string;
  transaction_type?: 'assignment' | 'double_close' | 'sub_to' | 'creative_financing' | 'other';
  permissions?: Record<string, boolean>;
  financial_completeness?: DealFinancialCompleteness;
  funds_received_known?: boolean;
  receipts_count?: number;
  disposition_financials_restricted?: boolean;
  acquisition_price_restricted?: boolean;
  buyer_details_restricted?: boolean;
  assignment_buyer_id: string | null;
  assignment_buyer_name: string | null;
  acquisition_purchase_price: number | null;
  buyer_assignment_price: number | null;
  expected_assignment_fee: number | null;
  actual_assignment_fee: number | null;
  actual_assignment_costs: number | null;
  funds_received: number | null;
  funds_received_at: string | null;
  outstanding_receivables: number | null;
  deal_gross_profit: number | null;
  assignment_signed_at: string | null;
  closed_at: string | null;
  fell_through_at: string | null;
  fell_through_reason: string | null;
  closing_coordinator_operator_id: string | null;
  closing_coordinator_name: string | null;
  closing_target_date: string | null;
  financing_structure: string | null;
  notes: string | null;
  lead_address: string | null;
  lead_owner_name: string | null;
  lead_city: string | null;
  lead_state: string | null;
  lead_kanban_stage: string | null;
  contract_signed_at: string | null;
  engagement_count?: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface DealEngagement {
  id: string;
  deal_id: string;
  lead_id: string;
  buyer_id: string;
  buyer_name: string | null;
  buyer_email?: string | null;
  buyer_phone?: string | null;
  status: string;
  status_label: string;
  channel: string;
  offer_amount: number | null;
  notes: string | null;
  next_follow_up_at: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface DealEvent {
  id: string;
  event_type: string;
  from_stage: string | null;
  to_stage: string | null;
  actor_operator_id: string | null;
  actor_name?: string | null;
  buyer_id: string | null;
  occurred_at: string;
  notes: string | null;
  metadata_json: string;
}

export interface DealContribution {
  id: string;
  operator_id: string;
  operator_name?: string | null;
  contribution_type: string;
  source_type: string;
  source_id: string;
  occurred_at: string;
  attribution_basis: string;
  metadata_json: string;
}

export interface DealEmailReply {
  id: string;
  buyer_id: string | null;
  engagement_id: string | null;
  from_email: string | null;
  subject: string | null;
  received_at: string;
  evidence_note: string | null;
}

export interface DealReceipt {
  id: string;
  deal_id: string;
  lead_id: string;
  amount_cents: number;
  amount: number | null;
  received_at: string;
  evidence_note: string | null;
  evidence_reference: string | null;
  recorded_by_operator_id: string | null;
  recorded_by_name: string | null;
  status: 'active' | 'voided';
  voided_at: string | null;
  voided_by_operator_id: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface DealDetailResponse {
  lead: {
    id: string;
    address?: string | null;
    owner_name?: string | null;
    city?: string | null;
    state?: string | null;
    kanban_stage?: string | null;
    offer_price?: number | null;
    contract_signed_at?: string | null;
  };
  deal: DealRecord;
  permissions: Record<string, boolean>;
  receipts: DealReceipt[];
  engagements: DealEngagement[];
  email_replies: DealEmailReply[];
  events: DealEvent[];
  contributions: DealContribution[];
  engagement?: DealEngagement;
  email_reply?: DealEmailReply;
}

export interface DealsListResponse {
  items: DealRecord[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface DealUpdatePayload {
  stage?: Exclude<DealStage, 'not_started'>;
  transaction_type?: 'assignment' | 'double_close' | 'sub_to' | 'creative_financing' | 'other';
  assignment_buyer_id?: string | null;
  performed_by_operator_id?: string | null;
  correction_reason?: string | null;
  evidence_reference?: string | null;
  acquisition_purchase_price?: number | null;
  buyer_assignment_price?: number | null;
  expected_assignment_fee?: number | null;
  actual_assignment_fee?: number | null;
  actual_assignment_costs?: number | null;
  funds_received?: number | null;
  funds_received_at?: string | null;
  assignment_signed_at?: string | null;
  closed_at?: string | null;
  fell_through_at?: string | null;
  fell_through_reason?: string | null;
  closing_coordinator_operator_id?: string | null;
  closing_target_date?: string | null;
  financing_structure?: string | null;
  notes?: string | null;
}

export async function apiListDeals(params: {
  page?: number;
  per_page?: number;
  stage?: string;
} = {}): Promise<DealsListResponse> {
  return get(`/api/deals${phase4Query({
    page: params.page, per_page: params.per_page ?? 50, stage: params.stage,
  })}`);
}

export async function apiGetDealByLead(leadId: string): Promise<DealDetailResponse> {
  return get(`/api/deals/by-lead/${encodeURIComponent(leadId)}`);
}

export async function apiUpdateDeal(leadId: string, payload: DealUpdatePayload): Promise<DealDetailResponse> {
  return patch(`/api/deals/by-lead/${encodeURIComponent(leadId)}`, payload);
}

export async function apiSearchDealBuyers(search = ''): Promise<{
  items: {
    id: string;
    full_name: string | null;
    email: string | null;
    phone: string | null;
    qualification_status: string | null;
    purchasing_availability: string | null;
    relationship_status: string | null;
  }[];
}> {
  return get(`/api/deals/buyers${phase4Query({ search })}`);
}

export async function apiCreateBuyerEngagement(leadId: string, payload: {
  buyer_id: string;
  status?: string;
  channel?: string;
  offer_amount?: number | null;
  notes?: string | null;
  next_follow_up_at?: string | null;
}): Promise<DealDetailResponse> {
  return post(`/api/deals/by-lead/${encodeURIComponent(leadId)}/engagements`, payload);
}

export async function apiUpdateBuyerEngagement(engagementId: string, payload: {
  status?: string;
  channel?: string;
  offer_amount?: number | null;
  notes?: string | null;
  next_follow_up_at?: string | null;
}): Promise<DealDetailResponse> {
  return patch(`/api/deals/engagements/${encodeURIComponent(engagementId)}`, payload);
}

export async function apiRecordDealEmailReply(leadId: string, payload: {
  engagement_id?: string | null;
  buyer_id?: string | null;
  from_email?: string | null;
  subject?: string | null;
  received_at?: string | null;
  evidence_note: string;
}): Promise<DealDetailResponse> {
  return post(`/api/deals/by-lead/${encodeURIComponent(leadId)}/email-replies`, payload);
}

export async function apiCreateDealReceipt(leadId: string, payload: {
  amount: number;
  received_at?: string | null;
  evidence_note?: string | null;
  evidence_reference?: string | null;
  performed_by_operator_id?: string | null;
  idempotency_key?: string | null;
}): Promise<DealDetailResponse> {
  return post(`/api/deals/by-lead/${encodeURIComponent(leadId)}/receipts`, payload);
}

export async function apiUpdateDealReceipt(receiptId: string, payload: {
  amount?: number;
  received_at?: string | null;
  evidence_note?: string | null;
  evidence_reference?: string | null;
  correction_reason: string;
  idempotency_key?: string | null;
}): Promise<DealDetailResponse> {
  return patch(`/api/deals/receipts/${encodeURIComponent(receiptId)}`, payload);
}

export async function apiVoidDealReceipt(receiptId: string, payload: {
  correction_reason: string;
  idempotency_key?: string | null;
}): Promise<DealDetailResponse> {
  return post(`/api/deals/receipts/${encodeURIComponent(receiptId)}/void`, payload);
}

// â”€â”€ Phase 5A: unified contact timeline â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export async function apiGetContactTimeline(
  contactType: ContactType,
  contactId: string,
  params: {
    category?: string | null;
    date_from?: string | null;
    date_to?: string | null;
    cursor?: string | null;
    limit?: number;
  } = {},
  options?: { signal?: AbortSignal },
): Promise<ContactTimelineResponse> {
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);
  if (params.cursor) qs.set('cursor', params.cursor);
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return get(
    `/api/contacts/${encodeURIComponent(contactType)}/${encodeURIComponent(contactId)}/timeline${suffix}`,
    options,
  );
}


// â”€â”€ Phase 5B: canonical commitment projection â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export async function apiGetCommitmentSummary(options?: { signal?: AbortSignal }): Promise<CommitmentSummary> {
  return get('/api/commitments/summary', options);
}

export async function apiGetCommitments(
  params: {
    domain?: string | null;
    operator_id?: string | null;
    contact_type?: string | null;
    contact_id?: string | null;
    status?: string | null;
    type?: string | null;
    page?: number;
    per_page?: number;
  } = {},
  options?: { signal?: AbortSignal },
): Promise<CommitmentListResponse> {
  const qs = new URLSearchParams();
  if (params.domain) qs.set('domain', params.domain);
  if (params.operator_id) qs.set('operator_id', params.operator_id);
  if (params.contact_type) qs.set('contact_type', params.contact_type);
  if (params.contact_id) qs.set('contact_id', params.contact_id);
  if (params.status) qs.set('status', params.status);
  if (params.type) qs.set('type', params.type);
  if (params.page) qs.set('page', String(params.page));
  if (params.per_page) qs.set('per_page', String(params.per_page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return get(`/api/commitments${suffix}`, options);
}


// â”€â”€ Phase 5C: acquisition opportunity handoffs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export async function apiGetHandoffs(
  params: {
    box?: 'incoming' | 'outgoing' | 'managed' | 'all';
    status?: string | null;
    lead_id?: string | null;
    page?: number;
    per_page?: number;
  } = {},
  options?: { signal?: AbortSignal },
): Promise<HandoffListResponse> {
  const qs = new URLSearchParams();
  if (params.box) qs.set('box', params.box);
  if (params.status) qs.set('status', params.status);
  if (params.lead_id) qs.set('lead_id', params.lead_id);
  if (params.page) qs.set('page', String(params.page));
  if (params.per_page) qs.set('per_page', String(params.per_page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return get(`/api/handoffs${suffix}`, options);
}

export async function apiGetHandoff(
  handoffId: string,
  options?: { signal?: AbortSignal },
): Promise<HandoffDetailResponse> {
  return get(`/api/handoffs/${encodeURIComponent(handoffId)}`, options);
}

export async function apiGetEligibleHandoffRecipients(
  q?: string | null,
  options?: { signal?: AbortSignal },
): Promise<{ items: EligibleHandoffRecipient[] }> {
  const suffix = q ? `?q=${encodeURIComponent(q)}` : '';
  return get(`/api/handoffs/eligible-recipients${suffix}`, options);
}

export async function apiCreateHandoff(
  payload: HandoffCreatePayload,
  idempotencyKey?: string | null,
): Promise<HandoffMutationResponse> {
  return post<HandoffMutationResponse>(
    '/api/handoffs',
    payload,
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  );
}

export async function apiAcceptHandoff(handoffId: string): Promise<HandoffMutationResponse> {
  return postWithProblemDetail<HandoffMutationResponse>(
    `/api/handoffs/${encodeURIComponent(handoffId)}/accept`,
    undefined,
    'Failed to accept handoff.',
  );
}

export async function apiDeclineHandoff(handoffId: string, reason: string): Promise<HandoffMutationResponse> {
  return postWithProblemDetail<HandoffMutationResponse>(
    `/api/handoffs/${encodeURIComponent(handoffId)}/decline`,
    { reason },
    'Failed to decline handoff.',
  );
}

export async function apiWithdrawHandoff(handoffId: string, reason: string): Promise<HandoffMutationResponse> {
  return postWithProblemDetail<HandoffMutationResponse>(
    `/api/handoffs/${encodeURIComponent(handoffId)}/withdraw`,
    { reason },
    'Failed to withdraw handoff.',
  );
}

export async function apiReturnHandoff(handoffId: string, reason: string): Promise<HandoffMutationResponse> {
  return postWithProblemDetail<HandoffMutationResponse>(
    `/api/handoffs/${encodeURIComponent(handoffId)}/return`,
    { reason },
    'Failed to return handoff.',
  );
}

export async function apiReassignHandoff(
  handoffId: string,
  toOperatorId: string,
  reason: string,
): Promise<HandoffMutationResponse> {
  return postWithProblemDetail<HandoffMutationResponse>(
    `/api/handoffs/${encodeURIComponent(handoffId)}/reassign`,
    { to_operator_id: toOperatorId, reason },
    'Failed to reassign handoff.',
  );
}

export async function apiSelfAssignOpportunity(
  leadId: string,
  note?: string | null,
): Promise<OpportunityAssignmentResponse> {
  return postWithProblemDetail<OpportunityAssignmentResponse>(
    `/api/handoffs/opportunity/${encodeURIComponent(leadId)}/self-assign`,
    note ? { note } : {},
    'Failed to assign opportunity responsibility.',
  );
}

export async function apiManagerAssignOpportunity(
  leadId: string,
  payload: { to_operator_id: string; reason: string; transfer_relationship?: boolean },
): Promise<OpportunityAssignmentResponse> {
  return postWithProblemDetail<OpportunityAssignmentResponse>(
    `/api/handoffs/opportunity/${encodeURIComponent(leadId)}/manager-assign`,
    payload,
    'Failed to assign opportunity responsibility.',
  );
}

// -- Phase 5D: departmental responsibilities, handoffs, release/readiness --
export type DealDepartment = 'dispositions' | 'transaction_coordination';

export interface DealContractEvidence {
  recorded: boolean;
  evidence_type: 'documenso' | 'external' | null;
  document_id: string | null;
  reference: string | null;
  executed_at: string | null;
  recorded_by_operator_id: string | null;
  recorded_at: string | null;
}

export interface DealReadinessItem {
  item_key: string;
  label: string | null;
  status: 'incomplete' | 'complete' | 'not_applicable';
  notes: string | null;
  updated_by_operator_id: string | null;
  updated_at: string | null;
  is_default?: boolean;
  actionable?: boolean;
}

export interface DealReadinessBlocker {
  code: string;
  message: string;
  item_key?: string;
}

export interface DealReadinessResponse {
  deal_id: string;
  lead_id: string;
  organization_id: string;
  address: string | null;
  stage: string | null;
  transaction_type: string | null;
  acquisition_price_cents: number | null;
  contract_executed: boolean;
  contract_signed_at: string | null;
  evidence: DealContractEvidence;
  ready_for_dispositions: boolean;
  ready_for_dispositions_at: string | null;
  ready_for_dispositions_by_operator_id: string | null;
  ready_for_dispositions_note: string | null;
  ready_for_marketing: boolean;
  ready_for_marketing_at: string | null;
  tc_available: boolean;
  blockers: DealReadinessBlocker[];
  warnings: DealReadinessBlocker[];
  checklist: DealReadinessItem[];
  permissions: {
    can_record_evidence: boolean;
    can_release: boolean;
    can_update_readiness: boolean;
  };
  already_released?: boolean;
}

export interface DealWorkflowHandoff {
  id: string;
  organization_id: string;
  deal_id: string;
  lead_id: string;
  department: DealDepartment;
  status: string;
  from_operator_id: string | null;
  to_operator_id: string | null;
  initiated_by_operator_id: string | null;
  claimed_by_operator_id: string | null;
  queue_offer: boolean;
  expected_operator_id: string | null;
  request_note: string | null;
  response_reason: string | null;
  management_assignment: boolean;
  previous_handoff_id: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  lead_address?: string | null;
  from_operator?: { operator_id: string | null; name: string } | null;
  to_operator?: { operator_id: string | null; name: string } | null;
  initiated_by?: { operator_id: string | null; name: string } | null;
  claimed_by?: { operator_id: string | null; name: string } | null;
}

export interface DealResponsibilityRow {
  id: string;
  deal_id: string;
  lead_id: string;
  department: DealDepartment;
  operator_id: string | null;
  operator_name: string | null;
  operator_active: boolean;
  assignment_source: string;
  assigned_by_operator_id: string | null;
  assigned_at: string;
  accepted_at: string | null;
  updated_at: string;
}

export interface DealResponsibilityHistoryRow {
  id: string;
  department: DealDepartment;
  action: string;
  previous_operator_id: string | null;
  new_operator_id: string | null;
  previous_operator_name: string | null;
  new_operator_name: string | null;
  changed_by_operator_id: string | null;
  changed_by_name: string | null;
  assignment_source: string;
  handoff_id: string | null;
  reason: string | null;
  created_at: string;
}

export interface DealWorkflowCollaborator {
  id: string;
  operator_id: string;
  operator_name: string | null;
  role: string;
  added_by_operator_id: string | null;
  created_at: string;
  removed_at: string | null;
}

export interface DealWorkflowResponse {
  deal_id: string;
  lead_id: string;
  organization_id: string;
  stage: string | null;
  transaction_type: string | null;
  ready_for_dispositions_at: string | null;
  ready_for_marketing_at: string | null;
  closing_coordinator_operator_id: string | null;
  acquisition_owner_operator_id: string | null;
  relationship_owner_operator_id: string | null;
  responsibilities: DealResponsibilityRow[];
  handoffs: DealWorkflowHandoff[];
  pending_handoff: DealWorkflowHandoff | null;
  history: DealResponsibilityHistoryRow[];
  collaborators: DealWorkflowCollaborator[];
  permissions: Record<string, boolean>;
}

export interface DealWorkflowHandoffListResponse {
  items: DealWorkflowHandoff[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface DealWorkflowEligibleOperator {
  operator_id: string;
  name: string;
  username: string;
  role: string;
  department: DealDepartment;
}

export interface DealInactiveResponsibilityRow extends DealResponsibilityRow {
  lead_address: string | null;
  operator_is_active: number;
  operator_deleted_at: string | null;
}

export async function apiGetDealReadiness(dealId: string, options?: { signal?: AbortSignal }): Promise<DealReadinessResponse> {
  return get(`/api/deal-workflow/deals/${encodeURIComponent(dealId)}/readiness`, options);
}

export async function apiRecordDealContractEvidence(dealId: string, payload: {
  executed_at: string;
  reference?: string | null;
  document_id?: string | null;
  evidence_type?: 'documenso' | 'external';
  transaction_type?: string | null;
  notes?: string | null;
}): Promise<DealReadinessResponse> {
  return postWithProblemDetail<DealReadinessResponse>(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/contract-evidence`,
    payload,
    'Failed to record contract evidence.',
  );
}

export async function apiUpdateDealReadiness(dealId: string, items: Array<{
  item_key: string;
  label?: string | null;
  status: 'incomplete' | 'complete' | 'not_applicable';
  notes?: string | null;
}>): Promise<DealReadinessResponse> {
  return putWithProblemDetail<DealReadinessResponse>(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/readiness`,
    { items },
    'Failed to update readiness checklist.',
  );
}

export async function apiReleaseDealToDispositions(dealId: string, payload: {
  note?: string | null;
  release_to_queue?: boolean;
}): Promise<DealReadinessResponse> {
  return postWithProblemDetail<DealReadinessResponse>(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/release`,
    payload,
    'Failed to release deal to Dispositions.',
  );
}

export async function apiGetDealWorkflow(dealId: string, options?: { signal?: AbortSignal }): Promise<DealWorkflowResponse> {
  return get(`/api/deal-workflow/deals/${encodeURIComponent(dealId)}/workflow`, options);
}

export async function apiCreateDealHandoff(dealId: string, payload: {
  department: DealDepartment;
  to_operator_id?: string | null;
  request_note?: string | null;
  idempotency_key?: string | null;
}): Promise<{ handoff: DealWorkflowHandoff; idempotent_replay?: boolean }> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/handoffs`,
    payload,
    'Failed to create departmental handoff.',
  );
}

export async function apiGetDealHandoffs(params: {
  box?: 'incoming' | 'outgoing' | 'queue' | 'all';
  department?: DealDepartment | null;
  deal_id?: string | null;
  lead_id?: string | null;
  status?: string | null;
  page?: number;
  per_page?: number;
} = {}, options?: { signal?: AbortSignal }): Promise<DealWorkflowHandoffListResponse> {
  const qs = new URLSearchParams();
  if (params.box) qs.set('box', params.box);
  if (params.department) qs.set('department', params.department);
  if (params.deal_id) qs.set('deal_id', params.deal_id);
  if (params.lead_id) qs.set('lead_id', params.lead_id);
  if (params.status) qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.per_page) qs.set('per_page', String(params.per_page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return get(`/api/deal-workflow/handoffs${suffix}`, options);
}

export async function apiGetDealHandoff(handoffId: string): Promise<{ handoff: DealWorkflowHandoff; history: any[] }> {
  return get(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}`);
}

export async function apiClaimDealHandoff(handoffId: string): Promise<{ handoff: DealWorkflowHandoff }> {
  return postWithProblemDetail(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}/claim`, undefined, 'Failed to claim departmental handoff.');
}

export async function apiAcceptDealHandoff(handoffId: string): Promise<{ handoff: DealWorkflowHandoff }> {
  return postWithProblemDetail(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}/accept`, undefined, 'Failed to accept departmental handoff.');
}

export async function apiDeclineDealHandoff(handoffId: string, reason: string): Promise<{ handoff: DealWorkflowHandoff }> {
  return postWithProblemDetail(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}/decline`, { reason }, 'Failed to decline departmental handoff.');
}

export async function apiWithdrawDealHandoff(handoffId: string, reason: string): Promise<{ handoff: DealWorkflowHandoff }> {
  return postWithProblemDetail(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}/withdraw`, { reason }, 'Failed to withdraw departmental handoff.');
}

export async function apiReturnDealHandoff(handoffId: string, reason: string): Promise<{ handoff: DealWorkflowHandoff; queue_handoff?: DealWorkflowHandoff }> {
  return postWithProblemDetail(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}/return`, { reason }, 'Failed to return departmental handoff.');
}

export async function apiReassignDealHandoff(handoffId: string, toOperatorId: string, reason: string): Promise<{ handoff: DealWorkflowHandoff }> {
  return postWithProblemDetail(`/api/deal-workflow/handoffs/${encodeURIComponent(handoffId)}/reassign`, { to_operator_id: toOperatorId, reason }, 'Failed to reassign departmental handoff.');
}

export async function apiAssignDealResponsibility(dealId: string, department: DealDepartment, operatorId: string | null, reason: string): Promise<{ handoff: DealWorkflowHandoff; responsibility: DealResponsibilityRow | null }> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/responsibilities/${department}/assign`,
    { operator_id: operatorId, reason },
    'Failed to assign departmental responsibility.',
  );
}

export async function apiAddDealCollaborator(dealId: string, operatorId: string, reason?: string | null): Promise<{ collaborator: DealWorkflowCollaborator; idempotent_replay?: boolean }> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/collaborators`,
    { operator_id: operatorId, reason: reason ?? null },
    'Failed to add collaborator.',
  );
}

export async function apiRemoveDealCollaborator(dealId: string, operatorId: string, reason?: string | null): Promise<{ collaborator: DealWorkflowCollaborator | null }> {
  const qs = reason ? `?reason=${encodeURIComponent(reason)}` : '';
  return deleteWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/collaborators/${encodeURIComponent(operatorId)}${qs}`,
    'Failed to remove collaborator.',
  );
}

export async function apiGetDealWorkflowEligibleOperators(department: DealDepartment, q?: string): Promise<{ items: DealWorkflowEligibleOperator[] }> {
  const qs = new URLSearchParams({ department });
  if (q) qs.set('q', q);
  return get(`/api/deal-workflow/eligible-operators?${qs.toString()}`);
}

export async function apiGetInactiveDealResponsibilities(): Promise<{ items: DealInactiveResponsibilityRow[] }> {
  return get('/api/deal-workflow/responsibilities/inactive');
}


// ═══════════════════════════════════════════════════════════════════════════
// PHASE 5D.4 — ASSIGNMENT AGREEMENTS & DISPOSITION LIFECYCLE
// ═══════════════════════════════════════════════════════════════════════════

export interface DealAssignmentTemplate {
  id: string;
  name: string;
  version: number;
  is_active: boolean;
  approved_by_operator_id: string | null;
  approved_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DealAssignmentAgreement {
  id: string;
  deal_id: string;
  lead_id: string;
  buyer_id: string | null;
  buyer_name: string | null;
  buyer_email: string | null;
  source_type: 'generated' | 'external' | string;
  status: string;
  document_id: string | null;
  provider_document_id: string | null;
  provider_status: string | null;
  provider_error: string | null;
  provider_response: Record<string, unknown> | null;
  template_version: number | null;
  marketing_cycle_id: string | null;
  buyer_engagement_id: string | null;
  external_reference: string | null;
  executed_at: string | null;
  execution_evidence: string | null;
  execution_source: string | null;
  execution_notes: string | null;
  execution_recorded_at: string | null;
  execution_applied: boolean;
  execution_applied_at: string | null;
  execution_ignored_reason: string | null;
  executed_recorded_by_operator_id: string | null;
  dispatched_at: string | null;
  dispatched_by_operator_id: string | null;
  created_by_operator_id: string | null;
  created_at: string;
  updated_at: string;
  is_stale: boolean;
  stale_reason: string | null;
}

export interface DealMarketingCycle {
  id: string;
  deal_id: string;
  cycle_number: number;
  status: string;
  opened_by_operator_id: string | null;
  opened_at: string | null;
  closed_at: string | null;
  close_reason: string | null;
}

export interface DealAssignmentHistoryEvent {
  id: string;
  event_type: string;
  from_stage: string | null;
  to_stage: string | null;
  actor_operator_id: string | null;
  performed_by_operator_id: string | null;
  buyer_id: string | null;
  occurred_at: string;
  notes: string | null;
  metadata: Record<string, unknown>;
}

export interface DealEngagementSummary {
  id: string;
  buyer_id: string;
  buyer_name: string | null;
  buyer_email: string | null;
  status: string;
  status_reason: string | null;
  offer_amount_cents: number | null;
  notes: string | null;
  next_follow_up_at: string | null;
  created_at: string;
  updated_at: string;
  is_selected: boolean;
}

export interface DealAssignmentDispositionOverview {
  deal_id: string;
  lead_id: string;
  organization_id: string;
  address: string | null;
  stage: string | null;
  transaction_type: string | null;
  is_assignment_transaction: boolean;
  acquisition_contract_executed: boolean;
  acquisition_contract_valid: boolean;
  contract_evidence: Record<string, unknown>;
  selected_buyer: {
    id: string;
    name?: string | null;
    email?: string | null;
    engagement_id?: string | null;
    engagement_status?: string | null;
    engagement_notes?: string | null;
    next_follow_up_at?: string | null;
    restricted?: boolean;
  } | null;
  selected_buyer_id: string | null;
  buyer_assignment_price_cents: number | null;
  buyer_assignment_price: string | null;
  acquisition_purchase_price_cents: number | null;
  acquisition_purchase_price: string | null;
  expected_assignment_fee_cents: number | null;
  closing_target_date: string | null;
  assignment_signed_at: string | null;
  assignment_execution_evidence: {
    type: string | null;
    document_id: string | null;
    reference: string | null;
    recorded_by_operator_id: string | null;
    recorded_at: string | null;
  };
  template: DealAssignmentTemplate | null;
  missing_template: boolean;
  missing_template_message: string;
  preview_blockers: Array<{ code: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
  agreements: DealAssignmentAgreement[];
  engagements: DealEngagementSummary[];
  marketing_cycles: DealMarketingCycle[];
  active_marketing_cycle: DealMarketingCycle | null;
  active_marketing_cycle_number: number | null;
  marketing_renewal_count: number;
  lifecycle: {
    stalled_at: string | null;
    stalled_reason: string | null;
    stalled_follow_up_at: string | null;
    stalled_by_operator_id: string | null;
    assignment_failed_at: string | null;
    assignment_failure_reason: string | null;
    assignment_failed_by_operator_id: string | null;
    closing_failed_at: string | null;
    closing_failure_reason: string | null;
    closing_delayed_at: string | null;
    closing_delay_reason: string | null;
    reopened_at: string | null;
    reopened_by_operator_id: string | null;
    reopen_reason: string | null;
    ready_for_dispositions_at: string | null;
    ready_for_marketing_at: string | null;
    fell_through_at: string | null;
    fell_through_reason: string | null;
    closed_at: string | null;
  };
  history: DealAssignmentHistoryEvent[];
  permissions: {
    can_preview: boolean;
    can_dispatch: boolean;
    can_dispatch_capability: boolean;
    can_record_execution: boolean;
    can_record_external: boolean;
    can_stall: boolean;
    can_fail_assignment: boolean;
    can_fail_closing: boolean;
    can_renew_marketing: boolean;
    can_manage_templates: boolean;
  };
}

export interface DealAssignmentPreviewResponse {
  deal_id: string;
  lead_id: string;
  address: string | null;
  transaction_type: string | null;
  stage: string | null;
  buyer: {
    id: string | null;
    name: string | null;
    email: string | null;
    engagement_id: string | null;
    engagement_status: string | null;
  };
  template: DealAssignmentTemplate | null;
  missing_template_message: string;
  rendered_html: string | null;
  payload: Record<string, unknown>;
  payload_hash: string;
  blockers: Array<{ code: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
  ready_to_dispatch: boolean;
}

export interface DealAssignmentDispatchPayload {
  buyer_id?: string | null;
  note?: string | null;
  idempotency_key?: string | null;
}

export interface DealAssignmentDispatchResponse {
  agreement: DealAssignmentAgreement;
  already_dispatched: boolean;
  mock?: boolean;
  document_id?: string;
  provider_document_id?: string;
}

export interface DealAssignmentExecutionPayload {
  buyer_id?: string | null;
  executed_at: string;
  reference?: string | null;
  document_id?: string | null;
  notes?: string | null;
  mark_assignment_signed?: boolean;
}

export async function apiGetDealAssignmentOverview(
  dealId: string,
  options?: { signal?: AbortSignal },
): Promise<DealAssignmentDispositionOverview> {
  return get(`/api/deal-workflow/deals/${encodeURIComponent(dealId)}/assignment-disposition`, options);
}

export async function apiPreviewDealAssignment(
  dealId: string,
  payload: { buyer_id?: string | null } = {},
): Promise<DealAssignmentPreviewResponse> {
  return postWithProblemDetail<DealAssignmentPreviewResponse>(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/assignment-agreements/preview`,
    payload,
    'Failed to preview assignment agreement.',
  );
}

export async function apiDispatchDealAssignment(
  dealId: string,
  payload: DealAssignmentDispatchPayload,
  idempotencyKey?: string | null,
): Promise<DealAssignmentDispatchResponse> {
  return postWithProblemDetail<DealAssignmentDispatchResponse>(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/assignment-agreements/dispatch`,
    payload,
    'Failed to dispatch assignment agreement.',
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  );
}

export async function apiRecordExternalDealAssignment(
  dealId: string,
  payload: DealAssignmentExecutionPayload,
): Promise<{ agreement: DealAssignmentAgreement; already_recorded: boolean; deal_stage: string }> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/assignment-agreements/external`,
    payload,
    'Failed to record externally executed assignment agreement.',
  );
}

export async function apiRecordDealAgreementExecution(
  dealId: string,
  agreementId: string,
  payload: DealAssignmentExecutionPayload,
): Promise<{ agreement: DealAssignmentAgreement; already_recorded: boolean; deal_stage: string }> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/assignment-agreements/${encodeURIComponent(agreementId)}/execution`,
    payload,
    'Failed to record assignment execution evidence.',
  );
}

export async function apiStallDeal(
  dealId: string,
  payload: { stalled: boolean; reason?: string | null; follow_up_at?: string | null },
): Promise<DealAssignmentDispositionOverview> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/stall`,
    payload,
    'Failed to update disposition stall state.',
  );
}

export async function apiRecordDealBuyerOutcome(
  dealId: string,
  engagementId: string,
  payload: { status: 'rejected' | 'withdrawn'; reason: string; notes?: string | null },
): Promise<DealAssignmentDispositionOverview> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/engagements/${encodeURIComponent(engagementId)}/outcome`,
    payload,
    'Failed to record buyer outcome.',
  );
}

export async function apiRecordDealAssignmentFailed(
  dealId: string,
  payload: { reason: string; buyer_id?: string | null; agreement_id?: string | null; notes?: string | null },
): Promise<DealAssignmentDispositionOverview> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/assignment-failed`,
    payload,
    'Failed to record failed assignment.',
  );
}

export async function apiRecordDealClosingOutcome(
  dealId: string,
  outcome: 'failed' | 'delayed',
  payload: { reason: string; buyer_id?: string | null; agreement_id?: string | null; notes?: string | null },
): Promise<DealAssignmentDispositionOverview> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/closing-${outcome}`,
    payload,
    `Failed to record ${outcome} closing.`,
  );
}

export async function apiRenewDealMarketing(
  dealId: string,
  payload: {
    reason: string;
    release_buyer_selection?: boolean;
    recording_attribution?: boolean;
    acknowledge_executed_agreement?: boolean;
  },
): Promise<DealAssignmentDispositionOverview> {
  return postWithProblemDetail(
    `/api/deal-workflow/deals/${encodeURIComponent(dealId)}/renew-marketing`,
    payload,
    'Failed to reopen deal for renewed marketing.',
  );
}

export async function apiGetDealAssignmentTemplates(): Promise<{
  items: DealAssignmentTemplate[];
  active_template: DealAssignmentTemplate | null;
  missing_template: boolean;
  missing_template_message: string;
  can_manage: boolean;
}> {
  return get('/api/deal-workflow/assignment-templates');
}

export async function apiRegisterDealAssignmentTemplate(payload: {
  name: string;
  html_content: string;
}): Promise<{ template: DealAssignmentTemplate; active_template: DealAssignmentTemplate; missing_template: boolean }> {
  return postWithProblemDetail(
    '/api/deal-workflow/assignment-templates',
    payload,
    'Failed to register assignment agreement template.',
  );
}
