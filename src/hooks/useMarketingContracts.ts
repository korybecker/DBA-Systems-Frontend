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
 *  - generate a versioned draft contract per selected listing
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
 */

import { useCallback, useRef, useState } from 'preact/hooks';
import {
  apiGenerateMarketingEntryDocuments,
  apiGetMarketingEntryDocumentUrl,
  apiGetMarketingEntryDocuments,
  apiRevertMarketingEntryDocument,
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
  /** Per-listing asking-price inputs, keyed by listing id. */
  prices: Record<string, string>;
  setPrice: (listingId: string, value: string) => void;
  /** Deal-mode term inputs, keyed by field name (strings for the form). */
  terms: Record<string, string>;
  setTerm: (key: string, value: string) => void;
  termFields: ContractTermField[];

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
  const [documents, setDocuments] = useState<MarketingEntryDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateNotice, setGenerateNotice] = useState<string | null>(null);
  const [previewingDocId, setPreviewingDocId] = useState<string | null>(null);
  const [revertingDocId, setRevertingDocId] = useState<string | null>(null);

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
      setGenerateError(null);
      setGenerateNotice(null);
      setDocuments([]);
      void loadDocuments(entry.id);
    },
    [loadDocuments],
  );

  const closeContractsModal = useCallback(() => {
    setIsContractsOpen(false);
    setContractsEntry(null);
    setGenerateError(null);
    setGenerateNotice(null);
    agentListings.clearSelection();
  }, [agentListings]);

  const setPrice = useCallback((listingId: string, value: string) => {
    setPrices((prev) => ({ ...prev, [listingId]: value }));
  }, []);

  const setTerm = useCallback((key: string, value: string) => {
    setTerms((prev) => ({ ...prev, [key]: value }));
  }, []);

  const generateContracts = useCallback(async () => {
    if (!contractsEntry) return;
    const selected = agentListings.selectedIds;
    if (selected.length === 0) {
      setGenerateError('Select at least one listing to generate.');
      return;
    }
    const items = [];
    for (const id of selected) {
      const raw = (prices[id] ?? '').trim();
      const price = Number(raw);
      if (!raw || Number.isNaN(price) || price <= 0) {
        setGenerateError('Enter a valid asking price for every selected listing.');
        return;
      }
      items.push({ lead_id: id, purchase_price: price });
    }
    setGenerateError(null);
    setGenerateNotice(null);
    setIsGenerating(true);
    try {
      const payload = buildGeneratePayload(contractsEntry, items, terms);
      const res = await apiGenerateMarketingEntryDocuments(contractsEntry.id, payload);
      setDocuments(res.items ?? []);
      setGenerateNotice(`Generated ${res.total} contract(s).`);
      onDocumentsChangedRef.current?.(contractsEntry.id);
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Failed to generate contracts');
    } finally {
      setIsGenerating(false);
    }
  }, [contractsEntry, agentListings.selectedIds, prices, terms]);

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

  return {
    contractsEntry,
    isContractsOpen,
    openContractsModal,
    closeContractsModal,
    agentListings,
    prices,
    setPrice,
    terms,
    setTerm,
    termFields: termFieldsForOfferType(contractsEntry?.offer_type ?? null),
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

export function buildGeneratePayload(
  entry: MarketingEntry,
  items: { lead_id: string; purchase_price: number }[],
  terms: Record<string, string>,
): MarketingContractGeneratePayload {
  const payload: MarketingContractGeneratePayload = { items };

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
