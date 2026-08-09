/**
 * frontend/src/api/client.ts
 *
 * Typed API client functions for the DBA System backend.
 * Every function injects the JWT auth token from localStorage.
 */

import type { Agent, CalendarResponse, Lead, LeadListResponse, Market, TrashEvent } from '../lib/types';
import { getToken, logout } from '../lib/auth';

const BASE_URL = '';

/** Well-known UUID for the "System: No Answer" campaign list. */
export const NO_ANSWER_LIST_ID = '00000000-0000-0000-0000-000000000001';

/** Well-known UUID for the "No Answer (Text)" campaign list (second-hop routing). */
export const NO_ANSWER_TEXT_LIST_ID = '00000000-0000-0000-0000-000000000002';

function authHeaders(): HeadersInit {
  const token = getToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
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
 * Handle a fetch Response: if 401, logout and redirect immediately.
 * Otherwise throw an APIError on non-ok status.
 */
async function handleResponse<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    logout();
    window.location.href = '/login';
    // Never resolves — redirect is imperative
    throw new APIError('Unauthorized', 401);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new APIError(body || `Request failed: ${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

/**
 * Fetch a single agent by ID.
 * Returns the Agent on success, throws on non-ok response.
 */
export async function apiGetAgent(id: string): Promise<Agent> {
  const response = await fetch(`${BASE_URL}/api/agents/${id}`, {
    headers: authHeaders(),
  });
  return handleResponse<Agent>(response);
}

/**
 * Schedule a follow-up for a lead by setting next_follow_up_at.
 * PATCH /api/leads/{leadId} with { next_follow_up_at: string }
 */
export async function apiScheduleFollowUp(leadId: string, followUpAt: string): Promise<Lead> {
  const response = await fetch(`${BASE_URL}/api/leads/${leadId}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ next_follow_up_at: followUpAt }),
  });
  return handleResponse<Lead>(response);
}

/**
 * Fetch calendar data for a given year/month.
 * Returns the CalendarResponse with day_counts for badge indicators.
 */
export async function apiGetCalendar(year: number, month: number): Promise<CalendarResponse> {
  const response = await fetch(`${BASE_URL}/api/calendar?year=${year}&month=${month}`, {
    headers: authHeaders(),
  });
  return handleResponse<CalendarResponse>(response);
}

/**
 * Fetch recent leads (limited for dashboard activity).
 * Returns the LeadListResponse with items, total, page, per_page, pages.
 */
export async function apiGetLeads(perPage?: number): Promise<LeadListResponse> {
  const url = perPage ? `/api/leads?per_page=${perPage}` : '/api/leads';
  const response = await fetch(`${BASE_URL}${url}`, {
    headers: authHeaders(),
  });
  return handleResponse<LeadListResponse>(response);
}

/**
 * Reassign a lead to the "No Answer" list.
 * PATCH /api/leads/{leadId} with { list_id: string }
 * The kanban_stage is NOT changed — remains as Prospect.
 */
