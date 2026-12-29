/**
 * frontend/src/lib/performanceQueries.ts
 *
 * Cache-key construction and scope-isolated result reuse for Phase 4
 * Performance & Analytics and the Dashboard snapshot. Keys always include the
 * organization, operator, role/authorization identity, reporting period,
 * view/operator filter, sections and tab-specific filters so cached data can
 * never cross a user, organization, scope or reporting period.
 */

import type {
  MetricGroup,
  MetricGroups,
  PerformanceQuery,
  PerformanceResponse,
} from '../api/client';
import {
  DEFAULT_QUERY_TTL_MS,
  peekQueryData,
  seedQueryData,
} from './analyticsQueryCache';

export const PERFORMANCE_CACHE_TTL_MS = DEFAULT_QUERY_TTL_MS;

interface ScopeProfileLike {
  id?: string;
  username?: string;
  role?: string;
  manager_id?: string | null;
  prospect_dialer_access?: boolean;
  agent_dialer_access?: boolean;
  buyer_dialer_access?: boolean;
  receives_inbound_calls?: boolean;
  is_demo?: boolean;
  training_restricted?: boolean;
  training_required?: boolean;
  training_qualification_required?: boolean;
  training_requalification_required?: boolean;
  qualification_status?: string;
  organization?: { id?: string; is_demo?: boolean } | null;
  organization_id?: string | null;
}

export function performanceScopeKey(
  profile: ScopeProfileLike | null | undefined,
  options: { trainingContext?: boolean } = {},
): string {
  // Include every identity/permission dimension that can change which
  // analytics rows the server is allowed to return. Authentication changes
  // also clear the cache directly; this guards profile refreshes in place.
  return JSON.stringify([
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
    profile?.training_restricted === true,
    profile?.training_required === true,
    profile?.training_requalification_required === true,
    profile?.qualification_status ?? '',
    options.trainingContext === true,
  ]);
}

function normalizeSections(sections: string | undefined): string[] {
  if (!sections) return [];
  return Array.from(
    new Set(
      sections
        .split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).sort();
}

export function performanceQueryKey(query: PerformanceQuery): string {
  return JSON.stringify([
    query.period ?? 'this_month',
    query.start_date ?? '',
    query.end_date ?? '',
    query.operator_id ?? '',
    query.view ?? 'full',
    normalizeSections(query.sections),
  ]);
}

export function performanceScopePrefix(scopeKey: string): string {
  return `perf|${scopeKey}|`;
}

export function performanceCacheKey(scopeKey: string, query: PerformanceQuery): string {
  return `${performanceScopePrefix(scopeKey)}performance|${performanceQueryKey(query)}`;
}

export function campaignsCacheKey(
  scopeKey: string,
  query: PerformanceQuery & { domain?: string },
): string {
  return `${performanceScopePrefix(scopeKey)}campaigns|${JSON.stringify([
    query.period ?? 'this_month',
    query.start_date ?? '',
    query.end_date ?? '',
    query.domain ?? 'all',
  ])}`;
}

export function cohortsCacheKey(
  scopeKey: string,
  query: PerformanceQuery & { window_days?: number },
): string {
  return `${performanceScopePrefix(scopeKey)}cohorts|${JSON.stringify([
    query.period ?? 'this_month',
    query.start_date ?? '',
    query.end_date ?? '',
    query.window_days ?? 30,
  ])}`;
}

const SCORECARD_GROUPS = new Set([
  'activity',
  'productivity',
  'conversion',
  'results',
  'dispositions',
]);

function pickGroups(
  groups: MetricGroups | null | undefined,
  allowed: Set<string>,
): MetricGroups {
  if (!groups) return {} as MetricGroups;
  const picked: Record<string, MetricGroup> = {};
  for (const [key, value] of Object.entries(groups)) {
    if (allowed.has(key)) picked[key] = value;
  }
  return picked as unknown as MetricGroups;
}

export function projectScorecardsResponse(
  full: PerformanceResponse,
  requestedSections: Set<string>,
): PerformanceResponse {
  const allowed = new Set<string>(SCORECARD_GROUPS);
  const aggregateMetrics = pickGroups(full.aggregate.metrics, allowed);
  const people = full.people.map((person) => ({
    ...person,
    metrics: person.metrics ? pickGroups(person.metrics, allowed) : person.metrics,
    role_scorecards: Object.fromEntries(
      Object.entries(person.role_scorecards ?? {}).map(([role, card]) => [
        role,
        {
          ...card,
          metric_groups: Object.fromEntries(
            Object.entries(card.metric_groups ?? {}).filter(([key]) => allowed.has(key)),
          ),
          ...(card.all_metrics
            ? { all_metrics: pickGroups(card.all_metrics, allowed) }
            : {}),
        },
      ]),
    ),
  }));
  return {
    ...full,
    sections: Array.from(requestedSections).sort(),
    aggregate: { ...full.aggregate, metrics: aggregateMetrics },
    team: full.team ? { ...full.team, metrics: aggregateMetrics } : null,
    company: full.company ? { ...full.company, metrics: aggregateMetrics } : null,
    people,
    my_scorecard: full.my_scorecard
      ? people.find((p) => p.operator_id === full.my_scorecard?.operator_id) ?? people[0] ?? null
      : null,
    single_person: full.single_person
      ? people.find((p) => p.operator_id === full.single_person?.operator_id) ?? people[0] ?? null
      : null,
    data_quality: {
      ...full.data_quality,
      metrics: requestedSections.has('data_quality')
        ? full.data_quality.metrics
        : null,
    },
  };
}

/**
 * Reuse the Dashboard's scorecards+workload response for a Performance
 * scorecards-only request in the exact same scope/period (and vice versa the
 * exact-key cache is shared through analyticsQueryCache).
 */
export function seedScorecardsFromDashboardCache(
  scopeKey: string,
  query: PerformanceQuery,
  exactKey: string,
  fetcher: (signal: AbortSignal) => Promise<PerformanceResponse>,
  ttlMs: number = PERFORMANCE_CACHE_TTL_MS,
): void {
  if (normalizeSections(query.sections).join(',') !== 'scorecards') return;
  if (query.view !== 'team' && query.view !== 'detail') return;
  if (!query.period || query.period === 'custom') return;
  if (peekQueryData<PerformanceResponse>(exactKey)) return;
  const supersetKey = performanceCacheKey(scopeKey, {
    ...query,
    sections: 'scorecards,workload',
  });
  const cached = peekQueryData<PerformanceResponse>(supersetKey);
  if (!cached) return;
  if (Date.now() - cached.updatedAt >= ttlMs) return;
  const derived = projectScorecardsResponse(cached.data, new Set(['scorecards']));
  seedQueryData(exactKey, derived, cached.updatedAt, fetcher, ttlMs);
}
