/**
 * frontend/src/components/presenters/AnalyticsPresenter.tsx
 *
 * Pure UI for the Analytics page.
 * Sections: Activity, Lead Funnel, Stage-to-Stage (two lanes), Agent Funnel,
 * Speed, Sources (sellers / listings / buyers / agents), Operators.
 *
 * Every section is scoped by the single period dropdown (Today, This Week,
 * This Month, This Year, All Time): the funnel and source windows used to be
 * hard-coded to 30/90 days while the page header claimed otherwise.
 */

import type {
  AnalyticsBuyerSourceRow,
  AnalyticsLeadTransition,
  AnalyticsListingSourceRow,
  AnalyticsPeriod,
  AnalyticsSellerSourceRow,
} from '../../api/client';
import { KANBAN_STAGES } from '../../hooks/useLeads';
import {
  Alert,
  Badge,
  DataTable,
  LoadingBlock,
  PageHeader,
  SelectInput,
  StatItem,
  Stats,
  TableEmptyRow,
} from '../ui';

// Canonical stage name (single source of truth in hooks/useLeads) — the funnel
// highlights the 'Under Contract' row without re-inlining the string.
const UNDER_CONTRACT_STAGE = KANBAN_STAGES[3];

const PERIOD_OPTIONS: { value: AnalyticsPeriod; label: string }[] = [
  { value: 'daily', label: 'Today' },
  { value: 'weekly', label: 'This Week' },
  { value: 'monthly', label: 'This Month' },
  { value: 'yearly', label: 'This Year' },
  { value: 'all', label: 'All Time' },
];

function periodLabel(period: AnalyticsPeriod): string {
  return PERIOD_OPTIONS.find((o) => o.value === period)?.label ?? 'This Month';
}

interface AnalyticsPresenterProps {
  period: AnalyticsPeriod;
  setPeriod: (p: AnalyticsPeriod) => void;
  activity: any | null;
  funnel: any | null;
  sources: any | null;
  operators: any | null;
  error: string | null;
  isLoading: boolean;
}

