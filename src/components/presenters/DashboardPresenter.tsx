/**
 * frontend/src/components/presenters/DashboardPresenter.tsx
 *
 * Pure UI: renders metrics stats, today's battle plan, and recent activity
 * in a responsive grid layout for a professional dashboard reading experience.
 * Built on the unified ui/ design-system primitives.
 */

import type { ComponentChildren } from 'preact';
import { formatTime } from '../../lib/format';
import type { CalendarDayItem, Lead } from '../../lib/types';
import type { AnalyticsActivityResponse } from '../../api/client';
import type { CommitmentSummary } from '../../lib/timeline';
import { CommitmentDueSummary } from './CommitmentDueSummary';
import { CallButton } from '../common/CallButton';
import { KANBAN_STAGES } from '../../hooks/useLeads';
import {
  Alert,
  Badge,
  ButtonGroup,
  Card,
  CardBody,
  CardTitle,
  LoadingBlock,
  PageHeader,
  StatItem,
  Stats,
} from '../ui';

// Canonical stage name (single source of truth in hooks/useLeads) — the Recent
// Activity badge labels an offer-submitted lead without re-inlining the string.
const OFFER_SUBMITTED_STAGE = KANBAN_STAGES[2];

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
  activity?: AnalyticsActivityResponse | null;
  rightColumnChildren?: ComponentChildren;
  /** Open the linked lead/agent/buyer profile from a reminder. */
  onViewDetails?: (event: CalendarDayItem) => void;
  commitmentSummary?: CommitmentSummary | null;
  commitmentSummaryLoading?: boolean;
  commitmentSummaryError?: string | null;
}

