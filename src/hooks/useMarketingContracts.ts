/**
 * frontend/src/hooks/useMarketingContracts.ts
 *
 * State, effects, and API interaction for the agent-offer contract generator on
 * the ADMIN Marketing page. Composed by useMarketing (nested under `contracts`)
 * so the presenter stays pure.
 *
 * The flow it owns:
 *  - open the contracts modal for one agent_offer entry,
 *  - multi-select that agent's listings (useAgentListings) with a per-listing
 *    asking price,
 *  - combine two or more selected listings into one joint contract (one PDF
 *    covering every address) with a single combined price,
 *  - generate a versioned draft contract per single listing or joint group
 *    (POST .../documents/generate),
 *  - list every version, preview a specific version's PDF, and revert a listing
 *    to an earlier version before the final send-off.
 *
 * On a successful generate/revert it fires `onDocumentsChanged(entryId)` so the
 * owning hook can refresh the worklist row — generation flips the entry's
 * `has_document` flag server-side, and the send/test gates read it from the
 * (otherwise stale) row.
 *
 * Deal economics are derived from the entry's offer_type (Cash / Subject-To /
 * Seller Finance) and collected as strings, then normalized to the backend
 * MarketingContractGenerateRequest shape on generate.
 *
 * Contract-language toggles (EMD on/off, Buyer pays agent fees on/off, and the
 * Cash-offer Included Items & Seller Belongings section + day count) default
 * to the historical wording and ride on every generate so a V2/V3 regeneration
 * can change those clauses without touching the rest of the terms.
 */

import { useCallback, useRef, useState } from 'preact/hooks';
import {
  apiGenerateMarketingEntryDocuments,
  apiGetMarketingEntryDocumentUrl,
  apiGetMarketingEntryDocuments,
  apiRevertMarketingEntryDocument,
  apiSendMarketingContractEnvelope,
} from '../api/client';
import type {
  MarketingContractGeneratePayload,
  MarketingEntry,
  MarketingEntryDocument,
  MarketingOfferType,
} from '../lib/types';
import { useAgentListings, type UseAgentListingsResult } from './useAgentListings';

export interface ContractTermField {
  key: string;
  label: string;
  hint?: string;
}

/** One contract being built: a single listing or a joint group of listings. */
export interface MarketingContractGroup {
  id: string;
  leadIds: string[];
  /** Combined asking price for the whole contract (form value). */
  price: string;
}

// Deal-mode term inputs, keyed by the entry's offer_type. Mirrors the
// backend documenso CreativeTermsMixin / SubjectToTermsMixin field names.
export const SUBTO_TERM_FIELDS: ContractTermField[] = [
  { key: 'cash_to_seller', label: 'Cash to seller ($)', hint: 'Down payment paid at closing.' },
  { key: 'loan_balance', label: 'Loan balance ($)', hint: 'Existing mortgage taken subject to.' },
  { key: 'existing_interest_rate', label: 'Existing interest rate (%)' },
  { key: 'monthly_payment', label: 'Monthly PITI ($)' },
  { key: 'arrears_amount', label: 'Arrears ($)', hint: 'Optional — amount to bring the loan current.' },
  { key: 'loan_servicer', label: 'Loan servicer', hint: 'Optional.' },
  { key: 'loan_number', label: 'Loan number', hint: 'Optional.' },
];

export const CREATIVE_TERM_FIELDS: ContractTermField[] = [
  { key: 'down_payment', label: 'Down payment ($)' },
  { key: 'amortization_period', label: 'Amortization period (years)' },
  { key: 'interest_rate', label: 'Interest rate (%)', hint: 'Optional.' },
  { key: 'balloon', label: 'Balloon ($)', hint: 'Optional.' },
];

export function termFieldsForOfferType(offerType: MarketingOfferType | null): ContractTermField[] {
  if (offerType === 'Subject-To') return SUBTO_TERM_FIELDS;
  if (offerType === 'Seller Finance') return CREATIVE_TERM_FIELDS;
  return [];
}

export interface UseMarketingContractsResult {
  contractsEntry: MarketingEntry | null;
  isContractsOpen: boolean;
  openContractsModal: (entry: MarketingEntry) => void;
  closeContractsModal: () => void;

