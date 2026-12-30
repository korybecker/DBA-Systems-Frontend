/**
 * frontend/src/components/presenters/DealAssignmentLifecyclePanel.tsx
 *
 * Phase 5D.4: selected-buyer assignment agreement context, document preview,
 * permission-gated dispatch, external execution evidence recording, agreement
 * lifecycle/signature status, stalled/follow-up handling, failed
 * assignment/closing recording, and authorized reopening for renewed marketing
 * with marketing-cycle and historical agreement visibility.
 */

import { useState } from 'preact/hooks';
import { formatDateTime } from '../../lib/format';
import { useDealAssignmentDisposition } from '../../hooks/useDealAssignmentDisposition';
import type {
  DealAssignmentAgreement,
  DealAssignmentExecutionPayload,
  DealEngagementSummary,
} from '../../api/client';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  FormField,
  LoadingBlock,
  TextInput,
} from '../ui';

interface DealAssignmentLifecyclePanelProps {
  dealId: string | null;
  onChanged?: () => void | Promise<void>;
}

function agreementBadgeVariant(status: string): 'success' | 'info' | 'error' | 'neutral' | 'warning' {
  if (status === 'executed') return 'success';
  if (status === 'dispatched' || status === 'dispatching') return 'info';
  if (status === 'dispatch_uncertain' || status === 'failed') return 'error';
  if (status === 'voided' || status === 'superseded') return 'neutral';
  return 'warning';
}

function lifecycleBadgeVariant(status: string): 'success' | 'info' | 'error' | 'neutral' | 'warning' {
  if (status === 'selected') return 'success';
  if (status === 'offer_rejected' || status === 'offer_withdrawn' || status === 'not_selected') return 'error';
  return 'neutral';
}

