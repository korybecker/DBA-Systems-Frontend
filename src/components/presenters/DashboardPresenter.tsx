/**
 * frontend/src/components/presenters/DashboardPresenter.tsx
 *
 * Pure UI: renders metrics stats, today's battle plan, and recent activity.
 * Built on the unified ui/ design-system primitives.
 */

import type { CalendarDayItem, Lead } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import {
  Alert,
  Badge,
  ButtonGroup,
  Card,
  CardActions,
  CardBody,
  CardTitle,
  DataTable,
  LoadingBlock,
  PageHeader,
  StatItem,
  Stats,
} from '../ui';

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
    return <LoadingBlock />;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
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
      <PageHeader
        title="Dashboard"
        actions={
          <ButtonGroup<Timeframe>
            options={[
              { value: 'daily', label: 'Daily' },
              { value: 'monthly', label: 'Monthly' },
              { value: 'yearly', label: 'Yearly' },
            ]}
            value={timeframe}
            onChange={setTimeframe}
          />
        }
      />

      <Stats>
        <StatItem
          title={`${timeframeLabel} Offers`}
          value={offersBucket.count}
          desc={`of ${offersBucket.target} target`}
          variant="primary"
        >
          <div class="mt-2">
            <progress
              class="progress progress-primary w-full"
              value={offersBucket.progress_percent}
              max="100"
              role="progressbar"
            ></progress>
          </div>
          <div class="stat-desc mt-1">{offersBucket.progress_percent.toFixed(1)}% complete</div>
        </StatItem>

        <StatItem
          title={`${timeframeLabel} Contracts`}
          value={contractsBucket.count}
          desc={`of ${contractsBucket.target} target`}
          variant="secondary"
        >
          <div class="mt-2">
            <progress
              class="progress progress-secondary w-full"
              value={contractsBucket.progress_percent}
              max="100"
              role="progressbar"
            ></progress>
          </div>
          <div class="stat-desc mt-1">{contractsBucket.progress_percent.toFixed(1)}% complete</div>
        </StatItem>
      </Stats>

      {timeframe === 'daily' && (
        <p class="text-sm text-base-content/60">
          Resets at {new Date(data.reset_at).toLocaleTimeString()}
        </p>
      )}

      {/* ── Today's Activity Strip ───────────────────────────── */}
      {dailyActivity && (
        <Stats responsive="sm">
          <StatItem
            compact
            title="Dials Today"
            value={dailyActivity.calls.total_dials}
            desc={`${dailyActivity.calls.prospect_dials} prospects · ${dailyActivity.calls.agent_dials} agents`}
          />
          <StatItem
            compact
            title="Conversations"
            value={dailyActivity.calls.conversations}
            desc={`${(dailyActivity.calls.contact_rate * 100).toFixed(1)}% contact rate`}
          />
          <StatItem
            compact
            title="Drafts Sent"
            value={dailyActivity.offers.drafts_sent}
          />
          <StatItem
            compact
            title="Follow-ups Scheduled"
            value={dailyActivity.scheduling.followups_scheduled}
            desc={`${dailyActivity.scheduling.followups_overdue} overdue`}
          />
        </Stats>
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
                // Lifecycle display (DIAGRAMS.md 6c): completed events stay
                // visible with a checkmark; canceled ones get strikethrough.
                const status = event.status ?? 'Pending';
                const isCompleted = status === 'Completed';
                const isCanceled = status === 'Canceled';
                return (
                  <Card key={event.id} class={`shadow-md ${isCompleted ? 'bg-base-200/60' : ''} ${isCanceled ? 'opacity-70' : ''}`}>
                    <CardBody class="p-4">
                      {isCompleted && (
                        <Badge variant="success" size="sm" className="mb-1">
                          ✓ Completed
                        </Badge>
                      )}
                      {isCanceled && (
                        <Badge variant="error" size="sm" className="mb-1">
                          Canceled
                        </Badge>
                      )}
                      <CardTitle class={`${isCanceled ? 'line-through text-base-content/50' : ''} ${isCompleted ? 'text-base-content/60' : ''}`}>
                        {title}
                      </CardTitle>
                      <p class={`text-sm text-base-content/70 ${isCanceled ? 'line-through' : ''}`}>
                        Scheduled at {formatTime(event.event_time)}
                      </p>
                      {phone && !isCanceled && (
                        <CardActions class="mt-2">
                          <CallButton
                            phoneNumber={phone}
                            label="Call"
                            size="sm"
                            metadata={isAgentEvent ? { agentId: event.agent_id } : { leadId: event.lead_id || event.id }}
                          />
                        </CardActions>
                      )}
                    </CardBody>
                  </Card>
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
            <DataTable
              className="mt-4"
              head={
                <>
                  <th>Address</th>
                  <th>Stage</th>
                </>
              }
            >
              {recentActivity.map((lead) => (
                <tr key={lead.id}>
                  <td>{lead.address}</td>
                  <td>
                    {lead.offer_submitted_at ? (
                      <Badge variant="success" size="sm">
                        Offer Submitted
                      </Badge>
                    ) : (
                      <span>{lead.kanban_stage}</span>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </section>
      )}
    </div>
  );
}