  /** The entry agent's listings + multi-select helpers. */
  agentListings: UseAgentListingsResult;
  /** Joint contracts built from several selected listings. */
  groups: MarketingContractGroup[];
  /** Combine the currently checked listings into one joint contract. */
  groupSelected: () => void;
  /** Remove a joint group; its listings become selectable singles again. */
  removeGroup: (groupId: string) => void;
  setGroupPrice: (groupId: string, value: string) => void;
  /** Select every listing not already part of a joint group. */
  selectAllUnassigned: () => void;
  /** True when the listing is covered by a joint group. */
  isAssigned: (listingId: string) => boolean;

  /** Per-listing asking-price inputs, keyed by listing id. */
  prices: Record<string, string>;
  setPrice: (listingId: string, value: string) => void;
  /** Deal-mode term inputs, keyed by field name (strings for the form). */
  terms: Record<string, string>;
  setTerm: (key: string, value: string) => void;
  termFields: ContractTermField[];
  /** Include the current Earnest Money Deposit language (default on). */
  includeEmd: boolean;
  setIncludeEmd: (value: boolean) => void;
  /** Buyer pays realtor/agent fees (default on; off = Seller pays its own). */
  buyerPaysAgentFees: boolean;
  setBuyerPaysAgentFees: (value: boolean) => void;
  /** Include the Included Items & Seller Belongings section (Cash offers). */
  includeIncludedItems: boolean;
  setIncludeIncludedItems: (value: boolean) => void;
  /** Days Seller has after closing to remove belongings (form value). */
  sellerBelongingsDays: string;
  setSellerBelongingsDays: (value: string) => void;

  documents: MarketingEntryDocument[];
  documentsLoading: boolean;
  documentsError: string | null;

  isGenerating: boolean;
  generateError: string | null;
  generateNotice: string | null;
  generateContracts: () => Promise<void>;

  previewingDocId: string | null;
  previewDocument: (doc: MarketingEntryDocument) => Promise<void>;

  revertingDocId: string | null;
  revertDocument: (doc: MarketingEntryDocument) => Promise<void>;

  /** Official-envelope flow for one current generated contract. */
  envelopeTarget: MarketingEntryDocument | null;
  envelopeSellerName: string;
  envelopeSellerEmail: string;
  envelopeRequireAgentSignature: boolean;
  isSendingEnvelope: boolean;
  envelopeError: string | null;
  envelopeNotice: string | null;
  openEnvelopeModal: (doc: MarketingEntryDocument) => void;
  closeEnvelopeModal: () => void;
  setEnvelopeSellerName: (value: string) => void;
  setEnvelopeSellerEmail: (value: string) => void;
  setEnvelopeRequireAgentSignature: (value: boolean) => void;
  sendEnvelope: () => Promise<void>;
}

export interface UseMarketingContractsOptions {
  /**
   * Fired after a successful generate/revert with the affected entry id.
   * Generation flips the entry's server-side `has_document` flag, but the
   * owner's cached worklist row does not change — the owner uses this to
   * refresh it so the send/test gates unlock without an upload or reload.
   */
  onDocumentsChanged?: (entryId: string) => void;
}

