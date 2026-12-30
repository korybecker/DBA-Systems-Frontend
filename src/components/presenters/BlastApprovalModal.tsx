/**
 * frontend/src/components/presenters/BlastApprovalModal.tsx
 *
 * Admin review + approval preview for a queued buyer blast (Task 0.1).
 *
 * Shows exactly what recipients will receive — subject line, sandboxed HTML
 * email preview, approved buyer-facing price, recipient count, selected
 * attachments, and any missing required information — and lets the admin edit
 * the separate buyer-facing distribution terms (never the acquisition offer
 * price), explicitly select approved buyer-facing documents (original signed
 * contracts stay restricted behind an explicit authorization checkbox), save
 * to refresh the preview, and only then approve the send.
 *
 * The approved preview hash is echoed on approval so terms edited after the
 * preview was generated are rejected server-side instead of silently changing
 * a pending send.
 */

import { useEffect, useState } from 'preact/hooks';

import {
  Alert,
  Badge,
  Button,
  FormField,
  LoadingBlock,
  Modal,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';
import type {
  BlastApprovalPreview,
  BuyerDistributionPayload,
  BuyerSaleBasis,
} from '../../lib/types';

// Mirrors backend VALID_SALE_BASES (buyers/schemas.py) and the
// buyer_distributions.sale_basis DB CHECK — change all copies together.
export const BUYER_SALE_BASIS_LABELS: Record<BuyerSaleBasis, string> = {
  assignable_contract: 'Assignable contractual interest (A-B assignment)',
  owned_property: 'Company-owned property (direct sale)',
};

const MISSING_FIELD_LABELS: Record<string, string> = {
  buyer_asking_price: 'Buyer-facing asking price is required before approval.',
  recipients: 'No matched recipients — add buyer markets before sending.',
};

export interface BlastApprovalModalProps {
  preview: BlastApprovalPreview | null;
  loading: boolean;
  error: string | null;
  saving: boolean;
  approving: boolean;
  onClose: () => void;
  onSaveDistribution: (leadId: string, payload: BuyerDistributionPayload) => Promise<void>;
  onConfirmApprove: () => Promise<void>;
  /** Phase 5D.3 explicit approval capability (defaults true for legacy callers). */
  canApproveMarketing?: boolean;
}

function moneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function parseOptionalMoney(
  raw: string,
): { ok: true; value: number | null } | { ok: false } {
  const cleaned = raw.trim().replace(/[$,]/g, '');
  if (!cleaned) return { ok: true, value: null };
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return { ok: false };
  return { ok: true, value: parsed };
}

function trimmedOrNull(raw: string): string | null {
  const cleaned = raw.trim();
  return cleaned ? cleaned : null;
}

export function BlastApprovalModal({
  preview,
  loading,
  error,
  saving,
  approving,
  onClose,
  onSaveDistribution,
  onConfirmApprove,
  canApproveMarketing = true,
}: BlastApprovalModalProps) {
  const [askingPrice, setAskingPrice] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedArv, setEstimatedArv] = useState('');
  const [renovationCost, setRenovationCost] = useState('');
  const [earnestMoney, setEarnestMoney] = useState('');
  const [closingDeadline, setClosingDeadline] = useState('');
  const [propertyInformation, setPropertyInformation] = useState('');
  const [additionalTerms, setAdditionalTerms] = useState('');
  const [saleBasis, setSaleBasis] = useState<BuyerSaleBasis>('assignable_contract');
  const [disclosureText, setDisclosureText] = useState('');
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [allowSensitiveDocuments, setAllowSensitiveDocuments] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Reset the editor whenever the reviewed preview snapshot changes (save
  // refresh, approval error refresh, or a different blast opened).
  useEffect(() => {
    const dist = preview?.distribution ?? null;
    setAskingPrice(moneyInput(dist?.buyer_asking_price));
    setDescription(dist?.property_description ?? '');
    setEstimatedArv(moneyInput(dist?.estimated_arv));
    setRenovationCost(moneyInput(dist?.estimated_renovation_cost));
    setEarnestMoney(moneyInput(dist?.buyer_earnest_money));
    setClosingDeadline(dist?.closing_deadline ?? '');
    setPropertyInformation(dist?.property_information ?? '');
    setAdditionalTerms(dist?.additional_terms ?? '');
    setSaleBasis(dist?.sale_basis ?? 'assignable_contract');
    setDisclosureText(dist?.disclosure_text ?? '');
    setSelectedDocumentIds(
      (dist?.approved_documents ?? [])
        .map((doc) => doc.document_id)
        .filter((id): id is string => Boolean(id)),
    );
    setAllowSensitiveDocuments(
      (dist?.approved_documents ?? []).some((doc) => doc.is_sensitive),
    );
    setDirty(false);
    setFormError(null);
  }, [preview?.blast_id, preview?.preview_hash, preview?.distribution?.updated_at]);

  const markDirty = () => setDirty(true);

  const toggleDocument = (documentId: string, checked: boolean) => {
    setSelectedDocumentIds((current) =>
      checked
        ? (current.includes(documentId) ? current : [...current, documentId])
        : current.filter((id) => id !== documentId),
    );
    markDirty();
  };

  const availableDocuments = preview?.distribution?.available_documents
    ?? preview?.available_documents
    ?? [];
  const hasSensitiveSelected = availableDocuments.some(
    (doc) => doc.sensitive && selectedDocumentIds.includes(doc.id),
  );
  const isAwaitingApproval = preview?.status === 'awaiting_approval';
  const canApprove = Boolean(
    canApproveMarketing
    && preview
    && isAwaitingApproval
    && preview.can_approve
    && !dirty
    && !saving
    && !approving
    && preview.lead_id,
  );

  const handleSave = async () => {
    if (!preview?.lead_id) return;
    const moneyFields: Array<{ label: string; raw: string }> = [
      { label: 'Buyer-facing asking price', raw: askingPrice },
      { label: 'Estimated after-repair value', raw: estimatedArv },
      { label: 'Estimated renovation cost', raw: renovationCost },
      { label: 'Buyer earnest money', raw: earnestMoney },
    ];
    const parsedMoney: Record<string, number | null> = {};
    for (const field of moneyFields) {
      const parsed = parseOptionalMoney(field.raw);
      if (!parsed.ok) {
        setFormError(`${field.label} must be a non-negative dollar amount.`);
        return;
      }
      parsedMoney[field.label] = parsed.value;
    }
    if (hasSensitiveSelected && !allowSensitiveDocuments) {
      setFormError(
        'Explicit authorization is required to attach original signed/envelope contracts.',
      );
      return;
    }
    setFormError(null);
    await onSaveDistribution(preview.lead_id, {
      buyer_asking_price: parsedMoney['Buyer-facing asking price'],
      property_description: trimmedOrNull(description),
      estimated_arv: parsedMoney['Estimated after-repair value'],
      estimated_renovation_cost: parsedMoney['Estimated renovation cost'],
      buyer_earnest_money: parsedMoney['Buyer earnest money'],
      closing_deadline: trimmedOrNull(closingDeadline),
      property_information: trimmedOrNull(propertyInformation),
      additional_terms: trimmedOrNull(additionalTerms),
      sale_basis: saleBasis,
      disclosure_text: trimmedOrNull(disclosureText),
      approved_document_ids: selectedDocumentIds,
      allow_sensitive_documents: allowSensitiveDocuments,
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      maxWidth="3xl"
      lockClose={saving || approving}
      testId="blast-approval-modal"
      title="Review Buyer Blast"
      actions={
        <>
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={saving || approving}
            testId="blast-approval-close"
          >
            Close
          </Button>
          {preview && isAwaitingApproval && (
            <Button
              variant="success"
              loading={approving}
              disabled={!canApprove}
              onClick={() => onConfirmApprove()}
              title={
                !preview.can_approve
                  ? 'Missing required buyer-facing information — save complete terms first.'
                  : dirty
                    ? 'Save your edits to refresh the preview before approving.'
                    : 'Approve and send the exact previewed content.'
              }
              testId="blast-approve-confirm"
            >
              Approve &amp; Send
            </Button>
          )}
        </>
      }
    >
      {loading && (
        <LoadingBlock height="h-40" testId="blast-preview-loading" />
      )}
      {error && (
        <Alert variant="error" testId="blast-preview-error">{error}</Alert>
      )}
      {!loading && preview && (
        <div class="space-y-4">
          {(preview.missing_required_fields?.length ?? 0) > 0 && (
            <Alert variant="warning" testId="blast-preview-missing">
              Missing required information:{' '}
              {preview.missing_required_fields
                .map((field) => MISSING_FIELD_LABELS[field] ?? field)
                .join(' ')}
            </Alert>
          )}
          {(preview.marketing_blockers?.length ?? 0) > 0 && (
            <Alert variant="warning" testId="blast-marketing-blockers">
              Marketing readiness blockers:{' '}
              {preview.marketing_blockers!
                .map((b) => b.message || b.code)
                .join('; ')}
            </Alert>
          )}
          {preview.approval_invalidated && (
            <Alert variant="warning" testId="blast-approval-invalidated">
              Approval invalidated: {preview.approval_invalidated_reason || 'Material changes require re-approval.'}
            </Alert>
          )}
          {!canApproveMarketing && isAwaitingApproval && (
            <Alert variant="info" testId="blast-approval-permission-required">
              Approval requires the independently granted buyer-marketing approval permission.
            </Alert>
          )}
          {!isAwaitingApproval && (
            <Alert variant="info" testId="blast-preview-snapshot-notice">
              This is the approved content snapshot — it reflects exactly what
              was (or will be) dispatched.
            </Alert>
          )}

          <div class="grid gap-3 md:grid-cols-2">
            <div class="rounded-box border border-base-300 p-3">
              <div class="text-xs uppercase text-base-content/50 mb-1">Subject line</div>
              <div class="font-semibold" data-testid="blast-preview-subject">
                {preview.subject}
              </div>
            </div>
            <div class="rounded-box border border-base-300 p-3">
              <div class="text-xs uppercase text-base-content/50 mb-1">Buyer-facing price</div>
              <div class="font-bold text-lg" data-testid="blast-preview-price">
                {preview.buyer_asking_price_display}
              </div>
            </div>
            <div class="rounded-box border border-base-300 p-3">
              <div class="text-xs uppercase text-base-content/50 mb-1">Recipients</div>
              <div class="font-semibold" data-testid="blast-preview-recipients">
                {preview.recipient_count}
              </div>
            </div>
            <div class="rounded-box border border-base-300 p-3">
              <div class="text-xs uppercase text-base-content/50 mb-1">Properties</div>
              <div class="text-sm" data-testid="blast-preview-addresses">
                {preview.lead_addresses.length > 0
                  ? preview.lead_addresses.join(' · ')
                  : 'Property unavailable'}
              </div>
            </div>
          </div>

          <div>
            <div class="text-xs uppercase text-base-content/50 mb-1">Selected attachments</div>
            <div data-testid="blast-preview-attachments">
              {preview.selected_attachments.length === 0 ? (
                <span class="text-sm text-base-content/50">
                  No attachments selected — the original signed acquisition agreement is not attached automatically.
                </span>
              ) : (
                <ul class="list-disc pl-5 text-sm space-y-1">
                  {preview.selected_attachments.map((attachment, index) => (
                    <li key={`${attachment.document_id ?? 'doc'}-${index}`}>
                      {attachment.filename}
                      {attachment.is_sensitive && (
                        <Badge variant="warning" size="sm">Sensitive original contract</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div>
            <div class="text-xs uppercase text-base-content/50 mb-1">Email body preview</div>
            <iframe
              title="Buyer email preview"
              sandbox=""
              srcdoc={preview.html_body}
              class="w-full h-72 border border-base-300 rounded-box bg-base-100"
              data-testid="blast-preview-body"
            />
          </div>

          {isAwaitingApproval && (
            <div class="rounded-box border border-base-300 p-4">
              <h4 class="font-bold mb-1">Buyer-facing distribution terms</h4>
              <p class="text-xs text-base-content/60 mb-3">
                These terms are separate from the acquisition purchase price.
                Saving changes refreshes the preview and requires an explicit
                approval of the new content.
              </p>
              {formError && (
                <Alert variant="error" testId="blast-form-error">{formError}</Alert>
              )}
              <div class="grid gap-3 md:grid-cols-2">
                <FormField
                  label="Buyer-facing asking price ($)"
                  hint="Required for approval. This is the buyer-facing price — never auto-filled from the acquisition price."
                >
                  <TextInput
                    type="number"
                    min="0"
                    step="0.01"
                    value={askingPrice}
                    onInput={(e: any) => { setAskingPrice(e.target.value); markDirty(); }}
                    placeholder="160000"
                    data-testid="blast-input-asking-price"
                  />
                </FormField>
                <FormField label="Closing deadline">
                  <TextInput
                    value={closingDeadline}
                    onInput={(e: any) => { setClosingDeadline(e.target.value); markDirty(); }}
                    placeholder="e.g. 21 days from assignment acceptance"
                    data-testid="blast-input-closing-deadline"
                  />
                </FormField>
                <FormField label="Estimated after-repair value ($)">
                  <TextInput
                    type="number"
                    min="0"
                    step="0.01"
                    value={estimatedArv}
                    onInput={(e: any) => { setEstimatedArv(e.target.value); markDirty(); }}
                    placeholder="Optional"
                    data-testid="blast-input-arv"
                  />
                </FormField>
                <FormField label="Estimated renovation cost ($)">
                  <TextInput
                    type="number"
                    min="0"
                    step="0.01"
                    value={renovationCost}
                    onInput={(e: any) => { setRenovationCost(e.target.value); markDirty(); }}
                    placeholder="Optional"
                    data-testid="blast-input-renovation"
                  />
                </FormField>
                <FormField label="Buyer earnest money requirement ($)">
                  <TextInput
                    type="number"
                    min="0"
                    step="0.01"
                    value={earnestMoney}
                    onInput={(e: any) => { setEarnestMoney(e.target.value); markDirty(); }}
                    placeholder="Optional"
                    data-testid="blast-input-earnest"
                  />
                </FormField>
                <FormField label="Disclosure basis">
                  <SelectInput
                    value={saleBasis}
                    onChange={(e: any) => {
                      setSaleBasis(e.target.value as BuyerSaleBasis);
                      markDirty();
                    }}
                    data-testid="blast-input-sale-basis"
                  >
                    <option value="assignable_contract">
                      {BUYER_SALE_BASIS_LABELS.assignable_contract}
                    </option>
                    <option value="owned_property">
                      {BUYER_SALE_BASIS_LABELS.owned_property}
                    </option>
                  </SelectInput>
                </FormField>
              </div>

              <div class="grid gap-3 mt-3">
                <FormField label="Property description">
                  <TextArea
                    rows={2}
                    value={description}
                    onInput={(e: any) => { setDescription(e.target.value); markDirty(); }}
                    placeholder="Buyer-facing property description"
                    data-testid="blast-input-description"
                  />
                </FormField>
                <FormField label="Available property information">
                  <TextArea
                    rows={2}
                    value={propertyInformation}
                    onInput={(e: any) => { setPropertyInformation(e.target.value); markDirty(); }}
                    placeholder="Occupancy, survey, access, condition notes, etc."
                    data-testid="blast-input-property-info"
                  />
                </FormField>
                <FormField label="Additional buyer-facing terms">
                  <TextArea
                    rows={2}
                    value={additionalTerms}
                    onInput={(e: any) => { setAdditionalTerms(e.target.value); markDirty(); }}
                    placeholder="Assignment fee, closing cost responsibility, etc."
                    data-testid="blast-input-additional-terms"
                  />
                </FormField>
                <FormField
                  label="Custom disclosure (optional)"
                  hint={
                    preview.distribution?.effective_disclosure
                      ? `Default disclosure in effect: ${preview.distribution.effective_disclosure}`
                      : 'Leave blank to use the basis-appropriate default disclosure.'
                  }
                >
                  <TextArea
                    rows={2}
                    value={disclosureText}
                    onInput={(e: any) => { setDisclosureText(e.target.value); markDirty(); }}
                    placeholder="Leave blank to use the default disclosure for the selected basis."
                    data-testid="blast-input-disclosure"
                  />
                </FormField>
              </div>

              <div class="mt-3">
                <div class="text-sm font-semibold mb-1">Approved buyer-facing documents</div>
                <p class="text-xs text-base-content/60 mb-2">
                  Nothing is attached by default. Select only documents approved
                  for buyer distribution (fliers, term sheets, disclosures).
                </p>
                {availableDocuments.length === 0 ? (
                  <p class="text-sm text-base-content/50" data-testid="blast-no-available-docs">
                    No documents are available for this property.
                  </p>
                ) : (
                  <div class="space-y-2" data-testid="blast-available-docs">
                    {availableDocuments.map((doc) => (
                      <label key={doc.id} class="flex items-start gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          class="checkbox checkbox-sm mt-0.5"
                          checked={selectedDocumentIds.includes(doc.id)}
                          disabled={!doc.has_pdf}
                          onChange={(e: any) => toggleDocument(doc.id, e.target.checked)}
                          data-testid={`blast-doc-${doc.id}`}
                        />
                        <span>
                          <span class="font-medium">{doc.title ?? doc.id}</span>
                          <span class="ml-2 text-xs text-base-content/50">
                            {doc.kind ?? 'document'}{doc.status ? ` · ${doc.status}` : ''}
                          </span>
                          {doc.sensitive && (
                            <Badge variant="warning" size="sm">Sensitive original contract</Badge>
                          )}
                          {!doc.has_pdf && (
                            <span class="ml-2 text-xs text-error">No stored PDF</span>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                {hasSensitiveSelected && (
                  <label class="flex items-start gap-2 text-sm text-warning mt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      class="checkbox checkbox-sm mt-0.5"
                      checked={allowSensitiveDocuments}
                      onChange={(e: any) => {
                        setAllowSensitiveDocuments(e.target.checked);
                        markDirty();
                      }}
                      data-testid="blast-allow-sensitive"
                    />
                    <span>
                      I explicitly authorize attaching the selected original
                      signed/envelope contract document(s) to this buyer blast.
                    </span>
                  </label>
                )}
              </div>

              {dirty && (
                <p class="text-xs text-warning mt-3" data-testid="blast-preview-dirty">
                  Unsaved changes — save the buyer-facing terms to refresh the
                  preview before approving.
                </p>
              )}
              <div class="mt-3 flex justify-end">
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={approving || !preview.lead_id || (hasSensitiveSelected && !allowSensitiveDocuments)}
                  onClick={() => void handleSave()}
                  testId="blast-distribution-save"
                >
                  Save Terms &amp; Refresh Preview
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
