import { useState, useEffect } from 'preact/hooks';
import { apiDraftOffer, apiSendOffer } from '../../api/client';
import { Alert, Button, FormField, Modal, TextInput, Toggle } from '../ui';

export interface OfferModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  defaultSellerName?: string;
  defaultAgentName?: string;
  defaultAgentEmail?: string;
  prospectOrLeadId?: string;
  dialerSource?: 'prospects' | 'agents';
  onClose: () => void;
  onSuccess?: (message?: string) => void;
  isGenerating?: boolean;
}

type FieldErrors = Partial<Record<'price' | 'sellerName' | 'sellerEmail' | 'agentName' | 'agentEmail', string>>;

export function OfferModal({
  isOpen,
  defaultEmail = '',
  defaultSellerName = '',
  defaultAgentName = '',
  defaultAgentEmail = '',
  prospectOrLeadId,
  dialerSource = 'prospects',
  onClose,
  onSuccess,
  isGenerating: externalIsGenerating = false,
}: OfferModalProps) {
  const [price, setPrice] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [requireAgentSignature, setRequireAgentSignature] = useState(false);

  // Independent per-action pending states; the modal stays single-transaction
  // (both buttons + all inputs disable while either action is in flight).
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const isBusy = externalIsGenerating || isDrafting || isSending;

  useEffect(() => {
    if (isOpen) {
      // Prefill from the lead/agent record, but every field stays editable —
      // manual operator input is the authoritative source at send time.
      setSellerEmail(defaultEmail);
      setSellerName(defaultSellerName);
      setAgentName(defaultAgentName);
      setAgentEmail(defaultAgentEmail);
      setPrice('');
      setRequireAgentSignature(false);
      setFieldErrors({});
      setActionError(null);
    }
  }, [isOpen, defaultEmail, defaultSellerName, defaultAgentName, defaultAgentEmail]);

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  // ── Action A: Email Draft PDF to Agent (Resend draft path) ──────────────
  const handleEmailDraft = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!agentEmail.trim()) errors.agentEmail = 'Agent email is required — the draft is delivered there.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !prospectOrLeadId) return;

    setIsDrafting(true);
    setActionError(null);

    try {
      const data = await apiDraftOffer({
        prospect_or_lead_id: prospectOrLeadId,
        dialer_source: dialerSource,
        purchase_price: parseFloat(price),
        seller_name: sellerName.trim() || undefined,
        seller_email: sellerEmail.trim() || undefined,
        agent_name: agentName.trim() || undefined,
        agent_email: agentEmail.trim(),
      });

      if (onSuccess) {
        onSuccess(
          data.mock
            ? '⚠️ Mock mode: no Resend API key is configured on the server — the draft was logged but NOT actually emailed.'
            : `Draft PDF emailed to ${data.draft_sent_to || agentEmail}`
        );
      }
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to email draft PDF.');
    } finally {
      setIsDrafting(false);
    }
  };

  // ── Action B: Send Official Documenso Envelope (signature path) ─────────
  const handleSendEnvelope = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!sellerName.trim()) errors.sellerName = 'Seller name is required.';
    if (!sellerEmail.trim()) errors.sellerEmail = 'Seller email is required.';
    if (requireAgentSignature) {
      if (!agentName.trim()) errors.agentName = 'Required when the agent signature toggle is on.';
      if (!agentEmail.trim()) errors.agentEmail = 'Required when the agent signature toggle is on.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !prospectOrLeadId) return;

    setIsSending(true);
    setActionError(null);

    try {
      const data = await apiSendOffer({
        prospect_or_lead_id: prospectOrLeadId,
        dialer_source: dialerSource,
        purchase_price: parseFloat(price),
        seller_name: sellerName.trim(),
        seller_email: sellerEmail.trim(),
        agent_name: agentName.trim() || undefined,
        agent_email: agentEmail.trim() || undefined,
        require_agent_signature: requireAgentSignature,
      });

      if (onSuccess) {
        onSuccess(
          data.mock
            ? '⚠️ Mock mode: no real Documenso API key is configured on the server — the envelope was logged but NOT actually sent.'
            : `Official envelope sent via Documenso (Document ID: ${data.document_id})`
        );
      }
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to send Documenso envelope.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      lockClose={isBusy}
      title={`⚡ Send ${dialerSource === 'agents' ? 'On-Market Agent' : 'Direct Cash'} Offer`}
      actionsClassName="flex-wrap"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isBusy}>
            Cancel
          </Button>
          <Button
            variant="info"
            outline
            className="whitespace-normal h-auto min-h-12 py-2 leading-tight"
            onClick={handleEmailDraft}
            loading={isDrafting}
            disabled={isBusy || !prospectOrLeadId}
            title="Email a flat, token-free draft PDF to the agent for review (Resend)"
          >
            📧 Email Draft to Agent
          </Button>
          <Button
            variant="success"
            className="whitespace-normal h-auto min-h-12 py-2 leading-tight"
            onClick={handleSendEnvelope}
            loading={isSending}
            disabled={isBusy || !prospectOrLeadId}
            title="Dispatch the official e-signature envelope via Documenso"
          >
            ✍️ Send Official Envelope
          </Button>
        </>
      }
    >
      <div class="space-y-4">
        <FormField label="Purchase Price ($)" error={fieldErrors.price}>
          <TextInput
            type="number"
            error={!!fieldErrors.price}
            placeholder="e.g. 150000"
            value={price}
            onInput={(e: any) => { setPrice(e.target.value); clearFieldError('price'); }}
            disabled={isBusy}
          />
        </FormField>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Seller Name" error={fieldErrors.sellerName}>
            <TextInput
              type="text"
              error={!!fieldErrors.sellerName}
              placeholder="John & Jane Smith"
              value={sellerName}
              onInput={(e: any) => { setSellerName(e.target.value); clearFieldError('sellerName'); }}
              disabled={isBusy}
            />
          </FormField>

          <FormField label="Seller Email" error={fieldErrors.sellerEmail}>
            <TextInput
              type="email"
              error={!!fieldErrors.sellerEmail}
              placeholder="seller@example.com"
              value={sellerEmail}
              onInput={(e: any) => { setSellerEmail(e.target.value); clearFieldError('sellerEmail'); }}
              disabled={isBusy}
            />
          </FormField>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Agent Name" error={fieldErrors.agentName}>
            <TextInput
              type="text"
              error={!!fieldErrors.agentName}
              placeholder="Listing agent name"
              value={agentName}
              onInput={(e: any) => { setAgentName(e.target.value); clearFieldError('agentName'); }}
              disabled={isBusy}
            />
          </FormField>

          <FormField label="Agent Email" error={fieldErrors.agentEmail}>
            <TextInput
              type="email"
              error={!!fieldErrors.agentEmail}
              placeholder="agent@brokerage.com"
              value={agentEmail}
              onInput={(e: any) => { setAgentEmail(e.target.value); clearFieldError('agentEmail'); }}
              disabled={isBusy}
            />
          </FormField>
        </div>

        <Toggle
          label="Require listing agent signature on the official envelope"
          checked={requireAgentSignature}
          onChange={setRequireAgentSignature}
          disabled={isBusy}
          hint={
            !requireAgentSignature
              ? 'Off — the agent receives an acknowledgement-free envelope (Buyer + Seller only).'
              : undefined
          }
        />

        {actionError && (
          <Alert variant="error" className="text-sm py-2">
            {actionError}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