export async function apiAssignToNoAnswerList(leadId: string, listId: string): Promise<Lead> {
  const response = await fetch(`${BASE_URL}/api/leads/${leadId}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ list_id: listId }),
  });
  return handleResponse<Lead>(response);
}

/**
 * Update arbitrary fields on a lead.
 * PATCH /api/leads/{leadId} with the provided partial body.
 */
export async function apiUpdateLead(leadId: string, updates: Record<string, unknown>): Promise<Lead> {
  const response = await fetch(`${BASE_URL}/api/leads/${leadId}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  return handleResponse<Lead>(response);
}

/**
 * Fetch all markets for the Market Search Engine.
 * GET /api/markets
 */
export async function apiGetMarkets(): Promise<Market[]> {
  const response = await fetch(`${BASE_URL}/api/markets`, {
    headers: authHeaders(),
  });
  // Extract the 'items' array from the backend response wrapper
  const data = await handleResponse<{ items: Market[] }>(response);
  return data.items;
}

/**
 * Create a new lead manually.
 * POST /api/leads with lead data.
 */
export async function apiCreateLead(data: Record<string, unknown>): Promise<Lead> {
  const response = await fetch(`${BASE_URL}/api/leads`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return handleResponse<Lead>(response);
}

/**
 * Search agents by name.
 * GET /api/agents?search=...&per_page=10
 */
export async function apiSearchAgents(search: string): Promise<Agent[]> {
  const response = await fetch(`${BASE_URL}/api/agents?search=${encodeURIComponent(search)}&per_page=10`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<{ items: Agent[] }>(response);
  return data.items;
}

/**
 * Create a polymorphic event (lead follow-up or agent meeting).
 * POST /api/events with { lead_id?, agent_id?, event_time, notes }
 * Polymorphic constraint: exactly one of lead_id or agent_id must be provided.
 */
export async function apiCreateEvent(params: {
  lead_id?: string | null;
  agent_id?: string | null;
  event_time: string;
  notes: string;
}): Promise<{ id: string; lead_id: string | null; agent_id: string | null; event_time: string; notes: string; created_at: string }> {
  const response = await fetch(`${BASE_URL}/api/events`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleResponse(response);
}

/**
 * Fetch all trashed leads.
 */
export async function apiGetTrashedLeads(isProspect: boolean = false, page: number = 1, perPage: number = 50): Promise<LeadListResponse> {
  const response = await fetch(`${BASE_URL}/api/leads/trash?is_prospect=${isProspect}&page=${page}&per_page=${perPage}`, {
    headers: authHeaders(),
  });
  return handleResponse<LeadListResponse>(response);
}

/**
 * Restore a trashed lead.
 */
export async function apiRestoreLead(leadId: string): Promise<Lead> {
  const response = await fetch(`${BASE_URL}/api/leads/${leadId}/restore`, {
    method: 'POST',
    headers: authHeaders(),
  });
  return handleResponse<Lead>(response);
}

/**
 * Permanently delete a trashed lead.
 */
export async function apiPermanentDeleteLead(leadId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/leads/${leadId}/permanent`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new APIError(body || `Request failed: ${response.status}`, response.status);
  }
}

/**
 * Soft-delete a lead.
 */
export async function apiDeleteLead(leadId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/leads/${leadId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new APIError(body || `Request failed: ${response.status}`, response.status);
  }
}

/**
 * Fetch all trashed agents.
 */
export async function apiGetTrashedAgents(page: number = 1, perPage: number = 50): Promise<{ items: Agent[]; total: number; page: number; per_page: number; pages: number }> {
  const response = await fetch(`${BASE_URL}/api/agents/trash?page=${page}&per_page=${perPage}`, {
    headers: authHeaders(),
  });
  return handleResponse(response);
}

/**
 * Restore a trashed agent.
 */
export async function apiRestoreAgent(agentId: string): Promise<Agent> {
  const response = await fetch(`${BASE_URL}/api/agents/${agentId}/restore`, {
    method: 'POST',
    headers: authHeaders(),
  });
  return handleResponse<Agent>(response);
}

/**
 * Permanently delete a trashed agent.
 */
export async function apiPermanentDeleteAgent(agentId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/agents/${agentId}/permanent`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new APIError(body || `Request failed: ${response.status}`, response.status);
  }
}

/**
 * Fetch all trashed events.
 */
export async function apiGetTrashedEvents(page: number = 1, perPage: number = 50): Promise<{ items: TrashEvent[]; total: number; page: number; per_page: number; pages: number }> {
  const response = await fetch(`${BASE_URL}/api/events/trash?page=${page}&per_page=${perPage}`, {
    headers: authHeaders(),
  });
  return handleResponse(response);
}

/**
 * Soft-delete an event.
 */
export async function apiDeleteEvent(eventId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/events/${eventId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new APIError(body || `Request failed: ${response.status}`, response.status);
  }
}

/**
 * Restore a trashed event.
 */
export async function apiRestoreEvent(eventId: string): Promise<TrashEvent> {
  const response = await fetch(`${BASE_URL}/api/events/${eventId}/restore`, {
    method: 'POST',
    headers: authHeaders(),
  });
  return handleResponse<TrashEvent>(response);
}

/**
 * Permanently delete a trashed event.
 */
export async function apiPermanentDeleteEvent(eventId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/events/${eventId}/permanent`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new APIError(body || `Request failed: ${response.status}`, response.status);
  }
}

/**
 * Update an existing event (e.g., editing notes)
 */
export async function apiUpdateEvent(eventId: string, updates: { notes?: string; event_time?: string }): Promise<any> {
  const response = await fetch(`${BASE_URL}/api/events/${eventId}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  return handleResponse(response);
}

/**
 * Update an agent (e.g., saving notes/descriptions in the modal)
 */
export async function apiUpdateAgent(agentId: string, updates: Record<string, unknown>): Promise<Agent> {
  const response = await fetch(`${BASE_URL}/api/agents/${agentId}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  return handleResponse<Agent>(response);
}

// ─────────────────────────────────────────────────────────────────────────────
// BULK TRASH ACTIONS
// ─────────────────────────────────────────────────────────────────────────────

async function _bulkAction(url: string, payload: any) {
  const response = await fetch(`${BASE_URL}${url}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse<any>(response);
}

export const apiBulkRestoreLeads = (ids: string[]) => _bulkAction('/api/leads/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteLeads = (ids: string[]) => _bulkAction('/api/leads/trash/bulk-permanent-delete', { ids });
export const apiEmptyLeadsTrash = (isProspect: boolean) => _bulkAction(`/api/leads/trash/empty?is_prospect=${isProspect}`, {});

export const apiBulkRestoreAgents = (ids: string[]) => _bulkAction('/api/agents/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteAgents = (ids: string[]) => _bulkAction('/api/agents/trash/bulk-permanent-delete', { ids });
export const apiEmptyAgentsTrash = () => _bulkAction('/api/agents/trash/empty', {});

export const apiBulkRestoreEvents = (ids: string[]) => _bulkAction('/api/events/trash/bulk-restore', { ids });
export const apiBulkPermanentDeleteEvents = (ids: string[]) => _bulkAction('/api/events/trash/bulk-permanent-delete', { ids });
export const apiEmptyEventsTrash = () => _bulkAction('/api/events/trash/empty', {});

// ─────────────────────────────────────────────────────────────────────────────
// ANALYTICS
// ─────────────────────────────────────────────────────────────────────────────

export type AnalyticsPeriod = 'daily' | 'weekly' | 'monthly';

export async function apiGetAnalyticsActivity(period: AnalyticsPeriod): Promise<any> {
  const response = await fetch(`${BASE_URL}/api/analytics/activity?period=${period}`, {
    headers: authHeaders(),
  });
  return handleResponse<any>(response);
}

export async function apiGetAnalyticsFunnel(days: number = 30): Promise<any> {
  const response = await fetch(`${BASE_URL}/api/analytics/funnel?days=${days}`, {
    headers: authHeaders(),
  });
  return handleResponse<any>(response);
}

export async function apiGetAnalyticsSources(days: number = 90): Promise<any> {
  const response = await fetch(`${BASE_URL}/api/analytics/sources?days=${days}`, {
    headers: authHeaders(),
  });
  return handleResponse<any>(response);
}

export async function apiGetAnalyticsOperators(period: AnalyticsPeriod): Promise<any> {
  const response = await fetch(`${BASE_URL}/api/analytics/operators?period=${period}`, {
    headers: authHeaders(),
  });
  return handleResponse<any>(response);
}