export function DashboardPresenter(props: DashboardPresenterProps) {
  const { data, error, isLoading, timeframe, setTimeframe, todaysFollowUps, recentActivity, activity, rightColumnChildren, onViewDetails, commitmentSummary, commitmentSummaryLoading, commitmentSummaryError } = props;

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
          Resets at {formatTime(data.reset_at)}
        </p>
      )}

      {/* ── Activity Strip (timeframe-scoped) ────────────────── */}
      {activity && (() => {
        const c = activity.calls;
        const buyerDials = c.buyer_dials ?? 0;
        const combinedCalls = c.combined_calls ?? (c.total_dials + c.inbound_calls);
        const combinedRate = c.combined_conversation_rate ?? c.contact_rate ?? 0;
        return (
        <Stats responsive="sm">
          <StatItem
            compact
            title="Dials"
            value={c.total_dials}
            desc={`${c.prospect_dials} prospects · ${c.agent_dials} agents · ${buyerDials} buyers`}
            tooltip="Total outbound dials in the selected timeframe. Prospect, agent and buyer categories are mutually exclusive and sum to this total."
          />
          <StatItem
            compact
            title="Combined Calls"
            value={combinedCalls}
            desc={`${c.total_dials} outbound · ${c.inbound_calls} inbound`}
            tooltip="All outbound dials plus all inbound calls in the selected timeframe."
          />
          <StatItem
            compact
            title="Conversations"
            value={c.conversations}
            desc={`${(combinedRate * 100).toFixed(1)}% combined conversation rate`}
            tooltip="Qualifying conversations in either direction (duration > 30s, excluding No Answer/VM Drop/busy/missed) divided by combined calls — a duration-based estimate."
          />
          <StatItem
            compact
            title="Drafts Sent"
            value={activity.offers.drafts_sent}
          />
          <StatItem
            compact
            title="Follow-ups Scheduled"
            value={activity.scheduling.followups_scheduled}
            desc={`${activity.scheduling.followups_overdue} overdue`}
          />
        </Stats>
        );
      })()}

      {/* ── Two-column: Battle Plan + Recent Activity ────────── */}
      <div class="grid gap-6 lg:grid-cols-2">
        {/* ── Left: Today's Battle Plan ──────────────────────── */}
        {todaysFollowUps !== null && (
          <Card class="shadow-md min-w-0">
            <CardBody>
              <CardTitle>Today's Battle Plan</CardTitle>

              {todaysFollowUps.length === 0 ? (
                <p class="text-base-content/50 py-4">No follow-ups scheduled for today.</p>
              ) : (
                <div class="mt-2 space-y-2">
                  {todaysFollowUps.map((event: any) => {
                    const isBuyerEvent = event.buyer_id != null;
                    const isAgentEvent = !isBuyerEvent && 'agent_id' in event && event.agent_id;
                    const title = isBuyerEvent
                      ? (event.buyer_name || 'Buyer Follow-up')
                      : isAgentEvent
                        ? event.agent_name
                        : event.address;
                    const phone = isBuyerEvent
                      ? event.buyer_phone
                      : isAgentEvent
                        ? event.agent_phone
                        : (event.owner_phone || null);
                    const hasOwner = event.buyer_id != null || event.agent_id != null || event.lead_id != null;
                    const status = event.status ?? 'Pending';
                    const isCompleted = status === 'Completed';
                    const isCanceled = status === 'Canceled';
                    return (
                      <div
                        key={event.id}
                        class={`flex items-center justify-between gap-3 rounded-box border border-base-200 px-3 py-2.5 ${isCompleted ? 'bg-base-200/40' : ''} ${isCanceled ? 'opacity-60' : ''}`}
                      >
                        <div class="min-w-0 flex-1">
                          <div class="flex items-center gap-2">
                            {isCompleted && (
                              <Badge variant="success" size="xs">✓</Badge>
                            )}
                            {isCanceled && (
                              <Badge variant="error" size="xs">Canceled</Badge>
                            )}
                            {isBuyerEvent && (
                              <Badge variant="secondary" size="xs">Buyer</Badge>
                            )}
                            {hasOwner && onViewDetails ? (
                              <button
                                type="button"
                                class={`text-left text-sm font-medium truncate hover:text-primary transition-colors ${isCanceled ? 'line-through text-base-content/50' : ''} ${isCompleted ? 'text-base-content/60' : ''}`}
                                aria-label={`View ${isBuyerEvent ? 'buyer' : isAgentEvent ? 'agent' : 'prospect'} details`}
                                data-testid={`dashboard-event-view-details-${event.id}`}
                                onClick={() => onViewDetails(event as CalendarDayItem)}
                              >
                                {title}
                              </button>
                            ) : (
                              <span
                                class={`text-sm font-medium truncate ${isCanceled ? 'line-through text-base-content/50' : ''} ${isCompleted ? 'text-base-content/60' : ''}`}
                              >
                                {title}
                              </span>
                            )}
                          </div>
                          <p class={`text-xs text-base-content/60 mt-0.5 ${isCanceled ? 'line-through' : ''}`}>
                            Scheduled at {formatTime(event.event_time)}
                          </p>
                        </div>
                        {phone && !isCanceled && (
                          <CallButton
                            phoneNumber={phone}
                            label="Call"
                            size="xs"
                            metadata={
                              isBuyerEvent
                                ? { buyerId: event.buyer_id }
                                : isAgentEvent
                                  ? { agentId: event.agent_id }
                                  : { leadId: event.lead_id || event.id }
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <CommitmentDueSummary
                summary={commitmentSummary ?? null}
                isLoading={Boolean(commitmentSummaryLoading)}
                error={commitmentSummaryError ?? null}
              />
            </CardBody>
          </Card>
        )}

        {/* ── Right: Recent Activity + extra widgets ─────────── */}
        <div class="space-y-6 min-w-0">
          {recentActivity !== null && (
            <Card class="shadow-md">
              <CardBody>
                <CardTitle>Recent Activity</CardTitle>
                {recentActivity.length === 0 ? (
                  <p class="text-sm text-base-content/50 py-2">No recent activity.</p>
                ) : (
                  <div class="divide-y divide-base-200 mt-2">
                    {recentActivity.map((lead) => (
                      <div key={lead.id} class="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                        <span class="text-sm truncate min-w-0 flex-1">{lead.address}</span>
                        {lead.offer_submitted_at ? (
                          <Badge variant="success" size="sm">
                            {OFFER_SUBMITTED_STAGE}
                          </Badge>
                        ) : (
                          <span class="text-xs text-base-content/70">{lead.kanban_stage}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          )}
          {rightColumnChildren}
        </div>
      </div>
    </div>
  );
}