export function useMarketingContracts(
  options: UseMarketingContractsOptions = {},
): UseMarketingContractsResult {
  const [contractsEntry, setContractsEntry] = useState<MarketingEntry | null>(null);
  const [isContractsOpen, setIsContractsOpen] = useState(false);

  const agentListings = useAgentListings(contractsEntry?.agent_id ?? null);

  const [prices, setPrices] = useState<Record<string, string>>({});
  const [terms, setTerms] = useState<Record<string, string>>({});
  // Contract-language toggles. Both default to the historical wording so an
  // untouched generate/regen produces the same document as before.
  const [includeEmd, setIncludeEmd] = useState(true);
  const [buyerPaysAgentFees, setBuyerPaysAgentFees] = useState(true);
  const [includeIncludedItems, setIncludeIncludedItems] = useState(true);
  const [sellerBelongingsDays, setSellerBelongingsDays] = useState('30');
  const [groups, setGroups] = useState<MarketingContractGroup[]>([]);
  const groupSeq = useRef(0);
  const [documents, setDocuments] = useState<MarketingEntryDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateNotice, setGenerateNotice] = useState<string | null>(null);
  const [previewingDocId, setPreviewingDocId] = useState<string | null>(null);
  const [revertingDocId, setRevertingDocId] = useState<string | null>(null);
  const [envelopeTarget, setEnvelopeTarget] = useState<MarketingEntryDocument | null>(null);
  const [envelopeSellerName, setEnvelopeSellerName] = useState('');
  const [envelopeSellerEmail, setEnvelopeSellerEmail] = useState('');
  const [envelopeRequireAgentSignature, setEnvelopeRequireAgentSignature] = useState(false);
  const [isSendingEnvelope, setIsSendingEnvelope] = useState(false);
  const [envelopeError, setEnvelopeError] = useState<string | null>(null);
  const [envelopeNotice, setEnvelopeNotice] = useState<string | null>(null);

  // Held in a ref so a fresh callback identity each render does not churn the
  // generate/revert useCallback dependency lists.
  const onDocumentsChangedRef = useRef(options.onDocumentsChanged);
  onDocumentsChangedRef.current = options.onDocumentsChanged;

  const loadDocuments = useCallback(async (entryId: string) => {
    setDocumentsLoading(true);
    setDocumentsError(null);
    try {
      const res = await apiGetMarketingEntryDocuments(entryId);
      setDocuments(res.items ?? []);
    } catch (err) {
      setDocumentsError(err instanceof Error ? err.message : 'Failed to load contracts');
    } finally {
      setDocumentsLoading(false);
    }
  }, []);

  const openContractsModal = useCallback(
    (entry: MarketingEntry) => {
      setContractsEntry(entry);
      setIsContractsOpen(true);
      setPrices({});
      setTerms({});
      setIncludeEmd(true);
      setBuyerPaysAgentFees(true);
      setIncludeIncludedItems(true);
      setSellerBelongingsDays('30');
      setGroups([]);
      groupSeq.current = 0;
      setGenerateError(null);
      setGenerateNotice(null);
      setDocuments([]);
      setEnvelopeTarget(null);
      setEnvelopeError(null);
      setEnvelopeNotice(null);
      setIsSendingEnvelope(false);
      void loadDocuments(entry.id);
    },
    [loadDocuments],
  );

  const closeContractsModal = useCallback(() => {
    setIsContractsOpen(false);
    setContractsEntry(null);
    setGenerateError(null);
    setGenerateNotice(null);
    setGroups([]);
    setEnvelopeTarget(null);
    setEnvelopeError(null);
    setEnvelopeNotice(null);
    agentListings.clearSelection();
  }, [agentListings]);

  const setPrice = useCallback((listingId: string, value: string) => {
    setPrices((prev) => ({ ...prev, [listingId]: value }));
  }, []);

  const setTerm = useCallback((key: string, value: string) => {
    setTerms((prev) => ({ ...prev, [key]: value }));
  }, []);

  const isAssigned = useCallback(
    (listingId: string) => groups.some((group) => group.leadIds.includes(listingId)),
    [groups],
  );

  const groupSelected = useCallback(() => {
    const selected = agentListings.selectedIds;
    if (selected.length < 2) {
      setGenerateError('Select at least two listings to combine into one contract.');
      return;
    }
    const assigned = new Set(groups.flatMap((group) => group.leadIds));
    const leadIds = selected.filter((id) => !assigned.has(id));
    if (leadIds.length < 2) {
      setGenerateError('Select at least two ungrouped listings to combine.');
      return;
    }
    groupSeq.current += 1;
    setGroups((prev) => [...prev, { id: `group-${groupSeq.current}`, leadIds, price: '' }]);
    agentListings.clearSelection();
    setGenerateError(null);
    setGenerateNotice(null);
  }, [agentListings, groups]);

  const removeGroup = useCallback((groupId: string) => {
    setGroups((prev) => prev.filter((group) => group.id !== groupId));
    setGenerateError(null);
    setGenerateNotice(null);
  }, []);

  const setGroupPrice = useCallback((groupId: string, value: string) => {
    setGroups((prev) =>
      prev.map((group) => (group.id === groupId ? { ...group, price: value } : group)),
    );
  }, []);

  const selectAllUnassigned = useCallback(() => {
    const assigned = new Set(groups.flatMap((group) => group.leadIds));
    const unassigned = agentListings.listings
      .map((listing) => listing.id)
      .filter((id) => !assigned.has(id));
    const current = agentListings.selectedIds.filter((id) => !assigned.has(id));
    agentListings.setSelection(current.length === unassigned.length ? [] : unassigned);
  }, [agentListings, groups]);

  const generateContracts = useCallback(async () => {
    if (!contractsEntry) return;
    const assigned = new Set(groups.flatMap((group) => group.leadIds));
    const singleIds = agentListings.selectedIds.filter((id) => !assigned.has(id));
    if (groups.length === 0 && singleIds.length === 0) {
      setGenerateError('Select at least one listing to generate.');
      return;
    }

    const items: { lead_ids: string[]; purchase_price: number }[] = [];
    for (const group of groups) {
      const raw = group.price.trim();
      const price = Number(raw);
      if (!raw || Number.isNaN(price) || price <= 0) {
        setGenerateError('Enter a valid asking price for every combined contract.');
        return;
      }
      items.push({ lead_ids: group.leadIds, purchase_price: price });
    }
    for (const id of singleIds) {
      const raw = (prices[id] ?? '').trim();
      const price = Number(raw);
      if (!raw || Number.isNaN(price) || price <= 0) {
        setGenerateError('Enter a valid asking price for every selected listing.');
        return;
      }
      items.push({ lead_ids: [id], purchase_price: price });
    }

    setGenerateError(null);
    setGenerateNotice(null);
    setIsGenerating(true);
    try {
      const payload = buildGeneratePayload(contractsEntry, items, terms, {
        includeEmd,
        buyerPaysAgentFees,
        includeIncludedItems,
        sellerBelongingsDays,
      });
      const res = await apiGenerateMarketingEntryDocuments(contractsEntry.id, payload);
      setDocuments(res.items ?? []);
      setGenerateNotice(`Generated ${items.length} contract(s).`);
      onDocumentsChangedRef.current?.(contractsEntry.id);
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Failed to generate contracts');
    } finally {
      setIsGenerating(false);
    }
  }, [contractsEntry, agentListings.selectedIds, groups, prices, terms, includeEmd, buyerPaysAgentFees, includeIncludedItems, sellerBelongingsDays]);

  const previewDocument = useCallback(
    async (doc: MarketingEntryDocument) => {
      if (!contractsEntry) return;
      setPreviewingDocId(doc.id);
      setDocumentsError(null);
      try {
        const url = await apiGetMarketingEntryDocumentUrl(contractsEntry.id, doc.id);
        if (!url) {
          setDocumentsError('Could not load that contract PDF.');
          return;
        }
        const win = window.open(url, '_blank');
        if (win) setTimeout(() => URL.revokeObjectURL(url), 60_000);
        else URL.revokeObjectURL(url);
      } catch (err) {
        setDocumentsError(err instanceof Error ? err.message : 'Failed to open the PDF');
      } finally {
        setPreviewingDocId(null);
      }
    },
    [contractsEntry],
  );

  const revertDocument = useCallback(
    async (doc: MarketingEntryDocument) => {
      if (!contractsEntry) return;
      setRevertingDocId(doc.id);
      setGenerateError(null);
      setGenerateNotice(null);
      try {
        const res = await apiRevertMarketingEntryDocument(contractsEntry.id, doc.id);
        setDocuments(res.items ?? []);
        setGenerateNotice(`Reverted to ${doc.filename}.`);
        onDocumentsChangedRef.current?.(contractsEntry.id);
      } catch (err) {
        setGenerateError(err instanceof Error ? err.message : 'Failed to revert the contract');
      } finally {
        setRevertingDocId(null);
      }
    },
    [contractsEntry],
  );

  const openEnvelopeModal = useCallback(
    (doc: MarketingEntryDocument) => {
      setEnvelopeTarget(doc);
      setEnvelopeError(null);
      setEnvelopeNotice(null);
      // Prefill when the offer's parameter bag already captured the seller.
      const params = (contractsEntry?.params ?? {}) as Record<string, unknown>;
      setEnvelopeSellerName(
        typeof params.seller_name === 'string' ? params.seller_name : '',
      );
      setEnvelopeSellerEmail(
        typeof params.seller_email === 'string' ? params.seller_email : '',
      );
      setEnvelopeRequireAgentSignature(false);
    },
    [contractsEntry],
  );

  const closeEnvelopeModal = useCallback(() => {
    setEnvelopeTarget(null);
    setEnvelopeError(null);
  }, []);

  const sendEnvelope = useCallback(async () => {
    if (!contractsEntry || !envelopeTarget) return;
    const sellerName = envelopeSellerName.trim();
    const sellerEmail = envelopeSellerEmail.trim();
    if (!sellerName) {
      setEnvelopeError('Enter the seller name for the envelope.');
      return;
    }
    if (!sellerEmail) {
      setEnvelopeError('Enter the seller email for the envelope.');
      return;
    }

    setIsSendingEnvelope(true);
    setEnvelopeError(null);
    setEnvelopeNotice(null);
    try {
      const res = await apiSendMarketingContractEnvelope(
        contractsEntry.id,
        envelopeTarget.id,
        {
          seller_name: sellerName,
          seller_email: sellerEmail,
          require_agent_signature: envelopeRequireAgentSignature,
        },
      );
      setEnvelopeNotice(
        res.mock
          ? '⚠️ Mock mode: no real Documenso API key is configured on the server — the envelope was logged but NOT actually sent.'
          : `Official envelope sent via Documenso (Document ID: ${res.document_id})`,
      );
      setEnvelopeTarget(null);
    } catch (err) {
      setEnvelopeError(
        err instanceof Error ? err.message : 'Failed to send the official envelope.',
      );
    } finally {
      setIsSendingEnvelope(false);
    }
  }, [
    contractsEntry,
    envelopeTarget,
    envelopeSellerName,
    envelopeSellerEmail,
    envelopeRequireAgentSignature,
  ]);

  return {
    contractsEntry,
    isContractsOpen,
    openContractsModal,
    closeContractsModal,
    agentListings,
    groups,
    groupSelected,
    removeGroup,
    setGroupPrice,
    selectAllUnassigned,
    isAssigned,
    prices,
    setPrice,
    terms,
    setTerm,
    termFields: termFieldsForOfferType(contractsEntry?.offer_type ?? null),
    includeEmd,
    setIncludeEmd,
    buyerPaysAgentFees,
    setBuyerPaysAgentFees,
    includeIncludedItems,
    setIncludeIncludedItems,
    sellerBelongingsDays,
    setSellerBelongingsDays,
    documents,
    documentsLoading,
    documentsError,
    isGenerating,
    generateError,
    generateNotice,
    generateContracts,
    previewingDocId,
    previewDocument,
    revertingDocId,
    revertDocument,
    envelopeTarget,
    envelopeSellerName,
    envelopeSellerEmail,
    envelopeRequireAgentSignature,
    isSendingEnvelope,
    envelopeError,
    envelopeNotice,
    openEnvelopeModal,
    closeEnvelopeModal,
    setEnvelopeSellerName,
    setEnvelopeSellerEmail,
    setEnvelopeRequireAgentSignature,
    sendEnvelope,
  };
}

