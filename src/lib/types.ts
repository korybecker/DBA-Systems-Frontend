/**
 * Shared TypeScript interfaces matching the backend API responses.
 */

export interface Lead {
  id: string;
  source_url: string | null;
  address: string;
  listed_price: number | null;
  arv_override: number | null;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  lead_source: string | null;
  agent_id: string | null;
  list_id: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  dom: number | null;
  price_cuts: number[] | null;
  raw_description: string | null;
  kanban_stage: string;
  estimated_repairs: number | null;
  hvac_condition: string | null;
  roof_condition: string | null;
  motivation_level: string | null;
  offer_type: string | null;
  loi_pdf_path: string | null;
  offer_submitted_at: string | null;
  contract_signed_at: string | null;
  next_follow_up_at: string | null;
  potential_contacts: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadListResponse {
  items: Lead[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

/**
 * Event lifecycle status — mirrors the events.status CHECK constraint in
 * backend/db/connection.py and VALID_EVENT_STATUSES in backend/events/schemas.py.
 * Update every copy together.
 */
export type EventStatus = 'Pending' | 'Completed' | 'Canceled';

export interface CalendarDayItem {
  id: string;
  event_time: string;
  status: EventStatus;
  lead_id: string | null;
  agent_id: string | null;
  address: string | null;
  kanban_stage: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  listed_price: number | null;
  lead_source: string | null;
  lead_notes: string | null;
  agent_name: string | null;
  agent_phone: string | null;
  agent_email: string | null;
}

export interface CalendarResponse {
  year: number;
  month: number;
  days: Record<string, CalendarDayItem[]>;
  total_count: number;
  day_counts: Record<string, number>;
}

export interface Agent {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  state_licensed: boolean;
  license_number: string | null;
  connection_status: 'Cold' | 'Nurture' | 'Active Deals';
  last_contacted_at: string | null;
  list_id?: string | null;
  description?: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
  // From the GET /api/agents LATERAL join on the agent's latest lead
  // (property_address/property_price are also on the wire but untyped here — known drift).
  property_source_url?: string | null;
}

/**
 * Selectable pipeline statuses for an agent. 'No Answer' is a system-list
 * assignment (agent-no-answer-list), not a connection_status value — kept in
 * this union so the details modal and hooks share one vocabulary.
 */
export type AgentStatusAction = 'Cold' | 'Nurture' | 'Active Deals' | 'No Answer';

export interface Market {
  id: string;
  city: string;
  state: string;
  median_price: number;
  is_active: boolean;
}

export interface TrashEvent {
  id: string;
  lead_id: string | null;
  agent_id: string | null;
  event_time: string;
  notes: string;
  created_at: string;
}
