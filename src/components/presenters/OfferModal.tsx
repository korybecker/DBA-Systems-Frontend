import { useState, useEffect, useRef } from 'preact/hooks';
import { apiDraftOffer, apiPreviewOffer, apiSendOffer } from '../../api/client';
import { useEntityPicker, type EntityOption } from '../../hooks/useEntityPicker';
import { useAgentListings } from '../../hooks/useAgentListings';
import { useOfferDocumentEditor } from '../../hooks/useOfferDocumentEditor';
import { Alert, Badge, Button, FormField, Modal, SelectInput, TextArea, TextInput, Toggle } from '../ui';

export interface OfferModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  defaultSellerName?: string;
  defaultAgentName?: string;
  defaultAgentEmail?: string;
  prospectOrLeadId?: string;
  dialerSource?: 'prospects' | 'agents';
  /**
   * The listing agent's id, when the caller already knows it (dialer/lead
   * flows). Enables the agent-listings property-address dropdown so the
   * contract's subject property is one of that agent's actual listings instead
   * of the agent's office address. In entity-selector mode the agent id is
   * resolved from the picked entity instead.
   */
  agentId?: string;
  onClose: () => void;
  onSuccess?: (message?: string) => void;
  isGenerating?: boolean;
  /**
   * Documents-page mode: no dialer context, so the operator first chooses the
   * lead/agent the document applies to (or manual entry). When false the modal
   * behaves exactly as the dialer flows always have.
   */
  entitySelector?: boolean;
  /** Expose the per-generation document content editor (manager/admin only). */
  canEditDocument?: boolean;
}

