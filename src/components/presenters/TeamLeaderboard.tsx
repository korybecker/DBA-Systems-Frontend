/**
 * frontend/src/components/presenters/TeamLeaderboard.tsx
 *
 * Pure UI widget: per-operator dials, talk time, leads claimed, and leads
 * converted over a selectable window. Rendered on the Dashboard for
 * admin/manager roles (the container gates on canViewTeamMetrics; the
 * backend enforces require_manager_or_admin as the real boundary).
 */

import type { TeamMetricsResponse } from '../../api/client';
import { ButtonGroup } from '../ui';
import {
  Alert,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  LoadingBlock,
  TableEmptyRow,
  TableLoadingRow,
} from '../ui';

export const TEAM_DAYS_OPTIONS = [
  { value: '7', label: '7d' },
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
];

function formatTalkTime(seconds: number): string {
  // `!seconds` also catches null/undefined/NaN (a missing metric) so it never
  // renders "NaNh".
  if (!seconds || seconds <= 0) return '0m';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hours}h ${rem}m` : `${hours}h`;
}

interface TeamLeaderboardProps {
  data: TeamMetricsResponse | null;
  error: string | null;
  isLoading: boolean;
  days: number;
  setDays: (days: number) => void;
}

export function TeamLeaderboard({ data, error, isLoading, days, setDays }: TeamLeaderboardProps) {
  if (isLoading && !data) {
    return (
      <Card class="shadow-md">
        <CardBody>
          <CardTitle>Team Performance</CardTitle>
          <LoadingBlock />
        </CardBody>
      </Card>
    );
  }

  if (error) {
    return (
      <Card class="shadow-md">
        <CardBody>
          <CardTitle>Team Performance</CardTitle>
          <Alert variant="error" role="alert">{error}</Alert>
        </CardBody>
      </Card>
    );
  }

  const operators = data?.operators ?? [];

  return (
    <Card class="shadow-md">
      <CardBody>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Team Performance</CardTitle>
          <ButtonGroup
            options={TEAM_DAYS_OPTIONS}
            value={String(days)}
            onChange={(value) => setDays(Number(value))}
          />
        </div>

        <DataTable className="mt-4" framed head={
          <>
            <th>Operator</th>
            <th className="text-right" title="Total outbound dials (prospect + agent + buyer)">Dials</th>
            <th className="text-right" title="Outbound dials with buyer_id set">Buyer Dials</th>
            <th className="text-right">Talk Time</th>
            <th className="text-right">Leads Claimed</th>
            <th className="text-right">Converted</th>
          </>
        }>
          {isLoading ? (
            <TableLoadingRow colSpan={6} />
          ) : operators.length === 0 ? (
            <TableEmptyRow colSpan={6} message="No team activity in this window." />
          ) : (
            operators.map((op) => (
              <tr key={op.operator_id}>
                <td class="font-medium">{op.operator_name}</td>
                <td class="text-right">{op.dials_count}</td>
                <td class="text-right">{op.buyer_dials_count ?? 0}</td>
                <td class="text-right">{formatTalkTime(op.talk_time_seconds)}</td>
                <td class="text-right">{op.leads_claimed}</td>
                <td class="text-right">
                  <span class={op.leads_converted > 0 ? 'text-success font-semibold' : ''}>
                    {op.leads_converted}
                  </span>
                </td>
              </tr>
            ))
          )}
        </DataTable>
      </CardBody>
    </Card>
  );
}
