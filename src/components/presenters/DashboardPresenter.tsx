/**
 * frontend/src/components/presenters/DashboardPresenter.tsx
 *
 * Pure UI: renders metrics stats, today's battle plan, and recent activity.
 * Uses strictly DaisyUI and Tailwind CSS classes.
 */

import type { CalendarDayItem, Lead } from '../../lib/types';
import { CallButton } from '../common/CallButton';

interface TimeBucket {
  count: number;
  target: number;
  progress_percent: number;
}

interface MetricsResponse {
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

type Timeframe = 'daily' | 'monthly' | 'yearly';

interface DashboardPresenterProps {
  data: MetricsResponse | null;
  error: string | null;
  isLoading: boolean;
  timeframe: Timeframe;
  setTimeframe: (t: Timeframe) => void;
  todaysFollowUps: CalendarDayItem[] | null;
  recentActivity: Lead[] | null;
  dailyActivity?: any | null;
}

function formatTime(isoString: string): string {
  const dt = new Date(isoString);
  const hours = String(dt.getUTCHours()).padStart(2, '0');
  const minutes = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function DashboardPresenter(props: DashboardPresenterProps) {
  const { data, error, isLoading, timeframe, setTimeframe, todaysFollowUps, recentActivity, dailyActivity } = props;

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

  if (!data) {
    return null;
  }

  const offersBucket = data.offers[timeframe];
  const contractsBucket = data.contracts[timeframe];
  const timeframeLabel = timeframe === 'daily' ? 'Daily' : timeframe === 'monthly' ? 'Monthly' : 'Yearly';

  return (
    <div class="space-y-6">
      {/* ── Metrics Section ──────────────────────────────────── */}
      <div class="flex items-center justify-between">
        <h1 class="text-3xl font-bold">Dashboard</h1>
        <div class="join">
          <button
            class={`join-item btn btn-sm ${timeframe === 'daily' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTimeframe('daily')}
          >
            Daily
          </button>
          <button
            class={`join-item btn btn-sm ${timeframe === 'monthly' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTimeframe('monthly')}
          >
            Monthly
          </button>
          <button
            class={`join-item btn btn-sm ${timeframe === 'yearly' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTimeframe('yearly')}
          >
            Yearly
          </button>
        </div>
      </div>

      <div class="stats stats-vertical lg:stats-horizontal shadow w-full">
        <div class="stat">
          <div class="stat-title">{timeframeLabel} Offers</div>
          <div class="stat-value text-primary">{offersBucket.count}</div>
          <div class="stat-desc">of {offersBucket.target} target</div>
          <div class="mt-2">
            <progress
              class="progress progress-primary w-full"
              value={offersBucket.progress_percent}
              max="100"
              role="progressbar"
            ></progress>
          </div>
          <div class="stat-desc mt-1">{offersBucket.progress_percent.toFixed(1)}% complete</div>
        </div>

        <div class="stat">
          <div class="stat-title">{timeframeLabel} Contracts</div>
          <div class="stat-value text-secondary">{contractsBucket.count}</div>
          <div class="stat-desc">of {contractsBucket.target} target</div>
          <div class="mt-2">
            <progress
              class="progress progress-secondary w-full"
              value={contractsBucket.progress_percent}
              max="100"
              role="progressbar"
            ></progress>
          </div>
          <div class="stat-desc mt-1">{contractsBucket.progress_percent.toFixed(1)}% complete</div>
        </div>
      </div>

      {timeframe === 'daily' && (
        <p class="text-sm text-base-content/60">
          Resets at {new Date(data.reset_at).toLocaleTimeString()}
        </p>
      )}

      {/* ── Today's Activity Strip ───────────────────────────── */}
      {dailyActivity && (
        <div class="stats stats-vertical sm:stats-horizontal shadow w-full">
          <div class="stat py-3">
            <div class="stat-title">Dials Today</div>
            <div class="stat-value text-lg">{dailyActivity.calls.total_dials}</div>
            <div class="stat-desc">
              {dailyActivity.calls.prospect_dials} prospects · {dailyActivity.calls.agent_dials} agents
            </div>
          </div>
          <div class="stat py-3">
            <div class="stat-title">Conversations</div>
            <div class="stat-value text-lg">{dailyActivity.calls.conversations}</div>
            <div class="stat-desc">{(dailyActivity.calls.contact_rate * 100).toFixed(1)}% contact rate</div>
          </div>
          <div class="stat py-3">
            <div class="stat-title">Drafts Sent</div>
            <div class="stat-value text-lg">{dailyActivity.offers.drafts_sent}</div>
          </div>
          <div class="stat py-3">
            <div class="stat-title">Follow-ups Scheduled</div>
            <div class="stat-value text-lg">{dailyActivity.scheduling.followups_scheduled}</div>
            <div class="stat-desc">{dailyActivity.scheduling.followups_overdue} overdue</div>
          </div>
        </div>
      )}

      {/* ── Today's Battle Plan ──────────────────────────────── */}
      {todaysFollowUps !== null && (
        <section>
          <h2 class="text-2xl font-bold">Today's Battle Plan</h2>

          {todaysFollowUps.length === 0 ? (
            <p class="text-base-content/50 py-4">No follow-ups scheduled for today.</p>
          ) : (
            <div class="grid gap-4 mt-4">
              {todaysFollowUps.map((event: any) => {
                const isAgentEvent = 'agent_id' in event && event.agent_id;
                const title = isAgentEvent ? event.agent_name : event.address;
                const phone = isAgentEvent ? event.agent_phone : (event.owner_phone || null);
                return (
                  <div key={event.id} class="card bg-base-100 shadow-md">
                    <div class="card-body p-4">
                      <h3 class="card-title text-lg">{title}</h3>
                      <p class="text-sm text-base-content/70">
                        Scheduled at {formatTime(event.event_time)}
                      </p>
                      {phone && (
                        <div class="card-actions mt-2">
                          <CallButton
                            phoneNumber={phone}
                            label="Call"
                            size="sm"
                            metadata={isAgentEvent ? { agentId: event.agent_id } : { leadId: event.lead_id || event.id }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ── Recent Activity ──────────────────────────────────── */}
      {recentActivity !== null && (
        <section>
          <h2 class="text-2xl font-bold">Recent Activity</h2>

          {recentActivity.length === 0 ? (
            <p class="text-base-content/50 py-4">No recent activity.</p>
          ) : (
            <div class="overflow-x-auto mt-4">
              <table class="table table-zebra w-full">
                <thead>
                  <tr>
                    <th>Address</th>
                    <th>Stage</th>
                  </tr>
                </thead>
                <tbody>
                  {recentActivity.map((lead) => (
                    <tr key={lead.id}>
                      <td>{lead.address}</td>
                      <td>
                        {lead.offer_submitted_at ? (
                          <span class="badge badge-success badge-sm">
                            Offer Submitted
                          </span>
                        ) : (
                          <span>{lead.kanban_stage}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