function pct(value: number): string {
  // analytics endpoints are typed `any`; a missing/renamed rate would render
  // "NaN%" instead of failing loudly.
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function fmtDuration(seconds: number): string {
  // A missing value (null/undefined) is a data gap, not a zero-second call —
  // distinguish it from a genuine 0 so absent data is visible.
  if (seconds === null || seconds === undefined) return '—';
  if (!seconds) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtHours(hours: number | null): string {
  if (hours === null || hours === undefined) return '—';
  if (hours < 24) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

function fmtDays(days: number | null): string {
  if (days === null || days === undefined) return '—';
  return `${days.toFixed(1)}d`;
}

function groupTransitions(
  transitions: AnalyticsLeadTransition[],
): { lane: string; edges: AnalyticsLeadTransition[] }[] {
  const order: string[] = [];
  const buckets = new Map<string, AnalyticsLeadTransition[]>();
  for (const t of transitions) {
    if (!buckets.has(t.lane)) {
      buckets.set(t.lane, []);
      order.push(t.lane);
    }
    buckets.get(t.lane)!.push(t);
  }
  return order.map((lane) => ({ lane, edges: buckets.get(lane) ?? [] }));
}

export function AnalyticsPresenter(props: AnalyticsPresenterProps) {
  const { period, setPeriod, activity, funnel, sources, operators, error, isLoading } = props;

  if (isLoading) {
    return <LoadingBlock />;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  const label = periodLabel(period);
  const transitions = groupTransitions(funnel?.lead_transitions ?? []);
  const sellerSources: AnalyticsSellerSourceRow[] = sources?.seller_sources ?? [];
  const listingSources: AnalyticsListingSourceRow[] = sources?.listing_sources ?? [];
  const buyerSources: AnalyticsBuyerSourceRow[] = sources?.buyer_sources ?? [];

  return (
    <div class="space-y-10">
      {/* ── Header + Period Dropdown ───────────────────────────── */}
      <PageHeader
        title="Analytics"
        actions={
          <SelectInput
            aria-label="Analytics period"
            data-testid="analytics-period"
            class="select-sm w-40"
            value={period}
            onChange={(e) => setPeriod((e.target as HTMLSelectElement).value as AnalyticsPeriod)}
          >
            {PERIOD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectInput>
        }
      />

      {/* ── Activity Section ───────────────────────────────────── */}
      {activity && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Activity — {label}</h2>

          <Stats>
            <StatItem
              title="Dials"
              value={activity.calls.total_dials}
              desc={`${activity.calls.prospect_dials} prospects · ${activity.calls.agent_dials} agents`}
              variant="primary"
            />
            <StatItem
              title="Conversations"
              value={activity.calls.conversations}
              desc={`${pct(activity.calls.contact_rate)} contact rate · avg ${fmtDuration(activity.calls.avg_conversation_seconds)}`}
              variant="secondary"
            />
            <StatItem
              title="Offers Submitted"
              value={activity.offers.offers_submitted}
              desc={`${activity.offers.drafts_sent} drafts · ${activity.offers.offers_sent} envelopes sent`}
              variant="accent"
            />
            <StatItem
              title="Drafts Sent"
              value={activity.offers.drafts_sent}
              desc={label.toLowerCase()}
              variant="accent"
            />
            <StatItem
              title="Verbal Offers"
              value={activity.offers.verbal_offers_given ?? 0}
              desc={label.toLowerCase()}
              variant="accent"
            />
            <StatItem
              title="Contracts Signed"
              value={activity.offers.contracts_signed}
              desc={label.toLowerCase()}
              variant="success"
            />
          </Stats>

          <Stats>
            <StatItem compact title="Agents Scraped" value={activity.sourcing.agents_scraped} />
            <StatItem compact title="Prospects Imported" value={activity.sourcing.prospects_imported} />
            <StatItem
              compact
              title="SMS Sent"
              value={activity.sourcing.sms_sent}
              desc={`${activity.sourcing.sms_failed} failed`}
            />
            <StatItem
              compact
              title="Inbound Calls"
              value={activity.calls.inbound_calls}
              desc={`${activity.calls.missed_inbound} missed · ${activity.calls.vm_drops} VM drops`}
            />
            <StatItem
              compact
              title="Follow-ups"
              value={activity.scheduling.followups_scheduled}
              desc={`${activity.scheduling.followups_completed} completed · ${activity.scheduling.followups_overdue} overdue`}
            />
          </Stats>
        </section>
      )}

      {/* ── Lead Funnel ────────────────────────────────────────── */}
      {funnel && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Lead Funnel — {label}</h2>
          <p class="text-sm text-base-content/60">
            Leads acquired in this period. "Entries" counts those that reached the
            stage; "Currently In Stage" is a live snapshot of all leads.
          </p>

          <DataTable
            head={
              <>
                <th>Stage</th>
                <th>Currently In Stage</th>
                <th>Entries (period)</th>
                <th>Unique Leads</th>
              </>
            }
          >
            {funnel.lead_funnel.map((s: any) => (
              <tr key={s.stage} class={s.stage === UNDER_CONTRACT_STAGE ? 'font-bold' : ''}>
                <td>{s.stage}</td>
                <td>{s.current_count}</td>
                <td>{s.entries}</td>
                <td>{s.unique_leads}</td>
              </tr>
            ))}
          </DataTable>

          <h3 class="text-lg font-bold mt-4">Stage-to-Stage Conversion</h3>
          {transitions.length === 0 && (
            <Alert>No leads acquired in this period, so there are no transitions yet.</Alert>
          )}
          {transitions.map((group) => (
            <div key={group.lane} class="space-y-3">
              <h4 class="text-sm font-semibold uppercase tracking-wide text-base-content/60">
                {group.lane}
              </h4>
              {group.edges.map((c) => (
                <div key={`${c.from_stage}-${c.to_stage}`}>
                  <div class="flex justify-between text-sm mb-1">
                    <span class="flex items-center gap-2">
                      {c.from_stage} → {c.to_stage}
                      {c.skips_stage && (
                        <Badge variant="warning" size="sm">skips a stage</Badge>
                      )}
                    </span>
                    <span class="font-semibold">
                      {c.converted} of {c.base} leads · {pct(c.rate)}
                    </span>
                  </div>
                  <progress
                    class="progress progress-primary w-full"
                    value={c.rate * 100}
                    max="100"
                    role="progressbar"
                  ></progress>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {/* ── Agent Funnel + Speed ───────────────────────────────── */}
      {funnel && (
        <section class="grid gap-6 lg:grid-cols-2">
          <div class="space-y-4">
            <h2 class="text-2xl font-bold">Agent Pipeline</h2>
            <Stats responsive="none" class="stats-vertical">
              {funnel.agent_funnel.map((s: any) => (
                <StatItem
                  key={s.status}
                  compact
                  title={s.status}
                  value={s.current_count}
                  desc={`${s.transitions_in} transitions in (period)`}
                />
              ))}
              <StatItem
                compact
                title="Pocket Listings / Active Agent"
                value={(funnel.pocket_listings_per_active_agent ?? 0).toFixed(2)}
              />
            </Stats>
          </div>

          <div class="space-y-4">
            <h2 class="text-2xl font-bold">Speed</h2>
            <Stats responsive="none" class="stats-vertical">
              <StatItem
                compact
                title="Median Time to First Call"
                value={fmtHours(funnel.speed.median_hours_to_first_call)}
              />
              <StatItem
                compact
                title="Median Time to Draft"
                value={fmtDays(funnel.speed.median_days_to_draft)}
              />
              <StatItem
                compact
                title="Median Draft → Offer"
                value={fmtDays(funnel.speed.median_days_draft_to_offer)}
              />
              <StatItem
                compact
                title="Median Time to Offer (total)"
                value={fmtDays(funnel.speed.median_days_to_offer)}
              />
              <StatItem
                compact
                title="Median Offer → Contract"
                value={fmtDays(funnel.speed.median_days_offer_to_contract)}
              />
            </Stats>
          </div>
        </section>
      )}

      {/* ── Seller Sources ─────────────────────────────────────── */}
      {sources && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Seller Source ROI — {label}</h2>
          <p class="text-sm text-base-content/60">
            Off-market and inbound sellers. This is the only population sent
            offers without a listing agent.
          </p>
          <DataTable
            head={
              <>
                <th>Source</th>
                <th>Leads</th>
                <th>Dials</th>
                <th>Contact Rate</th>
                <th>Drafts</th>
                <th>Offers</th>
                <th>Offer Rate</th>
                <th>Contracts</th>
                <th>Contract Rate</th>
                <th>Avg Days to Offer</th>
              </>
            }
          >
            {sellerSources.length === 0 && (
              <TableEmptyRow colSpan={10} message="No seller leads in this period." />
            )}
            {sellerSources.map((s) => (
              <tr key={s.lead_source}>
                <td class="font-semibold">{s.lead_source}</td>
                <td>{s.leads}</td>
                <td>{s.dials}</td>
                <td>{pct(s.contact_rate)}</td>
                <td>{s.drafts}</td>
                <td>{s.offers}</td>
                <td>{pct(s.offer_rate)}</td>
                <td class="font-bold">{s.contracts}</td>
                <td>{pct(s.contract_rate)}</td>
                <td>{fmtDays(s.avg_days_to_offer)}</td>
              </tr>
            ))}
          </DataTable>
        </section>
      )}

      {/* ── Listing Sources ────────────────────────────────────── */}
      {sources && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Listing Source ROI — {label}</h2>
          <p class="text-sm text-base-content/60">
            Agent pocket / on-market listings. Calls are made through the agent
            dialer and logged against the agent, so this table has no dial count.
          </p>
          <DataTable
            head={
              <>
                <th>Source</th>
                <th>Listings</th>
                <th>Drafts</th>
                <th>Draft Rate</th>
                <th>Offers</th>
                <th>Draft → Offer</th>
                <th>Contracts</th>
                <th>Contract Rate</th>
                <th>Avg Listing → Draft</th>
                <th>Avg Draft → Offer</th>
              </>
            }
          >
            {listingSources.length === 0 && (
              <TableEmptyRow colSpan={10} message="No listings in this period." />
            )}
            {listingSources.map((s) => (
              <tr key={s.lead_source}>
                <td class="font-semibold">{s.lead_source}</td>
                <td>{s.listings}</td>
                <td>{s.drafts}</td>
                <td>{pct(s.draft_rate)}</td>
                <td>{s.offers}</td>
                <td>{pct(s.draft_to_offer_rate)}</td>
                <td class="font-bold">{s.contracts}</td>
                <td>{pct(s.contract_rate)}</td>
                <td>{fmtDays(s.avg_days_listing_to_draft)}</td>
                <td>{fmtDays(s.avg_days_draft_to_offer)}</td>
              </tr>
            ))}
          </DataTable>
        </section>
      )}

      {/* ── Buyer Sources ──────────────────────────────────────── */}
      {sources && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Buyer Source ROI — {label}</h2>
          <p class="text-sm text-base-content/60">
            Buyer-list contacts. These leads are never sent seller offers; the
            goal is qualifying them into the buyers table.
          </p>
          <DataTable
            head={
              <>
                <th>Source</th>
                <th>Buyer Contacts</th>
                <th>Dials</th>
                <th>Contact Rate</th>
                <th>Qualified Buyers</th>
                <th>Qualification Rate</th>
              </>
            }
          >
            {buyerSources.length === 0 && (
              <TableEmptyRow colSpan={6} message="No buyer contacts in this period." />
            )}
            {buyerSources.map((s) => (
              <tr key={s.lead_source}>
                <td class="font-semibold">{s.lead_source}</td>
                <td>{s.buyer_contacts}</td>
                <td>{s.dials}</td>
                <td>{pct(s.contact_rate)}</td>
                <td class="font-bold">{s.qualified_buyers}</td>
                <td>{pct(s.qualification_rate)}</td>
              </tr>
            ))}
          </DataTable>
        </section>
      )}

      {/* ── Agent Sources ──────────────────────────────────────── */}
      {sources && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Agent Source ROI — {label}</h2>
          <DataTable
            head={
              <>
                <th>Source</th>
                <th>Agents</th>
                <th>Dials</th>
                <th>Contact Rate</th>
                <th>Nurture</th>
                <th>Active Deals</th>
                <th>Conv. Rate</th>
              </>
            }
          >
            {(sources.agent_sources ?? []).length === 0 && (
              <TableEmptyRow colSpan={7} message="No agents in this period." />
            )}
            {(sources.agent_sources ?? []).map((s: any) => (
              <tr key={s.source}>
                <td class="font-semibold">{s.source}</td>
                <td>{s.agents}</td>
                <td>{s.dials}</td>
                <td>{pct(s.contact_rate)}</td>
                <td>{s.nurtured}</td>
                <td class="font-bold">{s.active_deals}</td>
                <td>{pct(s.conversion_rate)}</td>
              </tr>
            ))}
          </DataTable>
        </section>
      )}

      {/* ── Operators Leaderboard ──────────────────────────────── */}
      {operators && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Operator Leaderboard — {label}</h2>
          <DataTable
            head={
              <>
                <th>Operator</th>
                <th>Dials</th>
                <th>Conversations</th>
                <th>Contact Rate</th>
                <th>Avg Call</th>
                <th>Follow-ups</th>
                <th>Offers</th>
                <th>Contracts</th>
              </>
            }
          >
            {operators.operators.length === 0 && (
              <TableEmptyRow colSpan={8} message="No operator activity in this period." />
            )}
            {operators.operators.map((o: any) => (
              <tr key={o.operator_id}>
                <td class="font-semibold">{o.operator_id}</td>
                <td>{o.dials}</td>
                <td>{o.conversations}</td>
                <td>{pct(o.contact_rate)}</td>
                <td>{fmtDuration(o.avg_conversation_seconds)}</td>
                <td>{o.followups_scheduled}</td>
                <td>{o.offers_submitted}</td>
                <td class="font-bold">{o.contracts_signed}</td>
              </tr>
            ))}
          </DataTable>
        </section>
      )}
    </div>
  );
}