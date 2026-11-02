/**
 * frontend/src/hooks/useOfferSubmit.ts
 *
 * Owns the OfferModal's three submit actions (email draft PDF, send official
 * Documenso envelope, render preview) and their inline validation + pending
 * state. Extracted in PR 4 §8.5 so the presenter is pure UI: the presenter
 * still owns every form field and renders identically, but the API calls and
 * request assembly live here (the only layer allowed to call the API).
 *
 * The shared deal-term validation/body rules live in lib/offerTerms.ts.
 */

import { useState } from 'preact/hooks';
import { apiDraftOffer, apiPreviewOffer, apiSendOffer } from '../api/client';
import {
  contractLanguageBody,
  creativeBody,
  novationBody,
  subtoBody,
  validateContractLanguage,
  validateCreativeTerms,
  validateNovationTerms,
  validateSubtoTerms,
  type ContractLanguageOptions,
  type OfferDealTerms,
  type OfferFieldErrors,
} from '../lib/offerTerms';

export interface UseOfferSubmitParams {
  // Core fields.
  price: string;
  sellerName: string;
  sellerEmail: string;
  agentName: string;
  agentEmail: string;
  requireAgentSignature: boolean;
  previewMode: 'draft' | 'official';
  // Contract-language modifiers (EMD / buyer agent fees / included items).
  contractOptions: ContractLanguageOptions;
  // Deal-mode terms (validators + request bodies).
  terms: OfferDealTerms;
  // Entity / document context.
  effectiveId?: string;
  /** Documents-page mode: the operator picks the entity OR switches to manual. */
  entitySelector: boolean;
  manualEntry: boolean;
  hasSelectedEntity: boolean;
  /** A resolved entity id OR manual entry — gates every action. */
  hasResolvableEntity: boolean;
  propertyAddress: string;
  /** Edited template HTML for this one document (undefined = use the base). */
  customHtml?: string;
  onClose: () => void;
  onSuccess?: (message?: string) => void;
}

export interface UseOfferSubmitResult {
  isDrafting: boolean;
  isSending: boolean;
  isPreviewing: boolean;
  fieldErrors: OfferFieldErrors;
  actionError: string | null;
  clearFieldError: (field: keyof OfferFieldErrors) => void;
  /** Reset inline validation + action error (called when the modal reopens). */
  resetErrors: () => void;
  handleEmailDraft: () => Promise<void>;
  handleSendEnvelope: () => Promise<void>;
  handlePreview: () => Promise<void>;
}

