/**
 * frontend/src/components/containers/CommitmentsModule.tsx
 *
 * Container for the universal My Work personal commitments module. Status,
 * type and page are URL-backed so Home links and direct reloads open the
 * requested view; the canonical commitments endpoint enforces authorization.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { usePersonalCommitments } from '../../hooks/usePersonalCommitments';
import {
  COMMITMENT_STATUS_OPTIONS,
  COMMITMENT_TYPE_OPTIONS,
  CommitmentsModulePresenter,
} from '../presenters/CommitmentsModulePresenter';

const VALID_STATUSES = new Set(COMMITMENT_STATUS_OPTIONS.map((option) => option.value));
const VALID_TYPES = new Set(COMMITMENT_TYPE_OPTIONS.map((option) => option.value));

function initialStatus(search: string): string {
  const value = new URLSearchParams(search).get('status') || 'open';
  return VALID_STATUSES.has(value) ? value : 'open';
}

function initialType(search: string): string {
  const value = new URLSearchParams(search).get('type') || '';
  return VALID_TYPES.has(value) ? value : '';
}

function initialPage(search: string): number {
  const value = Number(new URLSearchParams(search).get('page') || '1');
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

export function CommitmentsModule({
  search,
  refreshSignal,
  dealContextAccess = false,
}: {
  search: string;
  refreshSignal?: number;
  dealContextAccess?: boolean;
}) {
  const initial = useMemo(() => ({
    status: initialStatus(search),
    type: initialType(search),
    page: initialPage(search),
  }), []);
  const [status, setStatus] = useState(initial.status);
  const [type, setType] = useState(initial.type);
  const [page, setPage] = useState(initial.page);
  const commitments = usePersonalCommitments({ status, type, page, refreshSignal });

  // External URL navigation within the same module (e.g. a deep link or
  // browser history entry for commitments with different filters) updates the
  // local filter state. Local filter changes use replaceState and do not alter
  // the wouter search prop, so this never overwrites in-progress filters.
  useEffect(() => {
    setStatus(initialStatus(search));
    setType(initialType(search));
    setPage(initialPage(search));
  }, [search]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('view', 'commitments');
    if (status !== 'open') params.set('status', status);
    if (type) params.set('type', type);
    if (page > 1) params.set('page', String(page));
    window.history.replaceState(null, '', `/work?${params.toString()}`);
  }, [status, type, page]);

  return (
    <CommitmentsModulePresenter
      items={commitments.items}
      isLoading={commitments.isLoading}
      error={commitments.error}
      partialErrors={commitments.partialErrors}
      total={commitments.total}
      page={commitments.page}
      pages={commitments.pages}
      timezone={commitments.timezone}
      status={status}
      type={type}
      onStatusChange={(value) => { setStatus(value); setPage(1); }}
      onTypeChange={(value) => { setType(value); setPage(1); }}
      onPageChange={setPage}
      onRefresh={commitments.refresh}
      dealContextAccess={dealContextAccess}
    />
  );
}
