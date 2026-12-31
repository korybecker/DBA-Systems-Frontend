/**
 * frontend/src/components/containers/AuthorizedDealContextContainer.tsx
 *
 * Phase 5E.6 authorized deal-context surface for /leads/:id deep links where
 * the caller has deal authority but not prospect/buyer directory access.
 * Loads only the canonical deal-detail endpoint and renders explicit
 * loading/forbidden/not-found/disabled/error states. Reuses the canonical deal
 * sections and workflow components; never requests /api/leads/:id or buyer
 * directory data unless separately authorized.
 */

import { useSearch } from 'wouter-preact';
import { Alert, Button, LoadingBlock, PageHeader } from '../ui';
import { DealsPresenter } from '../presenters/DealsPresenter';
import { useAuthorizedDealContext } from '../../hooks/useAuthorizedDealContext';

const noop = () => {};
const noopAsync = async () => {};

export function AuthorizedDealContextContainer({ leadId }: { leadId: string }) {
  const ctx = useAuthorizedDealContext(leadId);
  const search = useSearch();
  const params = new URLSearchParams(search || '');
  const focusDealId = params.get('deal');
  const focusTaskId = params.get('task');
  const focusHandoffId = params.get('dealHandoff') || params.get('handoff');

  if (!ctx.detail && (ctx.detailStatus === 'loading' || ctx.detailStatus === 'idle')) {
    return (
      <div class="max-w-7xl mx-auto">
        <LoadingBlock message="Loading authorized deal context..." />
      </div>
    );
  }

  if (!ctx.detail && ctx.detailStatus === 'forbidden') {
    return (
      <div class="max-w-7xl mx-auto space-y-4" data-testid="deal-context-forbidden">
        <PageHeader title="Deal context" />
        <Alert variant="error">
          You do not have authorized access to this deal. Deal authority is evaluated from live
          permissions and current deal involvement.
        </Alert>
      </div>
    );
  }

  if (!ctx.detail && ctx.detailStatus === 'not_found') {
    return (
      <div class="max-w-7xl mx-auto space-y-4" data-testid="deal-context-not-found">
        <PageHeader title="Deal context" />
        <Alert variant="warning">
          The linked deal is unavailable or no longer exists for this organization.
        </Alert>
      </div>
    );
  }

  if (!ctx.detail && ctx.detailStatus === 'disabled') {
    return (
      <div class="max-w-7xl mx-auto space-y-4" data-testid="deal-context-disabled">
        <PageHeader title="Deal context" />
        <Alert variant="warning">
          Authorized deal context is disabled because deal tracking or the Phase 5D deal
          workflow is not enabled in this environment.
        </Alert>
      </div>
    );
  }

  if (!ctx.detail) {
    return (
      <div class="max-w-7xl mx-auto space-y-4" data-testid="deal-context-error">
        <PageHeader title="Deal context" />
        <Alert variant="error">{ctx.detailError || ctx.error || 'Could not load the authorized deal context.'}</Alert>
        <Button size="sm" variant="primary" onClick={() => void ctx.reload()}>Retry</Button>
      </div>
    );
  }

  return (
    <DealsPresenter
      list={null}
      page={1}
      setPage={noop}
      stageFilter=""
      setStageFilter={noop}
      selectedLeadId={ctx.selectedLeadId}
      detail={ctx.detail}
      buyers={ctx.buyers}
      operators={ctx.operators}
      isLoading={false}
      detailLoading={ctx.detailLoading}
      saving={ctx.saving}
      error={ctx.error}
      success={ctx.success}
      loadList={noopAsync}
      loadDetail={ctx.loadDetail}
      clearDetail={ctx.clearDetail}
      saveDeal={ctx.saveDeal}
      addEngagement={ctx.addEngagement}
      updateEngagement={ctx.updateEngagement}
      recordEmailReply={ctx.recordEmailReply}
      createReceipt={ctx.createReceipt}
      updateReceipt={ctx.updateReceipt}
      voidReceipt={ctx.voidReceipt}
      contextMode
      contextTitle="Deal context"
      focusDealId={focusDealId}
      focusTaskId={focusTaskId}
      focusHandoffId={focusHandoffId}
      onRefreshDetail={ctx.reload}
    />
  );
}