export function useOfferSubmit(params: UseOfferSubmitParams): UseOfferSubmitResult {
  // Independent per-action pending states; the modal stays single-transaction
  // (all buttons + all inputs disable while any action is in flight).
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<OfferFieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);

  // Entity + per-generation document fields shared by all three actions.
  const documentFields = () => ({
    prospect_or_lead_id: params.effectiveId || undefined,
    dialer_source: params.terms.effectiveSource,
    // Sent whenever an address is resolved — manual entry, a lead's address, or
    // a listing picked from the selected agent's listings. The backend treats an
    // explicit property_address as an override of the record-derived address.
    property_address: params.propertyAddress.trim() || undefined,
    custom_html: params.customHtml,
  });

  const clearFieldError = (field: keyof OfferFieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const resetErrors = () => {
    setFieldErrors({});
    setActionError(null);
  };

  // Shared entity validation for the three action handlers.
  const validateEntity = (errors: OfferFieldErrors) => {
    if (!params.entitySelector) return;
    if (params.manualEntry) {
      if (!params.propertyAddress.trim()) errors.propertyAddress = 'Enter the property address.';
    } else if (!params.hasSelectedEntity) {
      errors.entity = 'Select a lead or agent, or switch to manual entry.';
    }
  };

  // ── Action A: Email Draft Offer (Resend draft path) ────────────────────
  const handleEmailDraft = async () => {
    const errors: OfferFieldErrors = {};
    if (!params.price || parseFloat(params.price) <= 0) errors.price = 'Enter a valid purchase price.';
    // A draft goes to the listing agent when there is one, and to the seller on
    // an off-market lead (no agent). Require only that SOME recipient exists.
    const hasRecipient =
      !!params.agentEmail.trim() || !!params.sellerEmail.trim();
    if (!hasRecipient) {
      errors.agentEmail =
        'Enter the agent email, or the seller email for an off-market lead.';
    }
    validateCreativeTerms(errors, params.terms);
    validateNovationTerms(errors, params.terms);
    validateSubtoTerms(errors, params.terms);
    validateContractLanguage(errors, params.contractOptions);
    validateEntity(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !params.hasResolvableEntity) return;

    setIsDrafting(true);
    setActionError(null);

    try {
      const data = await apiDraftOffer({
        purchase_price: parseFloat(params.price),
        seller_name: params.sellerName.trim() || undefined,
        seller_email: params.sellerEmail.trim() || undefined,
        agent_name: params.agentName.trim() || undefined,
        agent_email: params.agentEmail.trim() || undefined,
        ...documentFields(),
        ...creativeBody(params.terms),
        ...novationBody(params.terms),
        ...subtoBody(params.terms),
        ...contractLanguageBody(params.contractOptions),
      });

      if (params.onSuccess) {
        const fallbackRecipient = params.agentEmail.trim() || params.sellerEmail.trim();
        params.onSuccess(
          data.mock
            ? '⚠️ Mock mode: no Resend API key is configured on the server — the draft was logged but NOT actually emailed.'
            : `Draft PDF emailed to ${data.draft_sent_to || fallbackRecipient}`,
        );
      }
      params.onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to email draft PDF.');
    } finally {
      setIsDrafting(false);
    }
  };

  // ── Action B: Send Official Documenso Envelope (signature path) ─────────
  const handleSendEnvelope = async () => {
    const errors: OfferFieldErrors = {};
    if (!params.price || parseFloat(params.price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!params.sellerName.trim()) errors.sellerName = 'Seller name is required.';
    if (!params.sellerEmail.trim()) errors.sellerEmail = 'Seller email is required.';
    if (params.requireAgentSignature) {
      if (!params.agentName.trim()) errors.agentName = 'Required when the agent signature toggle is on.';
      if (!params.agentEmail.trim()) errors.agentEmail = 'Required when the agent signature toggle is on.';
    }
    validateCreativeTerms(errors, params.terms);
    validateNovationTerms(errors, params.terms);
    validateSubtoTerms(errors, params.terms);
    validateContractLanguage(errors, params.contractOptions);
    validateEntity(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !params.hasResolvableEntity) return;

    setIsSending(true);
    setActionError(null);

    try {
      const data = await apiSendOffer({
        purchase_price: parseFloat(params.price),
        seller_name: params.sellerName.trim(),
        seller_email: params.sellerEmail.trim(),
        agent_name: params.agentName.trim() || undefined,
        agent_email: params.agentEmail.trim() || undefined,
        require_agent_signature: params.requireAgentSignature,
        ...documentFields(),
        ...creativeBody(params.terms),
        ...novationBody(params.terms),
        ...subtoBody(params.terms),
        ...contractLanguageBody(params.contractOptions),
      });

      if (params.onSuccess) {
        params.onSuccess(
          data.mock
            ? '⚠️ Mock mode: no real Documenso API key is configured on the server — the envelope was logged but NOT actually sent.'
            : `Official envelope sent via Documenso (Document ID: ${data.document_id})`,
        );
      }
      params.onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to send Documenso envelope.');
    } finally {
      setIsSending(false);
    }
  };

  // ── Action P: Preview the contract PDF (read-only render, zero side effects) ─
  const handlePreview = async () => {
    const errors: OfferFieldErrors = {};
    if (!params.price || parseFloat(params.price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (params.previewMode === 'official') {
      if (!params.sellerName.trim()) errors.sellerName = 'Seller name is required for the official contract.';
      if (!params.sellerEmail.trim()) errors.sellerEmail = 'Seller email is required for the official contract.';
      if (params.requireAgentSignature) {
        if (!params.agentName.trim()) errors.agentName = 'Required when the agent signature toggle is on.';
        if (!params.agentEmail.trim()) errors.agentEmail = 'Required when the agent signature toggle is on.';
      }
    }
    validateCreativeTerms(errors, params.terms);
    validateNovationTerms(errors, params.terms);
    validateSubtoTerms(errors, params.terms);
    validateContractLanguage(errors, params.contractOptions);
    validateEntity(errors);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !params.hasResolvableEntity) return;

    // Open the tab synchronously (user gesture) so popup blockers cannot
    // cancel it; the blob URL is assigned once the authenticated fetch settles
    // (mirrors useDocuments.viewContract).
    const win = window.open('', '_blank');
    setIsPreviewing(true);
    setActionError(null);
    try {
      const blob = await apiPreviewOffer({
        purchase_price: parseFloat(params.price),
        seller_name: params.sellerName.trim() || undefined,
        seller_email: params.sellerEmail.trim() || undefined,
        agent_name: params.agentName.trim() || undefined,
        agent_email: params.agentEmail.trim() || undefined,
        // The server forces the flag off for draft-mode renders anyway; only
        // the official preview surfaces the r3 acknowledgement block.
        require_agent_signature: params.previewMode === 'official' && params.requireAgentSignature,
        preview_mode: params.previewMode,
        ...documentFields(),
        ...creativeBody(params.terms),
        ...novationBody(params.terms),
        ...subtoBody(params.terms),
        ...contractLanguageBody(params.contractOptions),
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

  return {
    isDrafting,
    isSending,
    isPreviewing,
    fieldErrors,
    actionError,
    clearFieldError,
    resetErrors,
    handleEmailDraft,
    handleSendEnvelope,
    handlePreview,
  };
}
