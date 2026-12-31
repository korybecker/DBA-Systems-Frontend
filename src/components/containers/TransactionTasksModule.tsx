/**
 * frontend/src/components/containers/TransactionTasksModule.tsx
 *
 * Container for the universal My Work transaction tasks module. Filters and
 * page are URL-backed; always requests personal (scope=mine) tasks.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { canAccessProspects } from '../../lib/auth';
import { useTransactionTasks } from '../../hooks/useTransactionTasks';
import {
  TASK_DEPARTMENT_OPTIONS,
  TASK_STATUS_OPTIONS,
  TransactionTasksModulePresenter,
} from '../presenters/TransactionTasksModulePresenter';

const VALID_STATUSES = new Set(TASK_STATUS_OPTIONS.map((option) => option.value));
const VALID_DEPARTMENTS = new Set(TASK_DEPARTMENT_OPTIONS.map((option) => option.value));

function initialStatus(search: string): string {
  const value = new URLSearchParams(search).get('status') || 'open';
  return VALID_STATUSES.has(value) ? value : 'open';
}

function initialDepartment(search: string): string {
  const value = new URLSearchParams(search).get('department') || '';
  return VALID_DEPARTMENTS.has(value) ? value : '';
}

function initialPage(search: string): number {
  const value = Number(new URLSearchParams(search).get('page') || '1');
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

export function TransactionTasksModule({
  search,
  refreshSignal,
  dealContextAccess,
}: {
  search: string;
  refreshSignal?: number;
  dealContextAccess?: boolean;
}) {
  const initial = useMemo(() => ({
    status: initialStatus(search),
    department: initialDepartment(search),
    page: initialPage(search),
  }), []);
  const [status, setStatus] = useState(initial.status);
  const [department, setDepartment] = useState(initial.department);
  const [page, setPage] = useState(initial.page);
  const tasks = useTransactionTasks({ status, department, page, refreshSignal });

  useEffect(() => {
    setStatus(initialStatus(search));
    setDepartment(initialDepartment(search));
    setPage(initialPage(search));
  }, [search]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('view', 'transaction_tasks');
    if (status !== 'open') params.set('status', status);
    if (department) params.set('department', department);
    if (page > 1) params.set('page', String(page));
    window.history.replaceState(null, '', `/work?${params.toString()}`);
  }, [status, department, page]);

  return (
    <TransactionTasksModulePresenter
      tasks={tasks.tasks}
      counts={tasks.counts}
      isLoading={tasks.isLoading}
      error={tasks.error}
      total={tasks.total}
      page={tasks.page}
      pages={tasks.pages}
      timezone={tasks.timezone}
      status={status}
      department={department}
      canOpenDeal={dealContextAccess ?? canAccessProspects.value}
      onStatusChange={(value) => { setStatus(value); setPage(1); }}
      onDepartmentChange={(value) => { setDepartment(value); setPage(1); }}
      onPageChange={setPage}
      onRefresh={tasks.refresh}
    />
  );
}