/**
 * Normalize the string-keyed form state into the backend request shape.
 * Numeric fields are only included when non-empty; text fields pass through.
 */
function _price(value: string): number | null {
  const token = value.trim();
  if (token === '') return null;
  const num = Number(token);
  return Number.isNaN(num) ? null : num;
}

export interface ContractLanguageToggles {
  includeEmd: boolean;
  buyerPaysAgentFees: boolean;
  includeIncludedItems: boolean;
  sellerBelongingsDays: string;
}

function _days(value: string): number | null {
  const token = value.trim();
  if (token === '') return null;
  const num = Number(token);
  return Number.isInteger(num) && num >= 1 && num <= 365 ? num : null;
}

export function buildGeneratePayload(
  entry: MarketingEntry,
  items: { lead_ids: string[]; purchase_price: number }[],
  terms: Record<string, string>,
  toggles: ContractLanguageToggles = {
    includeEmd: true,
    buyerPaysAgentFees: true,
    includeIncludedItems: true,
    sellerBelongingsDays: '30',
  },
): MarketingContractGeneratePayload {
  const payload: MarketingContractGeneratePayload = {
    items,
    include_emd: toggles.includeEmd,
    buyer_pays_agent_fees: toggles.buyerPaysAgentFees,
    include_included_items: toggles.includeIncludedItems,
    seller_belongings_days: _days(toggles.sellerBelongingsDays),
  };

  if (entry.offer_type === 'Subject-To') {
    payload.subto_deal = true;
    payload.cash_to_seller = _price(terms.cash_to_seller ?? '');
    payload.loan_balance = _price(terms.loan_balance ?? '');
    payload.existing_interest_rate = _price(terms.existing_interest_rate ?? '');
    payload.monthly_payment = _price(terms.monthly_payment ?? '');
    payload.arrears_amount = _price(terms.arrears_amount ?? '');
    payload.loan_servicer = (terms.loan_servicer ?? '').trim() || null;
    payload.loan_number = (terms.loan_number ?? '').trim() || null;
  } else if (entry.offer_type === 'Seller Finance') {
    payload.creative_deal = true;
    payload.down_payment = _price(terms.down_payment ?? '');
    payload.amortization_period = _price(terms.amortization_period ?? '');
    payload.interest_rate = _price(terms.interest_rate ?? '');
    payload.balloon = _price(terms.balloon ?? '');
  }

  return payload;
}