type FieldErrors = Partial<
  Record<
    'price' | 'sellerName' | 'sellerEmail' | 'agentName' | 'agentEmail' | 'downPayment' | 'amortizationPeriod' | 'sellerNet' | 'entity' | 'propertyAddress' | 'cashToSeller' | 'loanBalance' | 'existingInterestRate' | 'monthlyPayment',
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
  agentId,
  onClose,
  onSuccess,
  isGenerating: externalIsGenerating = false,
  entitySelector = false,
  canEditDocument = false,
}: OfferModalProps) {
  const [price, setPrice] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [requireAgentSignature, setRequireAgentSignature] = useState(false);

  // ── Documents-page entity selection (entitySelector mode only) ──────────
  // The operator matches the document to an existing lead/agent, or switches
  // to manual entry (no entity) and types the parties themselves.
  const picker = useEntityPicker();
  const [selectedEntity, setSelectedEntity] = useState<EntityOption | null>(null);
  const [manualEntry, setManualEntry] = useState(false);
  const [propertyAddress, setPropertyAddress] = useState('');
  // Chosen listing id when the operator picks from the agent's listings
  // dropdown; kept separate from the raw address so the <select> stays stable.
  const [selectedListingId, setSelectedListingId] = useState('');

  // Per-generation document editor (manager/admin). The edited copy rides on
  // the next request as custom_html; the base template is never saved.
  const editor = useOfferDocumentEditor();
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [editorWrap, setEditorWrap] = useState(true);
  const [editorFind, setEditorFind] = useState('');
  const [editorFindIndex, setEditorFindIndex] = useState<number | null>(null);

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

  // Subject-To (existing-financing) terms — revealed by a toggle. The buyer
  // takes title subject to the seller's existing mortgage. Cash to Seller,
  // Loan Balance, Existing Interest Rate, and Monthly PITI are required when
  // the toggle is on; arrears, servicer, and loan number are optional.
  const [subtoDeal, setSubtoDeal] = useState(false);
  const [cashToSeller, setCashToSeller] = useState('');
  const [loanBalance, setLoanBalance] = useState('');
  const [existingInterestRate, setExistingInterestRate] = useState('');
  const [monthlyPayment, setMonthlyPayment] = useState('');
  const [arrearsAmount, setArrearsAmount] = useState('');
  const [loanServicer, setLoanServicer] = useState('');
  const [loanNumber, setLoanNumber] = useState('');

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
      setSubtoDeal(false);
      setCashToSeller('');
      setLoanBalance('');
      setExistingInterestRate('');
      setMonthlyPayment('');
      setArrearsAmount('');
      setLoanServicer('');
      setLoanNumber('');
      setPreviewMode('official');
      setFieldErrors({});
      setActionError(null);
      // Documents-page entity state resets on every open.
      setSelectedEntity(null);
      setManualEntry(false);
      setPropertyAddress('');
      setSelectedListingId('');
      picker.setQuery('');
      picker.setKind('lead');
      editor.close();
    }
    // picker.setQuery/setKind and editor.close are stable useState/useCallback
    // setters — intentionally omitted from the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, defaultEmail, defaultSellerName, defaultAgentName, defaultAgentEmail]);

  // ── Effective entity + manual-entry resolution ──────────────────────────
  // Dialer mode always has an explicit id. Documents-page mode resolves from
  // the picker, or falls back to manual entry (no id — parties typed below).
  const effectiveId = entitySelector ? selectedEntity?.id : prospectOrLeadId;
  const effectiveSource: 'prospects' | 'agents' = entitySelector
    ? selectedEntity?.kind === 'agent'
      ? 'agents'
      : 'prospects'
    : dialerSource;
  const isManualEntry = entitySelector && manualEntry;
  // A document can be generated when it resolves to an entity OR the operator
  // chose manual entry (parties typed by hand, no lead/agent id required).
  const hasResolvableEntity = !!effectiveId || isManualEntry;

  // The agent whose listings populate the property-address dropdown: the
  // picked entity in selector mode, or the caller-supplied agent id otherwise.
  const agentEntityId = entitySelector
    ? (selectedEntity?.kind === 'agent' ? selectedEntity.id : undefined)
    : agentId;
  // Only consult the agent's listings when the document's SUBJECT is the agent
  // itself (entity-selector agent pick, or an agent-id flow like the calendar)
  // — not when a specific listing/lead was already targeted (dialer property,
  // Lead Detail), where the addressed property is already unambiguous.
  const subjectIsAgent = !!agentEntityId && (!prospectOrLeadId || prospectOrLeadId === agentEntityId);
  const agentListings = useAgentListings(
    effectiveSource === 'agents' && subjectIsAgent ? agentEntityId : undefined,
  );

  // Seed the address from the agent's listings once they load (first listing,
  // unless the operator has already typed a manual address).
  useEffect(() => {
    if (effectiveSource !== 'agents' || !subjectIsAgent) return;
    if (!agentListings.listings.length) return;
    if (manualEntry && propertyAddress.trim()) return;
    if (selectedListingId) return;
    const chosen = agentListings.listings[0];
    setSelectedListingId(chosen.id);
    setPropertyAddress(chosen.address);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentListings.listings, effectiveSource, subjectIsAgent]);

  const handleSelectEntity = (option: EntityOption) => {
    setSelectedEntity(option);
    setManualEntry(false);
    setFieldErrors((prev) => ({ ...prev, entity: undefined }));
    if (option.kind === 'agent') {
      setAgentName(option.agentName || '');
      setAgentEmail(option.agentEmail || '');
      // An agent has no single subject property — the listings dropdown
      // (populated from the agent's listings) supplies the address.
      setPropertyAddress('');
      setSelectedListingId('');
    } else {
      setSellerName(option.ownerName || '');
      setSellerEmail(option.ownerEmail || '');
      setSelectedListingId('');
      if (option.address) setPropertyAddress(option.address);
    }
  };

  const handleToggleManual = (manual: boolean) => {
    setManualEntry(manual);
    setSelectedEntity(null);
    if (manual) {
      picker.setQuery('');
      // Manual entry: clear the agent identity prefill so the operator types it.
      setAgentName(defaultAgentName);
      setAgentEmail(defaultAgentEmail);
    }
  };

  // Shared entity validation for the three action handlers.
  const validateEntity = (errors: FieldErrors) => {
    if (!entitySelector) return;
    if (manualEntry) {
      if (!propertyAddress.trim()) errors.propertyAddress = 'Enter the property address.';
    } else if (!selectedEntity) {
      errors.entity = 'Select a lead or agent, or switch to manual entry.';
    }
  };

  // The document editor seeds from the base template for the current deal
  // configuration. Not manager/admin-gated here — the caller only exposes the
  // button when allowed, and the backend enforces the role on send.
  const loadDocumentEditor = () => {
    setEditorFind('');
    setEditorFindIndex(null);
    setEditorWrap(true);
    void editor.load({
      dialer_source: effectiveSource,
      creative_deal: creativeBody().creative_deal,
      novation_deal: novationBody().novation_deal,
      subto_deal: subtoBody().subto_deal,
    });
  };

  // Scroll the editor to a character offset (used by the section jump list).
  const scrollEditorTo = (index: number) => {
    const el = editorTextareaRef.current;
    if (!el) return;
    const line = (el.value.slice(0, index).match(/\n/g) || []).length;
    const lineHeight = parseFloat(window.getComputedStyle(el).lineHeight) || 16;
    el.scrollTop = Math.max(0, line * lineHeight - lineHeight * 3);
  };

  const jumpToSection = (index: number) => {
    const el = editorTextareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(index, index);
    scrollEditorTo(index);
  };

  const findInEditor = (direction: 1 | -1) => {
    const el = editorTextareaRef.current;
    const query = editorFind;
    if (!el || !query) return;
    const from = editorFindIndex === null
      ? (direction === 1 ? el.selectionEnd : el.selectionStart - 1)
      : (direction === 1 ? editorFindIndex + query.length : editorFindIndex - 1);
    let idx = direction === 1
      ? el.value.indexOf(query, Math.max(0, from))
      : el.value.lastIndexOf(query, Math.min(from, el.value.length));
    if (idx === -1) {
      // Wrap around so repeated clicks keep cycling.
      idx = direction === 1 ? el.value.indexOf(query) : el.value.lastIndexOf(query);
    }
    if (idx !== -1) {
      setEditorFindIndex(idx);
      el.focus();
      el.setSelectionRange(idx, idx + query.length);
      scrollEditorTo(idx);
    }
  };

  // Entity + per-generation document fields shared by all three actions.
  const documentFields = () => ({
    prospect_or_lead_id: effectiveId || undefined,
    dialer_source: effectiveSource,
    // Sent whenever an address is resolved — manual entry, a lead's address, or
    // a listing picked from the selected agent's listings. The backend treats an
    // explicit property_address as an override of the record-derived address.
    property_address: propertyAddress.trim() || undefined,
    custom_html: editor.isCustomized ? editor.customHtml : undefined,
  });

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  // Creative terms ride on the agent agreement only. When the toggle is on,
  // the core pair (down payment + amortization period) is required; interest
  // rate and balloon are individually optional.
  const validateCreativeTerms = (errors: FieldErrors) => {
    if (!creativeDeal || effectiveSource !== 'agents') return;
    if (!downPayment || parseFloat(downPayment) <= 0) {
      errors.downPayment = 'Enter a down payment amount.';
    }
    if (!amortizationPeriod || parseInt(amortizationPeriod, 10) <= 0) {
      errors.amortizationPeriod = 'Enter an amortization period (years).';
    }
  };

  const creativeBody = () => ({
    creative_deal: creativeDeal && effectiveSource === 'agents',
    down_payment:
      creativeDeal && effectiveSource === 'agents' && downPayment !== '' && parseFloat(downPayment) > 0
        ? parseFloat(downPayment)
        : undefined,
    amortization_period:
      creativeDeal && effectiveSource === 'agents' && amortizationPeriod !== '' && parseInt(amortizationPeriod, 10) > 0
        ? parseInt(amortizationPeriod, 10)
        : undefined,
    interest_rate:
      creativeDeal && effectiveSource === 'agents' && interestRate !== '' && !Number.isNaN(parseFloat(interestRate))
        ? parseFloat(interestRate)
        : undefined,
    balloon:
      creativeDeal && effectiveSource === 'agents' && balloon !== '' && parseFloat(balloon) > 0
        ? parseFloat(balloon)
        : undefined,
  });

  // Novation (flip) terms ride on the agent agreement. The fixed seller net
  // payout is required when the toggle is on; flip days is optional.
  const validateNovationTerms = (errors: FieldErrors) => {
    if (!novationDeal || effectiveSource !== 'agents') return;
    if (!sellerNet || parseFloat(sellerNet) <= 0) {
      errors.sellerNet = 'Enter the seller net payout amount.';
    }
  };

  const novationBody = () => ({
    novation_deal: novationDeal && effectiveSource === 'agents',
    seller_net:
      novationDeal && effectiveSource === 'agents' && sellerNet !== '' && parseFloat(sellerNet) > 0
        ? parseFloat(sellerNet)
        : undefined,
    flip_days:
      novationDeal && effectiveSource === 'agents' && flipDays !== '' && parseInt(flipDays, 10) > 0
        ? parseInt(flipDays, 10)
        : undefined,
  });

  // The agent dialer offers two deal-mode toggles (creative vs novation) that
  // are mutually exclusive — flipping one on clears the other so exactly one
  // deal-specific template renders. The subject-to toggle is a third,
  // mutually-exclusive deal mode available to both flows.
  const handleCreativeToggle = (on: boolean) => {
    setCreativeDeal(on);
    if (on) {
      setNovationDeal(false);
      setSubtoDeal(false);
    }
  };

  const handleNovationToggle = (on: boolean) => {
    setNovationDeal(on);
    if (on) {
      setCreativeDeal(false);
      setSubtoDeal(false);
      setRequireAgentSignature(false);
    }
  };

  // Subject-To (existing-financing) terms. The core existing-mortgage
  // economics are required when the toggle is on; arrears/servicer/loan number
  // are optional. Unlike novation, the subject-to agreement supports the
  // optional listing-agent acknowledgement (r3), so it does not force the
  // agent signature off.
  const validateSubtoTerms = (errors: FieldErrors) => {
    if (!subtoDeal) return;
    if (cashToSeller === '' || parseFloat(cashToSeller) < 0) {
      errors.cashToSeller = 'Enter the cash paid to the seller (0 is allowed).';
    }
    if (!loanBalance || parseFloat(loanBalance) <= 0) {
      errors.loanBalance = 'Enter the existing mortgage balance.';
    }
    if (existingInterestRate === '' || Number.isNaN(parseFloat(existingInterestRate)) || parseFloat(existingInterestRate) < 0) {
      errors.existingInterestRate = 'Enter the existing interest rate.';
    }
    if (!monthlyPayment || parseFloat(monthlyPayment) <= 0) {
      errors.monthlyPayment = 'Enter the monthly PITI payment.';
    }
  };

  const subtoBody = () => ({
    subto_deal: subtoDeal,
    cash_to_seller:
      subtoDeal && cashToSeller !== '' && !Number.isNaN(parseFloat(cashToSeller))
        ? parseFloat(cashToSeller)
        : undefined,
    loan_balance:
      subtoDeal && loanBalance !== '' && parseFloat(loanBalance) > 0 ? parseFloat(loanBalance) : undefined,
    existing_interest_rate:
      subtoDeal && existingInterestRate !== '' && !Number.isNaN(parseFloat(existingInterestRate))
        ? parseFloat(existingInterestRate)
        : undefined,
    monthly_payment:
      subtoDeal && monthlyPayment !== '' && parseFloat(monthlyPayment) > 0 ? parseFloat(monthlyPayment) : undefined,
    arrears_amount:
      subtoDeal && arrearsAmount !== '' && parseFloat(arrearsAmount) >= 0 ? parseFloat(arrearsAmount) : undefined,
    loan_servicer: subtoDeal && loanServicer.trim() ? loanServicer.trim() : undefined,
    loan_number: subtoDeal && loanNumber.trim() ? loanNumber.trim() : undefined,
  });

  const handleSubtoToggle = (on: boolean) => {
    setSubtoDeal(on);
    if (on) {
      setCreativeDeal(false);
      setNovationDeal(false);
    }
  };

  // ── Action A: Email Draft PDF to Agent (Resend draft path) ──────────────
  const handleEmailDraft = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!agentEmail.trim()) errors.agentEmail = 'Agent email is required — the draft is delivered there.';
    validateCreativeTerms(errors);
    validateNovationTerms(errors);
    validateSubtoTerms(errors);
    validateEntity(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !hasResolvableEntity) return;

    setIsDrafting(true);
    setActionError(null);

    try {
      const data = await apiDraftOffer({
        purchase_price: parseFloat(price),
        seller_name: sellerName.trim() || undefined,
        seller_email: sellerEmail.trim() || undefined,
        agent_name: agentName.trim() || undefined,
        agent_email: agentEmail.trim(),
        ...documentFields(),
        ...creativeBody(),
        ...novationBody(),
        ...subtoBody(),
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
    validateSubtoTerms(errors);
    validateEntity(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !hasResolvableEntity) return;

    setIsSending(true);
    setActionError(null);

    try {
      const data = await apiSendOffer({
        purchase_price: parseFloat(price),
        seller_name: sellerName.trim(),
        seller_email: sellerEmail.trim(),
        agent_name: agentName.trim() || undefined,
        agent_email: agentEmail.trim() || undefined,
        require_agent_signature: requireAgentSignature,
        ...documentFields(),
        ...creativeBody(),
        ...novationBody(),
        ...subtoBody(),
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
    validateSubtoTerms(errors);
    validateEntity(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !hasResolvableEntity) return;

    // Open the tab synchronously (user gesture) so popup blockers cannot
    // cancel it; the blob URL is assigned once the authenticated fetch settles
    // (mirrors useDocuments.viewContract).
    const win = window.open('', '_blank');
    setIsPreviewing(true);
    setActionError(null);
    try {
      const blob = await apiPreviewOffer({
        purchase_price: parseFloat(price),
        seller_name: sellerName.trim() || undefined,
        seller_email: sellerEmail.trim() || undefined,
        agent_name: agentName.trim() || undefined,
        agent_email: agentEmail.trim() || undefined,
        // The server forces the flag off for draft-mode renders anyway; only
        // the official preview surfaces the r3 acknowledgement block.
        require_agent_signature: previewMode === 'official' && requireAgentSignature,
        preview_mode: previewMode,
        ...documentFields(),
        ...creativeBody(),
        ...novationBody(),
        ...subtoBody(),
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

  const dealLabel = effectiveSource === 'agents'
    ? (subtoDeal ? 'Subject-To' : creativeDeal ? 'Creative' : novationDeal ? 'Novation' : 'On-Market Agent')
    : (subtoDeal ? 'Subject-To' : 'Direct Cash');
  const modalTitle = entitySelector ? '⚡ Create Document' : `⚡ Send ${dealLabel} Offer`;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      lockClose={isBusy}
      title={modalTitle}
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
            disabled={isBusy || !hasResolvableEntity}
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
            disabled={isBusy || !hasResolvableEntity}
            title="Email a flat, token-free draft PDF to the agent for review (Resend)"
          >
            📧 Email Draft to Agent
          </Button>
          <Button
            variant="success"
            className="whitespace-normal h-auto min-h-12 py-2 leading-tight"
            onClick={handleSendEnvelope}
            loading={isSending}
            disabled={isBusy || !hasResolvableEntity}
            title="Dispatch the official e-signature envelope via Documenso"
          >
            ✍️ Send Official Envelope
          </Button>
        </>
      }
    >
      <div class="space-y-4">
        {entitySelector && (
          <div class="rounded-lg border border-base-300 p-3 space-y-3 bg-base-200/40">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="font-semibold text-sm">Applies to</span>
              <div class="flex gap-2">
                <Button
                  size="xs"
                  variant={manualEntry ? 'ghost' : 'primary'}
                  outline={manualEntry}
                  onClick={() => handleToggleManual(false)}
                  disabled={isBusy}
                >
                  Lead / Agent
                </Button>
                <Button
                  size="xs"
                  variant={manualEntry ? 'primary' : 'ghost'}
                  outline={!manualEntry}
                  onClick={() => handleToggleManual(true)}
                  disabled={isBusy}
                >
                  None — manual entry
                </Button>
              </div>
            </div>

            {!manualEntry && (
              <>
                <div class="flex gap-4">
                  {(['lead', 'agent'] as const).map((k) => (
                    <label key={k} class="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="radio"
                        class="radio radio-sm"
                        name="entity-kind"
                        checked={picker.kind === k}
                        onChange={() => { picker.setKind(k); setSelectedEntity(null); }}
                        disabled={isBusy}
                      />
                      {k === 'lead' ? 'Lead' : 'Agent'}
                    </label>
                  ))}
                </div>

                {selectedEntity ? (
                  <div class="flex items-center justify-between gap-2 rounded bg-base-100 border border-base-300 px-3 py-2">
                    <span class="text-sm truncate">
                      <Badge variant="primary" size="sm">{selectedEntity.kind}</Badge>{' '}
                      {selectedEntity.label}
                    </span>
                    <Button size="xs" variant="ghost" onClick={() => setSelectedEntity(null)} disabled={isBusy}>
                      Change
                    </Button>
                  </div>
                ) : (
                  <div class="space-y-2">
                    <TextInput
                      placeholder={picker.kind === 'lead' ? 'Search leads by name or address…' : 'Search agents by name…'}
                      value={picker.query}
                      onInput={(e: any) => picker.setQuery(e.target.value)}
                      disabled={isBusy}
                      error={!!fieldErrors.entity}
                    />
                    {fieldErrors.entity && <p class="text-error text-xs">{fieldErrors.entity}</p>}
                    {picker.isLoading && <p class="text-xs text-base-content/50">Searching…</p>}
                    {picker.error && <p class="text-error text-xs">{picker.error}</p>}
                    {picker.options.length > 0 && (
                      <ul class="menu menu-sm bg-base-100 border border-base-300 rounded-box max-h-48 overflow-auto w-full">
                        {picker.options.map((opt) => (
                          <li key={opt.id}>
                            <button type="button" onClick={() => handleSelectEntity(opt)}>
                              <span class="truncate">{opt.label}</span>
                              {opt.address && <span class="text-xs text-base-content/50 truncate">{opt.address}</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}

            {manualEntry && (
              <FormField label="Property Address" error={fieldErrors.propertyAddress} hint="Shown on the contract when no lead record is used.">
                <TextInput
                  type="text"
                  error={!!fieldErrors.propertyAddress}
                  placeholder="123 Main St, Nashville, TN 37201"
                  value={propertyAddress}
                  onInput={(e: any) => { setPropertyAddress(e.target.value); clearFieldError('propertyAddress'); }}
                  disabled={isBusy}
                />
              </FormField>
            )}
          </div>
        )}

        {/* Agent-listings property dropdown: when the document is generated
            against an agent, the subject property is one of that agent's
            listings rather than the agent's office address. The <select> seeds
            the address; the text field lets the operator override it. */}
        {effectiveSource === 'agents' && subjectIsAgent && !isManualEntry && (
          <div class="rounded-lg border border-base-300 p-3 space-y-3 bg-base-200/40">
            <FormField
              label="Property Address (agent's listings)"
              error={fieldErrors.propertyAddress}
              hint={
                agentListings.isLoading
                  ? 'Loading the agent\u2019s listings…'
                  : agentListings.listings.length > 0
                    ? 'Select the listing this contract applies to.'
                    : 'No listings found for this agent — type the property address below.'
              }
            >
              {agentListings.listings.length > 0 && (
                <SelectInput
                  value={selectedListingId}
                  onChange={(e: any) => {
                    const id = e.target.value;
                    setSelectedListingId(id);
                    const chosen = agentListings.listings.find((l) => l.id === id);
                    if (chosen) setPropertyAddress(chosen.address);
                    clearFieldError('propertyAddress');
                  }}
                  disabled={isBusy}
                >
                  {agentListings.listings.map((l) => (
                    <option key={l.id} value={l.id}>{l.address}</option>
                  ))}
                </SelectInput>
              )}
              <TextInput
                type="text"
                class={agentListings.listings.length > 0 ? 'mt-2' : ''}
                error={!!fieldErrors.propertyAddress}
                placeholder="123 Main St, Nashville, TN 37201"
                value={propertyAddress}
                onInput={(e: any) => { setPropertyAddress(e.target.value); clearFieldError('propertyAddress'); }}
                disabled={isBusy}
              />
            </FormField>
            {agentListings.error && <p class="text-error text-xs">{agentListings.error}</p>}
          </div>
        )}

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

        {effectiveSource === 'agents' && (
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

        {effectiveSource === 'agents' && creativeDeal && (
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

        {effectiveSource === 'agents' && (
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

        {effectiveSource === 'agents' && novationDeal && (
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

        <Toggle
          label="Subject-To deal — take over the existing mortgage"
          checked={subtoDeal}
          onChange={handleSubtoToggle}
          disabled={isBusy}
          hint={
            subtoDeal
              ? 'On — the contract renders the existing-mortgage economics (cash to seller, loan balance, rate, PITI, arrears).'
              : 'Off — a standard purchase agreement renders.'
          }
        />

        {subtoDeal && (
          <div class="rounded-lg border border-base-300 p-3 space-y-3 bg-base-200/40">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Cash to Seller ($)" error={fieldErrors.cashToSeller} hint="Down payment to the seller at closing; 0 is allowed.">
                <TextInput
                  type="number"
                  min="0"
                  error={!!fieldErrors.cashToSeller}
                  placeholder="e.g. 10000"
                  value={cashToSeller}
                  onInput={(e: any) => { setCashToSeller(e.target.value); clearFieldError('cashToSeller'); }}
                  disabled={isBusy}
                />
              </FormField>

              <FormField label="Existing Loan Balance ($)" error={fieldErrors.loanBalance} hint="Unpaid principal the buyer takes subject to.">
                <TextInput
                  type="number"
                  min="1"
                  error={!!fieldErrors.loanBalance}
                  placeholder="e.g. 180000"
                  value={loanBalance}
                  onInput={(e: any) => { setLoanBalance(e.target.value); clearFieldError('loanBalance'); }}
                  disabled={isBusy}
                />
              </FormField>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Existing Interest Rate (%)" error={fieldErrors.existingInterestRate}>
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  error={!!fieldErrors.existingInterestRate}
                  placeholder="e.g. 3.5"
                  value={existingInterestRate}
                  onInput={(e: any) => { setExistingInterestRate(e.target.value); clearFieldError('existingInterestRate'); }}
                  disabled={isBusy}
                />
              </FormField>

              <FormField label="Monthly PITI Payment ($)" error={fieldErrors.monthlyPayment}>
                <TextInput
                  type="number"
                  min="1"
                  error={!!fieldErrors.monthlyPayment}
                  placeholder="e.g. 1400"
                  value={monthlyPayment}
                  onInput={(e: any) => { setMonthlyPayment(e.target.value); clearFieldError('monthlyPayment'); }}
                  disabled={isBusy}
                />
              </FormField>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Amount to Bring Current / Arrears ($, optional)" hint="Back payments needed to reinstate the loan.">
                <TextInput
                  type="number"
                  min="0"
                  placeholder="e.g. 2500"
                  value={arrearsAmount}
                  onInput={(e: any) => setArrearsAmount(e.target.value)}
                  disabled={isBusy}
                />
              </FormField>

              <FormField label="Lender / Servicer (optional)">
                <TextInput
                  type="text"
                  placeholder="e.g. Acme Loan Servicing"
                  value={loanServicer}
                  onInput={(e: any) => setLoanServicer(e.target.value)}
                  disabled={isBusy}
                />
              </FormField>
            </div>

            <FormField label="Loan Number (optional)">
              <TextInput
                type="text"
                placeholder="e.g. LN-123456"
                value={loanNumber}
                onInput={(e: any) => setLoanNumber(e.target.value)}
                disabled={isBusy}
              />
            </FormField>
          </div>
        )}

        {canEditDocument && (
          <div class="rounded-lg border border-base-300 p-3 space-y-3 bg-base-200/40">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="font-semibold text-sm">Document content</span>
              {!editor.isOpen ? (
                <Button
                  size="xs"
                  variant="ghost"
                  outline
                  onClick={loadDocumentEditor}
                  loading={editor.isLoading}
                  disabled={isBusy}
                  title="Load the base template and edit it for this one document"
                >
                  ✏️ Customize for this document
                </Button>
              ) : (
                <div class="flex items-center gap-2">
                  {editor.isCustomized && <Badge variant="warning" size="sm">Customized</Badge>}
                  <Button size="xs" variant="ghost" onClick={editor.reset} disabled={isBusy || !editor.isCustomized}>
                    Reset to base
                  </Button>
                  <Button size="xs" variant="ghost" onClick={editor.close} disabled={isBusy}>
                    Hide
                  </Button>
                </div>
              )}
            </div>

            {editor.error && <Alert variant="error" className="text-sm py-2">{editor.error}</Alert>}
            <p class="text-xs text-base-content/60">
              Edit the base template for this one document. The base template is never changed — your edits
              apply only when this document is generated.
            </p>

            {editor.isOpen && (
              <>
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <p class="text-xs text-base-content/50">
                    Base template: <code class="font-mono">{editor.templateKey}</code>
                  </p>
                  <div class="flex items-center gap-3">
                    <label class="flex items-center gap-1.5 text-xs cursor-pointer select-none">
                      <input
                        type="checkbox"
                        class="checkbox checkbox-xs"
                        checked={editorWrap}
                        onChange={(e: any) => setEditorWrap(e.target.checked)}
                        disabled={isBusy}
                      />
                      Wrap lines
                    </label>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setEditorWrap((w) => !w)}
                      title="Toggle between wrapped and horizontally-scrollable lines"
                    >
                      {editorWrap ? '↔ No-wrap' : '↵ Wrap'}
                    </Button>
                  </div>
                </div>

                {editor.sections.length > 0 && (
                  <div class="flex items-center gap-2">
                    <span class="text-xs text-base-content/50 shrink-0">Jump to</span>
                    <SelectInput
                      class="select-sm text-xs"
                      value=""
                      onChange={(e: any) => {
                        const value = e.target.value;
                        if (value !== '') {
                          jumpToSection(Number(value));
                          e.target.value = '';
                        }
                      }}
                      disabled={isBusy}
                    >
                      <option value="">Section…</option>
                      {editor.sections.map((section) => (
                        <option key={section.id} value={section.index}>{section.label}</option>
                      ))}
                    </SelectInput>
                  </div>
                )}

                <div class="flex items-center gap-2">
                  <TextInput
                    class="input-sm text-xs"
                    placeholder="Find in document…"
                    value={editorFind}
                    onInput={(e: any) => { setEditorFind(e.target.value); setEditorFindIndex(null); }}
                    disabled={isBusy}
                  />
                  <Button size="xs" variant="ghost" outline onClick={() => findInEditor(-1)} disabled={isBusy || !editorFind}>
                    Prev
                  </Button>
                  <Button size="xs" variant="ghost" outline onClick={() => findInEditor(1)} disabled={isBusy || !editorFind}>
                    Next
                  </Button>
                </div>

                <TextArea
                  innerRef={editorTextareaRef}
                  className={`font-mono text-xs leading-relaxed ${editorWrap ? 'whitespace-pre-wrap break-words overflow-x-hidden' : 'whitespace-pre overflow-x-auto'}`}
                  rows={20}
                  spellcheck={false}
                  data-testid="document-content-editor"
                  value={editor.bodyHtml}
                  onInput={(e: any) => editor.setBodyHtml(e.target.value)}
                  disabled={isBusy}
                />

                <details class="text-xs">
                  <summary class="cursor-pointer text-base-content/60">Page setup &amp; styles (read-only)</summary>
                  <pre class="mt-2 max-h-40 overflow-auto rounded bg-base-100 border border-base-300 p-2 text-[10px] leading-snug">{editor.headHtml}</pre>
                </details>

                <p class="text-xs text-base-content/50">
                  {editor.bodyHtml.length.toLocaleString()} characters · keep{' '}
                  <code class="font-mono">{'{{signature, r1}}'}</code>, <code class="font-mono">{'{{date, r1}}'}</code>{' '}
                  and the r2 equivalents intact so signature envelopes stay valid.
                </p>
              </>
            )}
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
