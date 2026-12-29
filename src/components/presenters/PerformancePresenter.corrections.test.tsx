/**
 * frontend/src/components/presenters/PerformancePresenter.corrections.test.tsx
 *
 * Focused frontend regressions for the second Phase 4 correction pass:
 * role defaults, financial completeness rendering, role-specific team values,
 * inactive retention, and non-misleading acquisition funnel presentation.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/preact';
import { PerformancePresenter, type PerformancePresenterProps } from './PerformancePresenter';
import { defaultTabForRole } from '../../hooks/usePerformance';
import type {
  MetricGroups,
  MetricValue,
  PerformancePerson,
  PerformanceResponse,
  RoleScorecard,
} from '../../api/client';

function metric(key: string, value: number | null, extra: Partial<MetricValue> = {}): MetricValue {
  return {
    key,
    label: key.replace(/_/g, ' '),
    unit: 'count',
    value,
    available: value !== null || extra.completeness === 'unknown',
    basis: 'recorded',
    ...extra,
  };
}

function emptyGroups(): MetricGroups {
  return {
    activity: {},
    productivity: {},
    conversion: {},
    results: {},
    dispositions: {},
    workload: {},
    relationships: {},
    data_quality: {},
  };
}

function person(operatorId: string, name: string, roles: string[], scorecards: Record<string, RoleScorecard>, overall?: Partial<MetricGroups>, inactive = false): PerformancePerson {
  const groups = emptyGroups();
  if (overall) {
    for (const [k, v] of Object.entries(overall)) {
      if (v) groups[k as keyof MetricGroups] = v;
    }
  }
  return {
    operator_id: operatorId,
    username: operatorId,
    name,
    role: 'employee',
    is_active: !inactive,
    current_roles: roles,
    current_role_labels: roles.map((r) => r.replace(/_/g, ' ')),
    role_history_coverage: true,
    role_scorecards: scorecards,
    metrics: groups,
    raw_counts: {},
  };
}

function roleCard(role: string, label: string, groups: Record<string, Record<string, MetricValue>>): RoleScorecard {
  return {
    role,
    label,
    is_current: true,
    metric_groups: groups,
    all_metrics: emptyGroups(),
  };
}

function response(overrides: Partial<PerformanceResponse> = {}): PerformanceResponse {
  const basePerson = person('p1', 'Alex Rep', ['acquisitions_appointment_setter'], {});
  return {
    phase4: true,
    generated_at: new Date().toISOString(),
    period: {
      key: 'this_month', label: 'This Month', timezone: 'America/New_York',
      start: '', end: '', start_date: '2026-12-01', end_date: '2026-12-31', is_complete: false,
    },
    settings: {
      timezone: 'America/New_York',
      ranking_thresholds: { valid_attempts: 20, human_contacts: 20, meaningful_conversations: 20, eligible_appointments: 10, eligible_offers: 5 },
      workload_thresholds: { unworked_business_days: 2, worked_decision_business_days: 3 },
      cohort_windows: [30, 60, 90],
    },
    scope: { is_admin: true, is_manager: false, visible_operator_ids: ['p1'], person_count: 1 },
    people: [basePerson],
    my_scorecard: basePerson,
    aggregate: { metrics: emptyGroups(), raw_counts: {} },
    team: null,
    company: { people_count: 1, metrics: emptyGroups() },
    unattributed: {},
    data_quality: { notes: ['note'], metrics: {} },
    ...overrides,
  };
}

function props(overrides: Partial<PerformancePresenterProps> = {}): PerformancePresenterProps {
  const data = response();
  return {
    isAdmin: true,
    isManager: false,
    role: 'admin',
    period: 'this_month',
    setPeriod: vi.fn(),
    startDate: '',
    setStartDate: vi.fn(),
    endDate: '',
    setEndDate: vi.fn(),
    tab: 'company',
    setTab: vi.fn(),
    data,
    operatorDetail: null,
    operatorDetailLoading: false,
    loadOperatorDetail: vi.fn(),
    clearOperatorDetail: vi.fn(),
    registry: null,
    campaigns: null,
    cohorts: null,
    cohortWindow: 30,
    setCohortWindow: vi.fn(),
    campaignDomain: 'all',
    setCampaignDomain: vi.fn(),
    drilldown: null,
    drilldownLoading: false,
    openDrilldown: vi.fn(),
    closeDrilldown: vi.fn(),
    saveSettings: vi.fn(async () => {}),
    settingsSaving: false,
    error: null,
    isLoading: false,
    loadingSecondary: false,
    refresh: vi.fn(),
    ...overrides,
  };
}

describe('Phase 4 correction frontend regressions', () => {
  it('defaults admins to Company, managers to Team, employees to Personal', () => {
    expect(defaultTabForRole('admin')).toBe('company');
    expect(defaultTabForRole('manager')).toBe('team');
    expect(defaultTabForRole('employee')).toBe('personal');
    expect(defaultTabForRole(null)).toBe('personal');
  });

  it('renders financial completeness distinctly (unknown, partial, complete, not applicable)', () => {
    const groups = emptyGroups();
    groups.results = {
      actual_assignment_fee_cents: metric('actual_assignment_fee_cents', null, {
        unit: 'currency', completeness: 'unknown', available: false, known_count: 0, unknown_count: 2,
      }),
      funds_received_cents: metric('funds_received_cents', 4000, {
        unit: 'currency', completeness: 'partial', known_count: 1, unknown_count: 2,
      }),
      deal_gross_profit_cents: metric('deal_gross_profit_cents', 0, {
        unit: 'currency', completeness: 'complete', known_count: 1, unknown_count: 0,
      }),
      expected_assignment_fee_cents: metric('expected_assignment_fee_cents', 0, {
        unit: 'currency', completeness: 'not_applicable', known_count: 0, unknown_count: 0,
      }),
    };
    const data = response({ aggregate: { metrics: groups, raw_counts: {} }, company: { people_count: 1, metrics: groups } });
    render(<PerformancePresenter {...props({ data, tab: 'company' })} />);
    const main = document.querySelector('main') ?? document.body;
    expect(within(main as HTMLElement).getAllByText('Unknown').length).toBeGreaterThanOrEqual(1);
    expect(within(main as HTMLElement).getByText('Partial total')).toBeTruthy();
    expect(within(main as HTMLElement).getByText('Complete')).toBeTruthy();
    expect(within(main as HTMLElement).getByText('N/A')).toBeTruthy();
    expect(within(main as HTMLElement).getByText('1 known, 2 unknown')).toBeTruthy();
  });

  it('shows role-specific historical values per role group without repeating overall metrics and retains inactive history', () => {
    const setter = person(
      'setter', 'Sam Setter', ['acquisitions_appointment_setter'],
      {
        acquisitions_appointment_setter: roleCard('acquisitions_appointment_setter', 'Appointment Setter', {
          activity: {
            valid_attempts: metric('valid_attempts', 7),
            human_contacts: metric('human_contacts', 4),
          },
          results: { assisted_contracts_signed: metric('assisted_contracts_signed', 3) },
        }),
      },
      { activity: { valid_attempts: metric('valid_attempts', 99) } },
      true,
    );
    const dispo = person(
      'dispo', 'Dana Dispo', ['dispositions_representative'],
      {
        dispositions_representative: roleCard('dispositions_representative', 'Dispositions', {
          dispositions: {
            deals_closed: metric('deals_closed', 2),
            assignments_secured: metric('assignments_secured', 2),
          },
        }),
      },
      { dispositions: { deals_closed: metric('deals_closed', 88) } },
    );
    const people = [setter, dispo];
    const data = response({ people, my_scorecard: null, scope: { is_admin: true, is_manager: false, visible_operator_ids: ['setter', 'dispo'], person_count: 2 } });
    render(<PerformancePresenter {...props({ data, tab: 'team' })} />);
    const setterTable = screen.getByTestId('team-table-acquisitions_appointment_setter');
    const setterText = setterTable.textContent || '';
    expect(setterText).toContain('Sam Setter');
    expect(setterText).toContain('inactive');
    expect(setterText).toContain('7');
    expect(setterText).not.toContain('99');
    const dispoTable = screen.getByTestId('team-table-dispositions_representative');
    expect(dispoTable.textContent).toContain('Dana Dispo');
    expect(dispoTable.textContent).toContain('2');
    expect(dispoTable.textContent).not.toContain('88');
  });

  it('presents period activity counts separately from denominator-aligned rates without adjacent-step percentages', () => {
    const groups = emptyGroups();
    groups.activity = {
      valid_attempts: metric('valid_attempts', 10),
      human_contacts: metric('human_contacts', 8),
      meaningful_conversations: metric('meaningful_conversations', 12),
      appointments_booked: metric('appointments_booked', 1),
      drafts_sent: metric('drafts_sent', 4),
      offers_submitted: metric('offers_submitted', 5),
    };
    groups.results = { contracts_signed: metric('contracts_signed', 1) };
    groups.conversion = {
      contact_rate: metric('contact_rate', 0.8, { unit: 'rate', numerator: 8, denominator: 10, threshold: 20, sufficient_sample: false }),
      offer_to_contract_rate: metric('offer_to_contract_rate', 0.2, { unit: 'rate', numerator: 1, denominator: 5, threshold: 5, sufficient_sample: true }),
    };
    const data = response({ aggregate: { metrics: groups, raw_counts: {} }, team: { people_count: 1, metrics: groups }, company: { people_count: 1, metrics: groups } });
    render(<PerformancePresenter {...props({ data, tab: 'acquisition' })} />);
    const main = document.querySelector('main') ?? document.body;
    expect(within(main as HTMLElement).getByText('Reporting-period activity counts')).toBeTruthy();
    expect(within(main as HTMLElement).getByText('Denominator-aligned operational rates')).toBeTruthy();
    expect(main.textContent).not.toContain('% of previous');
    expect(within(main as HTMLElement).getByText('Insufficient sample')).toBeTruthy();
    expect(within(main as HTMLElement).getByText('Sample ready')).toBeTruthy();
    expect(within(main as HTMLElement).getByText('8 of 10 · min sample 20')).toBeTruthy();
  });
});