function toIsoTimestamp(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function DealAssignmentLifecyclePanel({ dealId, onChanged }: DealAssignmentLifecyclePanelProps) {
  const ad = useDealAssignmentDisposition(dealId, onChanged);

  const [authorizeDispatch, setAuthorizeDispatch] = useState(false);
  const [dispatchNote, setDispatchNote] = useState('');
  const [externalAt, setExternalAt] = useState('');
  const [externalReference, setExternalReference] = useState('');
  const [externalDocumentId, setExternalDocumentId] = useState('');
  const [externalNotes, setExternalNotes] = useState('');
  const [execDrafts, setExecDrafts] = useState<Record<string, { at: string; reference: string; notes: string }>>({});
  const [stallReason, setStallReason] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [closingReason, setClosingReason] = useState('');
  const [buyerOutcomeReason, setBuyerOutcomeReason] = useState('');
  const [renewReason, setRenewReason] = useState('');
  const [releaseBuyer, setReleaseBuyer] = useState(true);
  const [acknowledgeExecuted, setAcknowledgeExecuted] = useState(false);
  const [templateName, setTemplateName] = useState('Company Assignment Agreement');
  const [templateSignatoryName, setTemplateSignatoryName] = useState('');
  const [templateSignatoryEmail, setTemplateSignatoryEmail] = useState('');
  const [templateHtml, setTemplateHtml] = useState('');

  if (!dealId || ad.disabled) return null;
  if (ad.isLoading && !ad.overview) {
    return <LoadingBlock message="Loading assignment agreements and disposition lifecycle..." />;
  }
  if (ad.error && !ad.overview) return <Alert variant="error">{ad.error}</Alert>;
  const overview = ad.overview;
  if (!overview) return null;

  const permissions = overview.permissions;
  const lifecycle = overview.lifecycle;
  const selectedBuyer = overview.selected_buyer;
  const uncertaintyPresent = ad.dispatchUncertain
    || overview.agreements.some((a) => a.status === 'dispatch_uncertain');

  const updateExecDraft = (id: string, patch: Partial<{ at: string; reference: string; notes: string }>) => {
    setExecDrafts((prev) => ({
      ...prev,
      [id]: { at: prev[id]?.at || '', reference: prev[id]?.reference || '', notes: prev[id]?.notes || '', ...patch },
    }));
  };

  const submitExecution = async (agreement: DealAssignmentAgreement) => {
    const draft = execDrafts[agreement.id] || { at: '', reference: '', notes: '' };
    const executedAt = toIsoTimestamp(draft.at);
    if (!executedAt || !draft.reference.trim()) return;
    const payload: DealAssignmentExecutionPayload = {
      buyer_id: agreement.buyer_id,
      executed_at: executedAt,
      reference: draft.reference.trim(),
      notes: draft.notes.trim() || null,
    };
    const ok = await ad.recordExecution(agreement.id, payload);
    if (ok) {
      setExecDrafts((prev) => {
        const next = { ...prev };
        delete next[agreement.id];
        return next;
      });
    }
  };

  const submitExternal = async () => {
    const executedAt = toIsoTimestamp(externalAt);
    if (!executedAt || !externalReference.trim()) return;
    const ok = await ad.recordExternal({
      executed_at: executedAt,
      reference: externalReference.trim(),
      document_id: externalDocumentId.trim() || null,
      notes: externalNotes.trim() || null,
    });
    if (ok) {
      setExternalAt('');
      setExternalReference('');
      setExternalDocumentId('');
      setExternalNotes('');
    }
  };

  const submitBuyerOutcome = async (engagement: DealEngagementSummary, status: 'rejected' | 'withdrawn') => {
    if (buyerOutcomeReason.trim().length < 2) return;
    await ad.recordBuyerOutcome(engagement.id, { status, reason: buyerOutcomeReason.trim() });
  };

  const renderAgreement = (agreement: DealAssignmentAgreement) => {
    const draft = execDrafts[agreement.id] || { at: '', reference: '', notes: '' };
    const canRecord = permissions.can_record_execution
      && !agreement.is_stale
      && ['dispatched', 'dispatch_uncertain', 'failed'].includes(agreement.status);
    return (
      <li key={agreement.id} class="rounded-box border border-base-300 p-3" data-testid={`assignment-agreement-${agreement.id}`}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={agreementBadgeVariant(agreement.status)} size="sm">{agreement.status.replace(/_/g, ' ')}</Badge>
            <span class="font-medium">{agreement.buyer_name || agreement.buyer_id || 'Unknown buyer'}</span>
            <span class="text-xs text-base-content/60">
              {agreement.source_type === 'external' ? 'Externally executed agreement' : 'Generated agreement'}
              {agreement.template_version ? ` · template v${agreement.template_version}` : ''}
            </span>
          </div>
          {agreement.is_stale && (
            <Badge variant="warning" size="sm" data-testid={`assignment-stale-${agreement.id}`}>
              Stale ({String(agreement.stale_reason || 'superseded').replace(/_/g, ' ')})
            </Badge>
          )}
        </div>
        <div class="mt-1 grid gap-1 text-xs text-base-content/70 md:grid-cols-2">
          <div>Created {formatDateTime(agreement.created_at)}</div>
          <div>Dispatched: {agreement.dispatched_at ? formatDateTime(agreement.dispatched_at) : 'Not dispatched'}</div>
          <div>Executed: {agreement.executed_at ? formatDateTime(agreement.executed_at) : 'Not executed'}</div>
          <div>Provider status: {agreement.provider_status || (agreement.source_type === 'external' ? 'external evidence' : '—')}</div>
          {agreement.provider_document_id && <div>Provider doc: {agreement.provider_document_id}</div>}
          {agreement.external_reference && <div>Reference: {agreement.external_reference}</div>}
          {agreement.execution_evidence && <div>Evidence: {agreement.execution_evidence}</div>}
          {agreement.execution_ignored_reason && (
            <div class="text-warning">Ignored for progression: {agreement.execution_ignored_reason.replace(/_/g, ' ')}</div>
          )}
        </div>
        {agreement.status === 'dispatch_uncertain' && (
          <Alert variant="warning" className="mt-2">
            Dispatch outcome is uncertain. Do not resend. Reconcile the existing document or record verified execution evidence.
          </Alert>
        )}
        {agreement.status === 'dispatched' && (
          <p class="mt-1 text-xs text-base-content/60">
            Sent for signature — not executed yet. Execution requires verified evidence below or a provider completion callback.
          </p>
        )}
        {agreement.status === 'failed' && (
          <p class="mt-1 text-xs text-error">
            Dispatch failed: {agreement.provider_error || 'provider rejected the request'}
          </p>
        )}
        {canRecord && (
          <div class="mt-2 grid gap-2 border-t border-base-300 pt-2 md:grid-cols-4" data-testid={`assignment-execution-form-${agreement.id}`}>
            <FormField label="Executed at">
              <TextInput type="datetime-local" class="input-sm" value={draft.at}
                onInput={(e) => updateExecDraft(agreement.id, { at: (e.currentTarget as HTMLInputElement).value })} />
            </FormField>
            <FormField label="Evidence reference">
              <TextInput class="input-sm" value={draft.reference}
                onInput={(e) => updateExecDraft(agreement.id, { reference: (e.currentTarget as HTMLInputElement).value })} />
            </FormField>
            <FormField label="Notes">
              <TextInput class="input-sm" value={draft.notes}
                onInput={(e) => updateExecDraft(agreement.id, { notes: (e.currentTarget as HTMLInputElement).value })} />
            </FormField>
            <div class="flex items-end">
              <Button
                size="sm" variant="primary"
                disabled={Boolean(ad.busyAction) || !toIsoTimestamp(draft.at) || draft.reference.trim().length < 2}
                data-testid={`assignment-execution-submit-${agreement.id}`}
                onClick={() => void submitExecution(agreement)}
              >
                Record verified execution
              </Button>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <Card className="bg-base-100" testId="deal-assignment-lifecycle-panel">
      <CardBody class="gap-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Assignment agreement &amp; disposition lifecycle</CardTitle>
            <p class="text-xs text-base-content/60">
              Agreements bind the exact deal, property, recorded terms, and authoritative selected buyer.
              Sending an agreement never marks the assignment executed.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant={overview.is_assignment_transaction ? 'info' : 'neutral'} size="sm">
              {overview.transaction_type || 'unknown'} structure
            </Badge>
            {overview.marketing_renewal_count > 0 && (
              <Badge variant="warning" size="sm">Marketing cycle {overview.active_marketing_cycle_number || overview.marketing_renewal_count + 1}</Badge>
            )}
          </div>
        </div>

        {ad.actionError && (
          <div data-testid="assignment-action-error">
            <Alert variant={uncertaintyPresent || ad.dispatchUncertain ? 'warning' : 'error'}>
              {ad.actionError}
            </Alert>
          </div>
        )}
        {ad.notice && <Alert variant="success" data-testid="assignment-notice">{ad.notice}</Alert>}
        {uncertaintyPresent && (
          <div data-testid="assignment-dispatch-uncertain">
            <Alert variant="warning">
              An assignment dispatch outcome is uncertain. Do not blindly resend; reconcile the existing document first.
            </Alert>
          </div>
        )}
        {overview.warnings.map((w) => (
          <Alert key={w.code} variant="warning">{w.message}</Alert>
        ))}

        {!overview.is_assignment_transaction && (
          <div data-testid="assignment-non-assignment-notice">
            <Alert variant="info">
              This deal uses a non-assignment transaction structure ({overview.transaction_type || 'unknown'}).
              Assignment agreements and assignment execution milestones are not required and are never fabricated for it.
            </Alert>
          </div>
        )}

        <div class="grid gap-3 md:grid-cols-2">
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-selected-buyer">
            <div class="font-semibold text-sm">Selected buyer &amp; terms</div>
            {selectedBuyer ? (
              <div class="mt-1 text-sm">
                <div class="font-medium">
                  {selectedBuyer.restricted ? 'Restricted buyer' : (selectedBuyer.name || 'Unnamed buyer')}
                </div>
                {!selectedBuyer.restricted && selectedBuyer.email && (
                  <div class="text-xs text-base-content/60">{selectedBuyer.email}</div>
                )}
                <div class="text-xs text-base-content/60">
                  Engagement: {String(selectedBuyer.engagement_status || 'unknown').replace(/_/g, ' ')}
                  {selectedBuyer.next_follow_up_at ? ` · follow-up ${formatDateTime(selectedBuyer.next_follow_up_at)}` : ''}
                </div>
              </div>
            ) : (
              <p class="text-xs text-base-content/60 mt-1">No authoritative selected buyer on this deal.</p>
            )}
            <div class="mt-2 grid gap-1 text-xs text-base-content/70">
              <div>Acquisition price: {overview.acquisition_purchase_price || 'Restricted / not recorded'}</div>
              <div>Buyer assignment price: {overview.buyer_assignment_price || 'Not recorded'}</div>
              <div>Assignment executed at: {overview.assignment_signed_at ? formatDateTime(overview.assignment_signed_at) : 'Not executed'}</div>
              {overview.assignment_execution_evidence.recorded_at && (
                <div data-testid="assignment-execution-evidence">
                  Execution evidence: {overview.assignment_execution_evidence.type || 'evidence'}
                  {overview.assignment_execution_evidence.reference ? ` · ${overview.assignment_execution_evidence.reference}` : ''}
                </div>
              )}
            </div>
          </div>

          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-template-status">
            <div class="font-semibold text-sm">Approved assignment template</div>
            {overview.template ? (
              <div class="mt-1 text-sm">
                <div class="font-medium">{overview.template.name}</div>
                <div class="text-xs text-base-content/60">
                  Version {overview.template.version} · approved {overview.template.approved_at ? formatDateTime(overview.template.approved_at) : '—'}
                </div>
                {overview.template.signatory_name && (
                  <div class="text-xs text-base-content/60">
                    Authorized signatory: {overview.template.signatory_name}
                    {overview.template.signatory_email ? ` (${overview.template.signatory_email})` : ''}
                  </div>
                )}
              </div>
            ) : (
              <div data-testid="assignment-missing-template">
                <Alert variant="warning" className="mt-2">
                  {overview.missing_template_message}
                </Alert>
              </div>
            )}
            {permissions.can_manage_templates && (
              <div class="mt-2 grid gap-2 border-t border-base-300 pt-2" data-testid="assignment-template-form">
                <FormField label="Template name">
                  <TextInput class="input-sm" value={templateName}
                    onInput={(e) => setTemplateName((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Authorized company signatory name">
                  <TextInput class="input-sm" value={templateSignatoryName}
                    data-testid="assignment-template-signatory-name"
                    onInput={(e) => setTemplateSignatoryName((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Authorized company signatory email">
                  <TextInput type="email" class="input-sm" value={templateSignatoryEmail}
                    data-testid="assignment-template-signatory-email"
                    onInput={(e) => setTemplateSignatoryEmail((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Template HTML (include {{signature, r1}} for the buyer/assignee and {{signature, r2}} for the company assignor; placeholders include {{property_address}}, {{buyer_name}}, {{assignor_name}}, {{acquisition_price}}, {{buyer_assignment_price}})">
                  <textarea class="textarea textarea-bordered textarea-sm min-h-20" value={templateHtml}
                    onInput={(e) => setTemplateHtml((e.currentTarget as HTMLTextAreaElement).value)} />
                </FormField>
                <Button
                  size="sm" outline
                  disabled={Boolean(ad.busyAction) || templateName.trim().length < 2
                    || templateSignatoryName.trim().length < 2
                    || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(templateSignatoryEmail.trim())
                    || templateHtml.trim().length < 4}
                  data-testid="assignment-template-register"
                  onClick={() => void ad.registerTemplate({
                    name: templateName.trim(),
                    html_content: templateHtml,
                    signatory_name: templateSignatoryName.trim(),
                    signatory_email: templateSignatoryEmail.trim(),
                  })}
                >
                  Register approved template
                </Button>
              </div>
            )}
          </div>
        </div>

        {overview.is_assignment_transaction && overview.preview_blockers.length > 0 && (
          <div class="rounded-box border border-warning/40 p-3" data-testid="assignment-blockers">
            <div class="font-semibold text-sm">Assignment agreement blockers</div>
            <ul class="mt-1 list-disc pl-5 text-xs text-base-content/70">
              {overview.preview_blockers.map((b) => (
                <li key={b.code}>{b.message}</li>
              ))}
            </ul>
          </div>
        )}

        {overview.is_assignment_transaction && permissions.can_preview && (
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-preparation">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="font-semibold text-sm">Document preparation &amp; preview</div>
              <Button
                size="sm" variant="primary"
                disabled={Boolean(ad.busyAction)}
                data-testid="assignment-preview-btn"
                onClick={() => void ad.previewAssignment()}
              >
                Preview assignment agreement
              </Button>
            </div>
            {ad.preview && (
              <div class="mt-2 grid gap-2" data-testid="assignment-preview">
                <div class="text-xs text-base-content/70">
                  Buyer: {ad.preview.buyer.name || ad.preview.buyer.id || '—'}
                  {ad.preview.template ? ` · Template v${ad.preview.template.version}` : ' · No template'}
                  {ad.preview.ready_to_dispatch ? ' · Ready to dispatch' : ' · Blocked'}
                </div>
                {ad.preview.rendered_html && (
                  <pre class="max-h-56 overflow-auto rounded-box bg-base-200/40 p-2 text-xs whitespace-pre-wrap" data-testid="assignment-preview-content">
                    {ad.preview.rendered_html}
                  </pre>
                )}
                {ad.preview.blockers.length > 0 && (
                  <ul class="list-disc pl-5 text-xs text-error">
                    {ad.preview.blockers.map((b) => <li key={b.code}>{b.message}</li>)}
                  </ul>
                )}
                {permissions.can_dispatch && ad.preview.ready_to_dispatch && (
                  <div class="grid gap-2 border-t border-base-300 pt-2" data-testid="assignment-dispatch-controls">
                    <FormField label="Dispatch note (optional)">
                      <TextInput class="input-sm" value={dispatchNote}
                        onInput={(e) => setDispatchNote((e.currentTarget as HTMLInputElement).value)} />
                    </FormField>
                    <label class="label cursor-pointer justify-start gap-2 py-1">
                      <input
                        type="checkbox"
                        class="checkbox checkbox-sm"
                        checked={authorizeDispatch}
                        data-testid="assignment-authorize-dispatch"
                        onChange={(e) => setAuthorizeDispatch((e.currentTarget as HTMLInputElement).checked)}
                      />
                      <span class="label-text text-xs">
                        I explicitly authorize dispatch to the selected buyer named in this preview.
                      </span>
                    </label>
                    <div>
                      <Button
                        size="sm" variant="primary"
                        disabled={Boolean(ad.busyAction) || !authorizeDispatch}
                        data-testid="assignment-dispatch-btn"
                        onClick={() => void ad.dispatchAssignment({ buyer_id: ad.preview?.buyer.id || null, note: dispatchNote.trim() || null })}
                      >
                        Dispatch agreement for signature
                      </Button>
                    </div>
                  </div>
                )}
                {!permissions.can_dispatch && (
                  <p class="text-xs text-base-content/60">
                    Dispatch requires assignment agreement dispatch capability and active disposition authority.
                  </p>
                )}
              </div>
            )}
            {ad.preview && !ad.preview.ready_to_dispatch && (
              <p class="mt-2 text-xs text-base-content/60">Resolve the blockers above before dispatch.</p>
            )}
          </div>
        )}

        {overview.is_assignment_transaction && permissions.can_record_external && (
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-external">
            <div class="font-semibold text-sm">Externally executed agreement recording</div>
            <p class="text-xs text-base-content/60 mt-1">
              Record a separately executed agreement for the selected buyer without dispatching from the system.
            </p>
            <div class="mt-2 grid gap-2 md:grid-cols-4">
              <FormField label="Executed at">
                <TextInput type="datetime-local" class="input-sm" value={externalAt}
                  data-testid="assignment-external-at"
                  onInput={(e) => setExternalAt((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Reference">
                <TextInput class="input-sm" value={externalReference}
                  data-testid="assignment-external-reference"
                  onInput={(e) => setExternalReference((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Document ID (optional)">
                <TextInput class="input-sm" value={externalDocumentId}
                  onInput={(e) => setExternalDocumentId((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Notes">
                <TextInput class="input-sm" value={externalNotes}
                  onInput={(e) => setExternalNotes((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
            </div>
            <Button
              size="sm" outline className="mt-2"
              disabled={Boolean(ad.busyAction) || !toIsoTimestamp(externalAt) || externalReference.trim().length < 2}
              data-testid="assignment-external-submit"
              onClick={() => void submitExternal()}
            >
              Record externally executed agreement
            </Button>
          </div>
        )}

        <div class="rounded-box border border-base-300 p-3" data-testid="assignment-agreements">
          <div class="font-semibold text-sm">Assignment agreements</div>
          {overview.agreements.length === 0 ? (
            <EmptyState><div class="text-sm">No assignment agreements recorded for this deal yet.</div></EmptyState>
          ) : (
            <ul class="mt-2 grid gap-2">
              {overview.agreements.map(renderAgreement)}
            </ul>
          )}
        </div>

        <div class="grid gap-3 md:grid-cols-2">
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-buyer-engagements">
            <div class="font-semibold text-sm">Buyer engagements</div>
            {overview.engagements.length === 0 ? (
              <p class="text-xs text-base-content/60 mt-1">No buyer engagements recorded.</p>
            ) : (
              <ul class="mt-2 space-y-2">
                {overview.engagements.map((eng) => (
                  <li key={eng.id} class="rounded-box bg-base-200/30 p-2 text-xs" data-testid={`engagement-${eng.id}`}>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="font-medium">{eng.buyer_name || eng.buyer_id}</span>
                      <span class="flex items-center gap-1">
                        <Badge variant={lifecycleBadgeVariant(eng.status)} size="sm">{eng.status.replace(/_/g, ' ')}</Badge>
                        {eng.is_selected && <Badge variant="info" size="sm">selected</Badge>}
                      </span>
                    </div>
                    {eng.status_reason && <div class="text-base-content/60 mt-1">Reason: {eng.status_reason}</div>}
                    {permissions.can_stall && !eng.is_selected
                      && !['offer_rejected', 'offer_withdrawn', 'not_selected'].includes(eng.status) && (
                        <div class="mt-1 flex flex-wrap gap-2">
                          <Button size="xs" variant="ghost"
                            disabled={Boolean(ad.busyAction) || buyerOutcomeReason.trim().length < 2}
                            data-testid={`buyer-outcome-rejected-${eng.id}`}
                            onClick={() => void submitBuyerOutcome(eng, 'rejected')}>
                            Reject
                          </Button>
                          <Button size="xs" variant="ghost"
                            disabled={Boolean(ad.busyAction) || buyerOutcomeReason.trim().length < 2}
                            data-testid={`buyer-outcome-withdrawn-${eng.id}`}
                            onClick={() => void submitBuyerOutcome(eng, 'withdrawn')}>
                            Withdraw
                          </Button>
                        </div>
                      )}
                  </li>
                ))}
              </ul>
            )}
            {permissions.can_stall && (
              <FormField label="Buyer outcome reason (used by Reject / Withdraw)" className="mt-2">
                <TextInput class="input-sm" value={buyerOutcomeReason}
                  data-testid="buyer-outcome-reason"
                  onInput={(e) => setBuyerOutcomeReason((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
            )}
            {selectedBuyer && selectedBuyer.engagement_status === 'selected' && overview.assignment_signed_at && (
              <p class="mt-2 text-xs text-base-content/60">
                The executed selected-buyer agreement is preserved and cannot be silently replaced or unlocked.
              </p>
            )}
          </div>

          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-lifecycle">
            <div class="font-semibold text-sm">Disposition lifecycle</div>
            <div class="mt-1 grid gap-1 text-xs text-base-content/70">
              <div>
                Acquisition contract: {overview.acquisition_contract_valid ? 'valid / preserved' : 'not valid or terminated'}
              </div>
              {lifecycle.stalled_at && (
                <div class="text-warning" data-testid="assignment-stalled-state">
                  Stalled {formatDateTime(lifecycle.stalled_at)}: {lifecycle.stalled_reason}
                  {lifecycle.stalled_follow_up_at ? ` · follow-up ${formatDateTime(lifecycle.stalled_follow_up_at)}` : ''}
                </div>
              )}
              {lifecycle.assignment_failed_at && (
                <div class="text-error" data-testid="assignment-failed-state">
                  Assignment failed {formatDateTime(lifecycle.assignment_failed_at)}: {lifecycle.assignment_failure_reason}
                  {' '}— acquisition contract remains preserved.
                </div>
              )}
              {lifecycle.closing_delayed_at && (
                <div>Closing delayed {formatDateTime(lifecycle.closing_delayed_at)}: {lifecycle.closing_delay_reason}</div>
              )}
              {lifecycle.closing_failed_at && (
                <div class="text-error">Closing failed {formatDateTime(lifecycle.closing_failed_at)}: {lifecycle.closing_failure_reason}</div>
              )}
              {lifecycle.reopened_at && (
                <div>Reopened {formatDateTime(lifecycle.reopened_at)}: {lifecycle.reopen_reason}</div>
              )}
            </div>

            {permissions.can_stall && (
              <div class="mt-2 grid gap-2 border-t border-base-300 pt-2" data-testid="assignment-stall-form">
                <FormField label="Stall / follow-up reason">
                  <TextInput class="input-sm" value={stallReason}
                    data-testid="assignment-stall-reason"
                    onInput={(e) => setStallReason((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Follow-up at">
                  <TextInput type="datetime-local" class="input-sm" value={followUpAt}
                    onInput={(e) => setFollowUpAt((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <div class="flex flex-wrap gap-2">
                  <Button
                    size="sm" outline
                    disabled={Boolean(ad.busyAction) || stallReason.trim().length < 2}
                    data-testid="assignment-stall-submit"
                    onClick={() => void ad.stall({
                      stalled: true,
                      reason: stallReason.trim(),
                      follow_up_at: toIsoTimestamp(followUpAt),
                    })}
                  >
                    {lifecycle.stalled_at ? 'Update stall / follow-up' : 'Mark stalled'}
                  </Button>
                  {lifecycle.stalled_at && (
                    <Button
                      size="sm" variant="ghost"
                      disabled={Boolean(ad.busyAction)}
                      data-testid="assignment-stall-clear"
                      onClick={() => void ad.stall({ stalled: false, reason: stallReason.trim() || null })}
                    >
                      Clear stall
                    </Button>
                  )}
                </div>
              </div>
            )}

            {(permissions.can_fail_assignment || permissions.can_fail_closing) && (
              <div class="mt-2 grid gap-2 border-t border-base-300 pt-2" data-testid="assignment-outcome-forms">
                <FormField label="Assignment failure / closing outcome reason">
                  <TextInput class="input-sm" value={closingReason}
                    data-testid="assignment-outcome-reason"
                    onInput={(e) => setClosingReason((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <div class="flex flex-wrap gap-2">
                  {permissions.can_fail_assignment && (
                    <Button
                      size="sm" variant="ghost"
                      disabled={Boolean(ad.busyAction) || closingReason.trim().length < 2}
                      data-testid="assignment-failed-submit"
                      onClick={() => void ad.failAssignment({ reason: closingReason.trim() })}
                    >
                      Record failed assignment (contract preserved)
                    </Button>
                  )}
                  {permissions.can_fail_closing && (
                    <>
                      <Button
                        size="sm" variant="ghost"
                        disabled={Boolean(ad.busyAction) || closingReason.trim().length < 2}
                        data-testid="closing-delayed-submit"
                        onClick={() => void ad.closingOutcome('delayed', { reason: closingReason.trim() })}
                      >
                        Record delayed closing
                      </Button>
                      <Button
                        size="sm" variant="ghost"
                        disabled={Boolean(ad.busyAction) || closingReason.trim().length < 2}
                        data-testid="closing-failed-submit"
                        onClick={() => void ad.closingOutcome('failed', { reason: closingReason.trim() })}
                      >
                        Record failed closing
                      </Button>
                    </>
                  )}
                </div>
                <p class="text-xs text-base-content/60">
                  A failed assignment is not termination of the underlying acquisition contract.
                </p>
              </div>
            )}
          </div>
        </div>

        {permissions.can_renew_marketing && (
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-renew-marketing">
            <div class="font-semibold text-sm">Reopening &amp; renewed disposition marketing</div>
            <p class="text-xs text-base-content/60 mt-1">
              Renewed marketing opens a new marketing cycle and requires fresh readiness, preparation, preview, and approval.
              Prior approvals and agreements remain in history but cannot progress the reopened deal.
            </p>
            <div class="mt-2 grid gap-2">
              <FormField label="Reopen reason">
                <TextInput class="input-sm" value={renewReason}
                  data-testid="assignment-renew-reason"
                  onInput={(e) => setRenewReason((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <label class="label cursor-pointer justify-start gap-2 py-1">
                <input type="checkbox" class="checkbox checkbox-sm" checked={releaseBuyer}
                  data-testid="assignment-renew-release-buyer"
                  onChange={(e) => setReleaseBuyer((e.currentTarget as HTMLInputElement).checked)} />
                <span class="label-text text-xs">Release the prior selected buyer for replacement-buyer negotiations</span>
              </label>
              <label class="label cursor-pointer justify-start gap-2 py-1">
                <input type="checkbox" class="checkbox checkbox-sm" checked={acknowledgeExecuted}
                  data-testid="assignment-renew-ack-executed"
                  onChange={(e) => setAcknowledgeExecuted((e.currentTarget as HTMLInputElement).checked)} />
                <span class="label-text text-xs">
                  Acknowledge preserving the existing executed assignment agreement (required to release an executed selected buyer)
                </span>
              </label>
              <div>
                <Button
                  size="sm" variant="primary"
                  disabled={Boolean(ad.busyAction) || renewReason.trim().length < 2}
                  data-testid="assignment-renew-submit"
                  onClick={() => void ad.renewMarketing({
                    reason: renewReason.trim(),
                    release_buyer_selection: releaseBuyer,
                    acknowledge_executed_agreement: acknowledgeExecuted,
                  })}
                >
                  Reopen for renewed marketing
                </Button>
              </div>
            </div>
          </div>
        )}

        <div class="grid gap-3 md:grid-cols-2">
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-marketing-cycles">
            <div class="font-semibold text-sm">Marketing cycles</div>
            {overview.marketing_cycles.length === 0 ? (
              <p class="text-xs text-base-content/60 mt-1">No explicit marketing cycles recorded yet.</p>
            ) : (
              <ul class="mt-2 space-y-1 text-xs">
                {overview.marketing_cycles.map((c) => (
                  <li key={c.id} class="flex flex-wrap items-center gap-2">
                    <Badge variant={c.status === 'active' || c.status === 'open' ? 'success' : 'neutral'} size="sm">
                      Cycle {c.cycle_number}
                    </Badge>
                    <span>{c.status}</span>
                    <span class="text-base-content/60">opened {c.opened_at ? formatDateTime(c.opened_at) : '—'}</span>
                    {c.closed_at && <span class="text-base-content/60">closed {formatDateTime(c.closed_at)}</span>}
                    {c.close_reason && <span class="text-base-content/60">· {c.close_reason}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div class="rounded-box border border-base-300 p-3" data-testid="assignment-lifecycle-history">
            <div class="font-semibold text-sm">Assignment &amp; disposition history</div>
            {overview.history.length === 0 ? (
              <p class="text-xs text-base-content/60 mt-1">No assignment or disposition lifecycle events recorded yet.</p>
            ) : (
              <ul class="mt-2 space-y-1 text-xs">
                {overview.history.slice(0, 15).map((h) => (
                  <li key={h.id} class="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral" size="sm">{h.event_type.replace(/_/g, ' ')}</Badge>
                    <span class="text-base-content/60">{formatDateTime(h.occurred_at)}</span>
                    {h.notes && <span class="text-base-content/70">· {h.notes}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

