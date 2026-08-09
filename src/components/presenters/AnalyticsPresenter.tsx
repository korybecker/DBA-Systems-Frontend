/**
 * frontend/src/components/presenters/AnalyticsPresenter.tsx
 *
 * Pure UI for the Analytics page. DaisyUI / Tailwind only.
 * Sections: Activity, Lead Funnel, Agent Funnel, Speed, Sources, Operators.
 */

import type { AnalyticsPeriod } from '../../api/client';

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
  return `${(value * 100).toFixed(1)}%`;
}

function fmtDuration(seconds: number): string {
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

export function AnalyticsPresenter(props: AnalyticsPresenterProps) {
  const { period, setPeriod, activity, funnel, sources, operators, error, isLoading } = props;

  if (isLoading) {
    return (
      <div class="flex justify-center items-center h-64">
        <span class="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (error) {
    return (
      <div class="alert alert-error">
        <span>{error}</span>
      </div>
    );
  }

  const periodLabel = period === 'daily' ? 'Today' : period === 'weekly' ? 'This Week' : 'This Month';

  return (
    <div class="space-y-10">
      {/* ── Header + Period Toggle ─────────────────────────────── */}
      <div class="flex items-center justify-between">
        <h1 class="text-3xl font-bold">Analytics</h1>
        <div class="join">
          {(['daily', 'weekly', 'monthly'] as AnalyticsPeriod[]).map((p) => (
            <button
              key={p}
              class={`join-item btn btn-sm ${period === p ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setPeriod(p)}
            >
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* ── Activity Section ───────────────────────────────────── */}
      {activity && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Activity — {periodLabel}</h2>

          <div class="stats stats-vertical lg:stats-horizontal shadow w-full">
            <div class="stat">
              <div class="stat-title">Dials</div>
              <div class="stat-value text-primary">{activity.calls.total_dials}</div>
              <div class="stat-desc">
                {activity.calls.prospect_dials} prospects · {activity.calls.agent_dials} agents
              </div>
            </div>
            <div class="stat">
              <div class="stat-title">Conversations</div>
              <div class="stat-value text-secondary">{activity.calls.conversations}</div>
              <div class="stat-desc">
                {pct(activity.calls.contact_rate)} contact rate · avg {fmtDuration(activity.calls.avg_conversation_seconds)}
              </div>
            </div>
            <div class="stat">
              <div class="stat-title">Offers Submitted</div>
              <div class="stat-value text-accent">{activity.offers.offers_submitted}</div>
              <div class="stat-desc">
                {activity.offers.drafts_sent} drafts · {activity.offers.offers_sent} envelopes sent
              </div>
            </div>
            <div class="stat">
              <div class="stat-title">Contracts Signed</div>
              <div class="stat-value text-success">{activity.offers.contracts_signed}</div>
              <div class="stat-desc">{periodLabel.toLowerCase()}</div>
            </div>
          </div>

          <div class="stats stats-vertical lg:stats-horizontal shadow w-full">
            <div class="stat">
              <div class="stat-title">Agents Scraped</div>
              <div class="stat-value text-lg">{activity.sourcing.agents_scraped}</div>
            </div>
            <div class="stat">
              <div class="stat-title">Prospects Imported</div>
              <div class="stat-value text-lg">{activity.sourcing.prospects_imported}</div>
            </div>
            <div class="stat">
              <div class="stat-title">SMS Sent</div>
              <div class="stat-value text-lg">{activity.sourcing.sms_sent}</div>
              <div class="stat-desc">{activity.sourcing.sms_failed} failed</div>
            </div>
            <div class="stat">
              <div class="stat-title">Inbound Calls</div>
              <div class="stat-value text-lg">{activity.calls.inbound_calls}</div>
              <div class="stat-desc">{activity.calls.missed_inbound} missed · {activity.calls.vm_drops} VM drops</div>
            </div>
            <div class="stat">
              <div class="stat-title">Follow-ups</div>
              <div class="stat-value text-lg">{activity.scheduling.followups_scheduled}</div>
              <div class="stat-desc">
                {activity.scheduling.followups_completed} completed · {activity.scheduling.followups_overdue} overdue
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Lead Funnel ────────────────────────────────────────── */}
      {funnel && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Lead Funnel — Last {funnel.days} Days</h2>

          <div class="overflow-x-auto">
            <table class="table table-zebra w-full">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Currently In Stage</th>
                  <th>Entries (window)</th>
                  <th>Unique Leads</th>
                </tr>
              </thead>
              <tbody>
                {funnel.lead_funnel.map((s: any) => (
                  <tr key={s.stage} class={s.stage === 'Under Contract' ? 'font-bold' : ''}>
                    <td>{s.stage}</td>
                    <td>{s.current_count}</td>
                    <td>{s.entries}</td>
                    <td>{s.unique_leads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 class="text-lg font-bold mt-4">Stage-to-Stage Conversion</h3>
          <div class="space-y-3">
            {funnel.lead_conversions.map((c: any) => (
              <div key={`${c.from_stage}-${c.to_stage}`}>
                <div class="flex justify-between text-sm mb-1">
                  <span>{c.from_stage} → {c.to_stage}</span>
                  <span class="font-semibold">{c.converted} leads · {pct(c.rate)}</span>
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
        </section>
      )}

      {/* ── Agent Funnel + Speed ───────────────────────────────── */}
      {funnel && (
        <section class="grid gap-6 lg:grid-cols-2">
          <div class="space-y-4">
            <h2 class="text-2xl font-bold">Agent Pipeline</h2>
            <div class="stats stats-vertical shadow w-full">
              {funnel.agent_funnel.map((s: any) => (
                <div class="stat" key={s.status}>
                  <div class="stat-title">{s.status}</div>
                  <div class="stat-value text-lg">{s.current_count}</div>
                  <div class="stat-desc">{s.transitions_in} transitions in (window)</div>
                </div>
              ))}
              <div class="stat">
                <div class="stat-title">Pocket Listings / Active Agent</div>
                <div class="stat-value text-lg">{funnel.pocket_listings_per_active_agent.toFixed(2)}</div>
              </div>
            </div>
          </div>

          <div class="space-y-4">
            <h2 class="text-2xl font-bold">Speed</h2>
            <div class="stats stats-vertical shadow w-full">
              <div class="stat">
                <div class="stat-title">Median Time to First Call</div>
                <div class="stat-value text-lg">{fmtHours(funnel.speed.median_hours_to_first_call)}</div>
              </div>
              <div class="stat">
                <div class="stat-title">Median Time to Offer</div>
                <div class="stat-value text-lg">{fmtDays(funnel.speed.median_days_to_offer)}</div>
              </div>
              <div class="stat">
                <div class="stat-title">Median Offer → Contract</div>
                <div class="stat-value text-lg">{fmtDays(funnel.speed.median_days_offer_to_contract)}</div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Sources ────────────────────────────────────────────── */}
      {sources && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Source ROI — Last {sources.days} Days</h2>
          <div class="overflow-x-auto">
            <table class="table table-zebra w-full">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Leads</th>
                  <th>Dials</th>
                  <th>Contact Rate</th>
                  <th>Offers</th>
                  <th>Offer Rate</th>
                  <th>Contracts</th>
                  <th>Contract Rate</th>
                  <th>Avg Days to Offer</th>
                </tr>
              </thead>
              <tbody>
                {sources.sources.length === 0 && (
                  <tr><td colSpan={9} class="text-center text-base-content/50">No leads in window.</td></tr>
                )}
                {sources.sources.map((s: any) => (
                  <tr key={s.lead_source}>
                    <td class="font-semibold">{s.lead_source}</td>
                    <td>{s.leads}</td>
                    <td>{s.dials}</td>
                    <td>{pct(s.contact_rate)}</td>
                    <td>{s.offers}</td>
                    <td>{pct(s.offer_rate)}</td>
                    <td class="font-bold">{s.contracts}</td>
                    <td>{pct(s.contract_rate)}</td>
                    <td>{fmtDays(s.avg_days_to_offer)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ── Operators Leaderboard ──────────────────────────────── */}
      {operators && (
        <section class="space-y-4">
          <h2 class="text-2xl font-bold">Operator Leaderboard — {periodLabel}</h2>
          <div class="overflow-x-auto">
            <table class="table table-zebra w-full">
              <thead>
                <tr>
                  <th>Operator</th>
                  <th>Dials</th>
                  <th>Conversations</th>
                  <th>Contact Rate</th>
                  <th>Avg Call</th>
                  <th>Follow-ups</th>
                  <th>Offers</th>
                  <th>Contracts</th>
                </tr>
              </thead>
              <tbody>
                {operators.operators.length === 0 && (
                  <tr><td colSpan={8} class="text-center text-base-content/50">No operator activity in window.</td></tr>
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
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
