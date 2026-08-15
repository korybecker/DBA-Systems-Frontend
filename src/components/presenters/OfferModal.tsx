import { useState, useEffect } from 'preact/hooks';
import { apiDraftOffer, apiPreviewOffer, apiSendOffer } from '../../api/client';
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

type FieldErrors = Partial<
  Record<
    'price' | 'sellerName' | 'sellerEmail' | 'agentName' | 'agentEmail' | 'downPayment' | 'amortizationPeriod' | 'sellerNet',
    string
  >
>;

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

  // Creative (seller-financing) terms — revealed by a toggle on the agent
  // dialer. Down Payment + Amortization Period anchor the financing terms;
  // Interest Rate and Balloon are individually optional.
  const [creativeDeal, setCreativeDeal] = useState(false);
  const [downPayment, setDownPayment] = useState('');
  const [amortizationPeriod, setAmortizationPeriod] = useState('');
  const [interestRate, setInterestRate] = useState('');
  const [balloon, setBalloon] = useState('');

  // Novation (renovate/flip) terms — revealed by a toggle on the agent
  // dialer. Seller Net Proceeds is the fixed net payout; Flip Days is optional
  // (server defaults to 120). Mutually exclusive with the creative toggle.
  const [novationDeal, setNovationDeal] = useState(false);
  const [sellerNet, setSellerNet] = useState('');
  const [flipDays, setFlipDays] = useState('');

  // Independent per-action pending states; the modal stays single-transaction
  // (all buttons + all inputs disable while any action is in flight).
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);

  // Which render variant the Preview button produces. Official is the default
  // because it is the contract the parties would actually sign.
  const [previewMode, setPreviewMode] = useState<'draft' | 'official'>('official');

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const isBusy = externalIsGenerating || isDrafting || isSending || isPreviewing;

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
      setCreativeDeal(false);
      setDownPayment('');
      setAmortizationPeriod('');
      setInterestRate('');
      setBalloon('');
      setNovationDeal(false);
      setSellerNet('');
      setFlipDays('');
      setPreviewMode('official');
      setFieldErrors({});
      setActionError(null);
    }
  }, [isOpen, defaultEmail, defaultSellerName, defaultAgentName, defaultAgentEmail]);

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  // Creative terms ride on the agent agreement only. When the toggle is on,
  // the core pair (down payment + amortization period) is required; interest
  // rate and balloon are individually optional.
  const validateCreativeTerms = (errors: FieldErrors) => {
    if (!creativeDeal || dialerSource !== 'agents') return;
    if (!downPayment || parseFloat(downPayment) <= 0) {
      errors.downPayment = 'Enter a down payment amount.';
    }
    if (!amortizationPeriod || parseInt(amortizationPeriod, 10) <= 0) {
      errors.amortizationPeriod = 'Enter an amortization period (years).';
    }
  };

  const creativeBody = () => ({
    creative_deal: creativeDeal && dialerSource === 'agents',
    down_payment:
      creativeDeal && dialerSource === 'agents' && downPayment !== '' && parseFloat(downPayment) > 0
        ? parseFloat(downPayment)
        : undefined,
    amortization_period:
      creativeDeal && dialerSource === 'agents' && amortizationPeriod !== '' && parseInt(amortizationPeriod, 10) > 0
        ? parseInt(amortizationPeriod, 10)
        : undefined,
    interest_rate:
      creativeDeal && dialerSource === 'agents' && interestRate !== '' && !Number.isNaN(parseFloat(interestRate))
        ? parseFloat(interestRate)
        : undefined,
    balloon:
      creativeDeal && dialerSource === 'agents' && balloon !== '' && parseFloat(balloon) > 0
        ? parseFloat(balloon)
        : undefined,
  });

  // Novation (flip) terms ride on the agent agreement. The fixed seller net
  // payout is required when the toggle is on; flip days is optional.
  const validateNovationTerms = (errors: FieldErrors) => {
    if (!novationDeal || dialerSource !== 'agents') return;
    if (!sellerNet || parseFloat(sellerNet) <= 0) {
      errors.sellerNet = 'Enter the seller net payout amount.';
    }
  };

  const novationBody = () => ({
    novation_deal: novationDeal && dialerSource === 'agents',
    seller_net:
      novationDeal && dialerSource === 'agents' && sellerNet !== '' && parseFloat(sellerNet) > 0
        ? parseFloat(sellerNet)
        : undefined,
    flip_days:
      novationDeal && dialerSource === 'agents' && flipDays !== '' && parseInt(flipDays, 10) > 0
        ? parseInt(flipDays, 10)
        : undefined,
  });

  // The agent dialer offers two deal-mode toggles (creative vs novation) that
  // are mutually exclusive — flipping one on clears the other so exactly one
  // deal-specific template renders.
  const handleCreativeToggle = (on: boolean) => {
    setCreativeDeal(on);
    if (on) setNovationDeal(false);
  };

  const handleNovationToggle = (on: boolean) => {
    setNovationDeal(on);
    if (on) {
      setCreativeDeal(false);
      setRequireAgentSignature(false);
    }
  };

  // ── Action A: Email Draft PDF to Agent (Resend draft path) ──────────────
  const handleEmailDraft = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!agentEmail.trim()) errors.agentEmail = 'Agent email is required — the draft is delivered there.';
    validateCreativeTerms(errors);
    validateNovationTerms(errors);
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
        ...creativeBody(),
        ...novationBody(),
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
    validateCreativeTerms(errors);
    validateNovationTerms(errors);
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
        ...creativeBody(),
        ...novationBody(),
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

  // ── Action P: Preview the contract PDF (read-only render, zero side effects) ─
  const handlePreview = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (previewMode === 'official') {
      if (!sellerName.trim()) errors.sellerName = 'Seller name is required for the official contract.';
      if (!sellerEmail.trim()) errors.sellerEmail = 'Seller email is required for the official contract.';
      if (requireAgentSignature) {
        if (!agentName.trim()) errors.agentName = 'Required when the agent signature toggle is on.';
        if (!agentEmail.trim()) errors.agentEmail = 'Required when the agent signature toggle is on.';
      }
    }
    validateCreativeTerms(errors);
    validateNovationTerms(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !prospectOrLeadId) return;

    // Open the tab synchronously (user gesture) so popup blockers cannot
    // cancel it; the blob URL is assigned once the authenticated fetch settles
    // (mirrors useDocuments.viewContract).
    const win = window.open('', '_blank');
    setIsPreviewing(true);
    setActionError(null);
    try {
      const blob = await apiPreviewOffer({
        prospect_or_lead_id: prospectOrLeadId,
        dialer_source: dialerSource,
        purchase_price: parseFloat(price),
        seller_name: sellerName.trim() || undefined,
        seller_email: sellerEmail.trim() || undefined,
        agent_name: agentName.trim() || undefined,
        agent_email: agentEmail.trim() || undefined,
        // The server forces the flag off for draft-mode renders anyway; only
        // the official preview surfaces the r3 acknowledgement block.
        require_agent_signature: previewMode === 'official' && requireAgentSignature,
        preview_mode: previewMode,
        ...creativeBody(),
        ...novationBody(),
      });
      const url = URL.createObjectURL(blob);
      if (win) {
        win.location.href = url;
      } else {
        window.location.href = url;
      }
      // Revoke after a generous window to avoid object-URL leaks.
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (err: any) {
      win?.close();
      setActionError(err?.message || 'Failed to render preview.');
    } finally {
      setIsPreviewing(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      lockClose={isBusy}
      title={`⚡ Send ${dialerSource === 'agents' ? (creativeDeal ? 'Creative' : novationDeal ? 'Novation' : 'On-Market Agent') : 'Direct Cash'} Offer`}
      actionsClassName="flex-wrap"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isBusy}>
            Cancel
          </Button>
          <Button
            variant="ghost"
            outline
            className="whitespace-normal h-auto min-h-12 py-2 leading-tight"
            onClick={handlePreview}
            loading={isPreviewing}
            disabled={isBusy || !prospectOrLeadId}
            title="Render the contract as a PDF in a new tab — no email, no envelope, nothing saved"
          >
            👁 Preview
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

        <Toggle
          label="Preview mode"
          checked={previewMode === 'official'}
          onChange={(on) => setPreviewMode(on ? 'official' : 'draft')}
          disabled={isBusy}
          hint={
            previewMode === 'official'
              ? 'Official — the e-signature contract as recipients will see it (signature/date fields appear as blank space).'
              : 'Draft — the token-free draft PDF the listing agent would receive.'
          }
        />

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
          disabled={isBusy || novationDeal}
          hint={
            novationDeal
              ? 'Not available on novation agreements — the contract is signed by Buyer + Seller only.'
              : !requireAgentSignature
                ? 'Off — the agent receives an acknowledgement-free envelope (Buyer + Seller only).'
                : undefined
          }
        />

        {dialerSource === 'agents' && (
          <Toggle
            label="Creative deal — seller financing terms"
            checked={creativeDeal}
            onChange={handleCreativeToggle}
            disabled={isBusy}
            hint={
              creativeDeal
                ? 'On — the contract renders owner-financed terms (down payment, amortization, interest, balloon).'
                : 'Off — a standard cash-on-close agent agreement renders.'
            }
          />
        )}

        {dialerSource === 'agents' && creativeDeal && (
          <div class="rounded-lg border border-base-300 p-3 space-y-3 bg-base-200/40">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Down Payment ($)" error={fieldErrors.downPayment}>
                <TextInput
                  type="number"
                  error={!!fieldErrors.downPayment}
                  min="1"
                  placeholder="e.g. 25000"
                  value={downPayment}
                  onInput={(e: any) => { setDownPayment(e.target.value); clearFieldError('downPayment'); }}
                  disabled={isBusy}
                />
              </FormField>

              <FormField label="Amortization Period (years)" error={fieldErrors.amortizationPeriod}>
                <TextInput
                  type="number"
                  error={!!fieldErrors.amortizationPeriod}
                  min="1"
                  placeholder="e.g. 30"
                  value={amortizationPeriod}
                  onInput={(e: any) => { setAmortizationPeriod(e.target.value); clearFieldError('amortizationPeriod'); }}
                  disabled={isBusy}
                />
              </FormField>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Interest Rate (%, optional)" hint="Blank omits the rate line — e.g. 0% owner financing.">
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 5.9"
                  value={interestRate}
                  onInput={(e: any) => setInterestRate(e.target.value)}
                  disabled={isBusy}
                />
              </FormField>

              <FormField label="Balloon Payment ($, optional)" hint="Final lump sum due at the end of the financing term.">
                <TextInput
                  type="number"
                  min="1"
                  placeholder="e.g. 75000"
                  value={balloon}
                  onInput={(e: any) => setBalloon(e.target.value)}
                  disabled={isBusy}
                />
              </FormField>
            </div>
          </div>
        )}

        {dialerSource === 'agents' && (
          <Toggle
            label="Novation deal — renovate & flip terms"
            checked={novationDeal}
            onChange={handleNovationToggle}
            disabled={isBusy}
            hint={
              novationDeal
                ? 'On — the contract renders a renovation/marketing/novation agreement with a fixed seller net payout.'
                : 'Off — a standard on-market agent agreement renders.'
            }
          />
        )}

        {dialerSource === 'agents' && novationDeal && (
          <div class="rounded-lg border border-base-300 p-3 space-y-3 bg-base-200/40">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Seller Net Proceeds ($)" error={fieldErrors.sellerNet}>
                <TextInput
                  type="number"
                  error={!!fieldErrors.sellerNet}
                  min="1"
                  placeholder="e.g. 155000"
                  value={sellerNet}
                  onInput={(e: any) => { setSellerNet(e.target.value); clearFieldError('sellerNet'); }}
                  disabled={isBusy}
                />
              </FormField>

              <FormField label="Flip Days (optional)" hint="Blank defaults to 120 days to renovate and secure an end buyer.">
                <TextInput
                  type="number"
                  min="1"
                  placeholder="e.g. 120"
                  value={flipDays}
                  onInput={(e: any) => setFlipDays(e.target.value)}
                  disabled={isBusy}
                />
              </FormField>
            </div>
          </div>
        )}

        {actionError && (
          <Alert variant="error" className="text-sm py-2">
            {actionError}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
