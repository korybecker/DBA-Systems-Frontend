/**
 * frontend/src/components/presenters/DealMarketingPanel.tsx
 *
 * Phase 5D.3 deal-scoped buyer marketing controls: buyer-facing distribution
 * preparation, readiness blockers, blast preview, queue placement, explicit
 * approval, and dispatch/invalidated-approval states. Server enforces all
 * authorization and readiness; this presenter reflects server flags.
 */

import { useEffect, useState } from 'preact/hooks';
import { formatDateTime } from '../../lib/format';
import { useDealMarketing } from '../../hooks/useDealMarketing';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  FormField,
  LoadingBlock,
  TextInput,
} from '../ui';

interface DealMarketingPanelProps {
  leadId: string | null;
  onChanged?: () => void | Promise<void>;
}

const STATUS_BADGE: Record<string, 'info' | 'success' | 'error' | 'warning' | 'neutral'> = {
  awaiting_approval: 'warning',
  pending: 'info',
  in_progress: 'info',
  completed: 'success',
  failed: 'error',
  cancelled: 'neutral',
};

function moneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function DealMarketingPanel({ leadId, onChanged }: DealMarketingPanelProps) {
  const mk = useDealMarketing(leadId, onChanged);
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [additionalTerms, setAdditionalTerms] = useState('');

  const distribution = mk.overview?.distribution ?? null;
  const blast = mk.overview?.blast ?? null;
  const preview = mk.overview?.preview ?? null;
  const permissions = mk.overview?.permissions;

  useEffect(() => {
    setPrice(moneyInput(distribution?.buyer_asking_price));
    setDescription(distribution?.property_description ?? '');
    setAdditionalTerms(distribution?.additional_terms ?? '');
  }, [distribution?.id, distribution?.updated_at]);

  if (!leadId || mk.disabled) return null;
  if (mk.isLoading && !mk.overview) {
    return <LoadingBlock message="Loading buyer marketing readiness..." />;
  }
  if (mk.error && !mk.overview) return <Alert variant="error">{mk.error}</Alert>;
  if (!mk.overview || !permissions) return null;

  const blockers = preview?.marketing_blockers
    ?? preview?.marketing_readiness?.blockers
    ?? distribution?.missing_required_fields?.map((code) => ({ code, message: code }))
    ?? [];
  const readinessReady = preview?.marketing_readiness?.ready ?? blockers.length === 0;
  const canPrepare = permissions.can_prepare;
  const canApprove = permissions.can_approve;
  const busy = Boolean(mk.busyAction);

  const saveDistribution = async () => {
    const parsed = price.trim() === '' ? null : Number(price);
    await mk.saveDistribution({
      buyer_asking_price: parsed !== null && Number.isFinite(parsed) ? parsed : null,
      property_description: description.trim() ? description.trim() : null,
      additional_terms: additionalTerms.trim() ? additionalTerms.trim() : null,
    });
  };

  const isActive = blast && ['awaiting_approval', 'pending', 'in_progress'].includes(blast.status);
  const canApproveNow = Boolean(
    canApprove && blast?.status === 'awaiting_approval' && preview?.can_approve
    && !preview?.approval_invalidated && !busy,
  );

  return (
    <Card className="bg-base-100" testId="deal-marketing-panel">
      <CardBody>
        <CardTitle>Buyer marketing</CardTitle>
        <div class="flex flex-wrap items-center gap-2" data-testid="deal-marketing-status">
          <Badge variant={readinessReady ? 'success' : 'warning'} size="sm">
            {readinessReady ? 'Marketing ready' : 'Marketing blocked'}
          </Badge>
          {blast && (
            <Badge variant={STATUS_BADGE[blast.status] ?? 'neutral'} size="sm">
              {blast.status === 'awaiting_approval' ? 'awaiting approval' : blast.status.replace('_', ' ')}
            </Badge>
          )}
          {permissions.is_disposition_owner && <Badge variant="info" size="sm">Disposition owner</Badge>}
          {permissions.is_disposition_collaborator && <Badge variant="info" size="sm">Collaborator</Badge>}
          {permissions.is_manager_in_scope && <Badge variant="neutral" size="sm">Manager oversight</Badge>}
        </div>
        <p class="text-xs text-base-content/60">
          Marketing a deal does not transfer buyer relationship ownership. The buyer&apos;s assigned
          representative keeps the relationship; disposition responsibility is tracked separately.
        </p>

        {blockers.length > 0 && (
          <Alert variant="warning" testId="deal-marketing-blockers">
            <div class="font-semibold text-sm">Marketing readiness blockers</div>
            <ul class="list-disc pl-5 text-sm">
              {blockers.map((b, idx) => (
                <li key={`${b.code}-${idx}`}>{b.message || b.code}</li>
              ))}
            </ul>
          </Alert>
        )}

        {preview?.approval_invalidated && (
          <Alert variant="warning" testId="deal-marketing-invalidated">
            Approval invalidated: {preview.approval_invalidated_reason || 'Material changes require re-approval.'}
          </Alert>
        )}
        {blast?.status === 'failed' && (
          <Alert variant="error" testId="deal-marketing-failed">
            Dispatch failed: {blast.error || 'The provider reported a failed send.'}
          </Alert>
        )}
        {blast?.status === 'in_progress' && (
          <Alert variant="info" testId="deal-marketing-uncertain">
            Dispatch is in progress. Provider outcomes are recorded as they complete and are not
            automatically retried.
          </Alert>
        )}
        {mk.notice && <Alert variant="success">{mk.notice}</Alert>}
        {mk.actionError && <Alert variant="error">{mk.actionError}</Alert>}

        {canPrepare && (
          <div class="rounded-box border border-base-300 p-3 space-y-2" data-testid="deal-marketing-preparation">
            <div class="font-semibold text-sm">Buyer-facing preparation</div>
            <FormField label="Buyer-facing asking price (USD)">
              <TextInput
                type="number"
                min="0"
                step="0.01"
                value={price}
                onInput={(e: any) => setPrice(e.currentTarget.value)}
                disabled={busy}
                data-testid="deal-marketing-price"
              />
            </FormField>
            <FormField label="Property description">
              <TextInput
                value={description}
                onInput={(e: any) => setDescription(e.currentTarget.value)}
                disabled={busy}
                data-testid="deal-marketing-description"
              />
            </FormField>
            <FormField label="Additional buyer-facing terms">
              <TextInput
                value={additionalTerms}
                onInput={(e: any) => setAdditionalTerms(e.currentTarget.value)}
                disabled={busy}
                data-testid="deal-marketing-terms"
              />
            </FormField>
            <div class="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={mk.busyAction === 'distribution'}
                disabled={busy}
                onClick={saveDistribution}
                testId="deal-marketing-save"
              >
                Save buyer-facing distribution
              </Button>
              <Button
                size="sm"
                outline
                loading={mk.busyAction === 'queue'}
                disabled={busy || Boolean(isActive)}
                onClick={() => mk.queueBlast()}
                testId="deal-marketing-queue"
              >
                Queue blast for approval
              </Button>
              {blast?.status === 'awaiting_approval' && (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={mk.busyAction === 'cancel'}
                  disabled={busy}
                  onClick={() => mk.cancelBlast()}
                  testId="deal-marketing-cancel"
                >
                  Cancel queued blast
                </Button>
              )}
            </div>
          </div>
        )}

        {preview && (
          <div class="rounded-box border border-base-300 p-3 space-y-2" data-testid="deal-marketing-preview">
            <div class="font-semibold text-sm">Approval preview</div>
            <div class="text-sm"><span class="text-base-content/60">Subject: </span>{preview.subject || 'â€”'}</div>
            <div class="text-sm">
              <span class="text-base-content/60">Buyer price: </span>
              {preview.buyer_asking_price_display} Â· <span class="text-base-content/60">Recipients: </span>
              {preview.recipient_count}
            </div>
            {preview.selected_attachments.length > 0 && (
              <div class="text-xs text-base-content/70">
                Approved documents: {preview.selected_attachments.map((a) => a.title || a.filename).join(', ')}
              </div>
            )}
            {preview.missing_required_fields.length > 0 && (
              <div class="text-xs text-warning">
                Missing required information: {preview.missing_required_fields.join(', ')}
              </div>
            )}
            <div class="flex flex-wrap items-center gap-2">
              {canApprove ? (
                <Button
                  size="sm"
                  loading={mk.busyAction === 'approve'}
                  disabled={!canApproveNow}
                  onClick={() => mk.approveBlast()}
                  testId="deal-marketing-approve"
                >
                  Approve and send
                </Button>
              ) : (
                <span class="text-xs text-base-content/60" data-testid="deal-marketing-approval-required">
                  Approval requires the independently granted marketing approval permission.
                </span>
              )}
              {preview.approval_invalidated && (
                <span class="text-xs text-warning">Re-review and approve the updated preview.</span>
              )}
            </div>
          </div>
        )}
        {!preview && canPrepare && (
          <p class="text-xs text-base-content/60" data-testid="deal-marketing-no-blast">
            No queued blast yet. Save the buyer-facing distribution, then queue a blast for explicit
            approval.
          </p>
        )}
        {blast?.approved_at && (
          <div class="text-xs text-base-content/60">
            Approved {formatDateTime(blast.approved_at)} Â· {blast.sent_count} sent
            {blast.failed_count ? ` Â· ${blast.failed_count} failed` : ''}
            {blast.suppressed_count ? ` Â· ${blast.suppressed_count} suppressed` : ''}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

