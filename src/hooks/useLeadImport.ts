/**
 * frontend/src/hooks/useLeadImport.ts
 *
 * State and side effects for the CSV bulk import page:
 * file reading/parsing, column preview, and the import POST itself.
 *
 * The same page serves two intake flows:
 * - seller/prospect imports (default `/import`)
 * - buyer imports launched from the Buyers page (`/import?mode=buyers`).
 *   Buyer mode is locked to `is_buyer_list=true` and defaults the source to
 *   Propwire Buyer, which is the cash-buyers export format.
 *
 * Reliability contract (import hardening, migration 075):
 * every import carries a client-generated request_id. If the POST fails with
 * an ambiguous error (network abort or a 408/502/503/504 from the Vercel
 * proxy after its response timeout — while the backend may still commit), the
 * hook polls GET /api/leads/import/status until the list shows up and shows
 * the success state instead of a false "Import failed". The same request_id
 * also makes a manual retry idempotent on the backend.
 */

import { useState, useCallback, useMemo, useEffect } from 'preact/hooks';
import {
  APIError,
  apiGetImportStatus,
  apiImportLeads,
  apiListInventoryCampaigns,
  type BulkImportResponse,
  type InventoryCampaign,
} from '../api/client';
import { usePhase3Config } from './usePhase3Config';
import { parseCsv } from '../lib/csv';
import { LEAD_SOURCES } from './useLeads';

export const BUYER_IMPORT_SOURCE = 'Propwire Buyer';

export interface CsvColumn {
  name: string;
  sample: string;
}

export interface ImportResult {
  list_id?: string;
  list_name?: string;
  imported_count: number;
  created_count?: number;
  enriched_count?: number;
  duplicate_count?: number;
  invalid_count?: number;
  skipped_count?: number;
}

/** Draft investment market row for the buyer CSV import (Task 0.4). */
export interface InvestmentMarketRow {
  city: string;
  state: string;
  entireState: boolean;
}

export interface UseLeadImportOptions {
  /** Buyer import launched from the Buyers page; locks the buyer-list flag. */
  buyerMode?: boolean;
}

// Reconciling a gateway timeout: poll the status endpoint for up to 60s
// (the backend finishes the big transaction well within that window).
const RECONCILE_ATTEMPTS = 30;
const RECONCILE_DELAY_MS = 2000;

function generateImportRequestId(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  return `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isAmbiguousImportFailure(err: unknown): boolean {
  // fetch() network failures reject with TypeError, not APIError.
  if (!(err instanceof APIError)) return true;
  return [408, 502, 503, 504].includes(err.status);
}

async function reconcileImport(requestId: string): Promise<BulkImportResponse | null> {
  for (let attempt = 0; attempt < RECONCILE_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, RECONCILE_DELAY_MS));
    }
    try {
      const status = await apiGetImportStatus(requestId);
      if (status.status === 'completed') {
        return {
          list_id: status.list_id ?? '',
          list_name: status.list_name ?? '',
          imported_count: status.imported_count ?? 0,
          lead_ids: [],
          request_id: requestId,
          skipped_count: 0,
          created_count: status.imported_count ?? 0,
          enriched_count: 0,
          duplicate_count: 0,
          invalid_count: 0,
        };
      }
    } catch (err) {
      // 401 already redirected; 403 means this user cannot see the import.
      if (err instanceof APIError && (err.status === 401 || err.status === 403)) {
        return null;
      }
      // Transient poll failure: keep trying until the attempt budget runs out.
    }
  }
  return null;
}

function toImportResult(result: BulkImportResponse): ImportResult {
  return {
    list_id: result.list_id,
    list_name: result.list_name,
    imported_count: result.imported_count,
    created_count: result.created_count ?? result.imported_count,
    enriched_count: result.enriched_count ?? 0,
    duplicate_count: result.duplicate_count ?? 0,
    invalid_count: result.invalid_count ?? 0,
    skipped_count: result.skipped_count ?? 0,
  };
}

export function useLeadImport(options: UseLeadImportOptions = {}) {
  const buyerMode = options.buyerMode ?? false;
  const { allocationEnabled } = usePhase3Config();
  const [listName, setListName] = useState('');
  const [isBuyerList, setIsBuyerList] = useState(buyerMode);
  const [targetCampaignId, setTargetCampaignId] = useState('');
  const [campaignOptions, setCampaignOptions] = useState<InventoryCampaign[]>([]);

  useEffect(() => {
    if (!allocationEnabled) {
      setCampaignOptions([]);
      return;
    }
    let cancelled = false;
    const domain = buyerMode ? 'buyer' : 'lead';
    void apiListInventoryCampaigns(domain, false)
      .then((res) => {
        if (!cancelled) setCampaignOptions(Array.isArray(res?.items) ? res.items : []);
      })
      .catch(() => {
        if (!cancelled) setCampaignOptions([]);
      });
    return () => { cancelled = true; };
  }, [allocationEnabled, buyerMode]);
  // Buyer imports default to the Propwire cash-buyers source so a buyer CSV
  // never lands unattributed (and the backend buyer adapter keeps it).
  const [defaultSource, setDefaultSource] = useState(
    buyerMode ? BUYER_IMPORT_SOURCE : '',
  );
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedColumns, setParsedColumns] = useState<CsvColumn[]>([]);
  const [parsedRowCount, setParsedRowCount] = useState(0);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [investmentMarkets, setInvestmentMarkets] = useState<InvestmentMarketRow[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Seller sources stay canonical; the buyer export value is only offered when
  // the buyer flag is on, because it is not a generic seller source.
  const sourceOptions = useMemo<readonly string[]>(
    () =>
      isBuyerList && !(LEAD_SOURCES as readonly string[]).includes(BUYER_IMPORT_SOURCE)
        ? [...LEAD_SOURCES, BUYER_IMPORT_SOURCE]
        : LEAD_SOURCES,
    [isBuyerList],
  );

  const handleBuyerListChange = useCallback((value: boolean) => {
    setIsBuyerList(value);
    // Switching into buyer mode should not leave the required source blank;
    // switching out must not keep a buyer-only option selected.
    setDefaultSource((current) => {
      if (value) return current || BUYER_IMPORT_SOURCE;
      return current === BUYER_IMPORT_SOURCE ? '' : current;
    });
  }, []);

  const addInvestmentMarket = useCallback(() => {
    setInvestmentMarkets((prev) => [
      ...prev,
      { city: '', state: 'TN', entireState: false },
    ]);
  }, []);

  const updateInvestmentMarket = useCallback(
    (index: number, patch: Partial<InvestmentMarketRow>) => {
      setInvestmentMarkets((prev) =>
        prev.map((row, i) => (i === index ? { ...row, ...patch } : row)),
      );
    },
    [],
  );

  const removeInvestmentMarket = useCallback((index: number) => {
    setInvestmentMarkets((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleFileSelect = useCallback((selectedFile: File) => {
    setFileName(selectedFile.name);
    setImportResult(null);
    setPendingNotice(null);
    setError(null);

    const reader = new FileReader();
    reader.onload = (e: ProgressEvent<FileReader>) => {
      const text = e.target?.result as string;
      const { headers, rows } = parseCsv(text);
      const columns: CsvColumn[] = headers.map((header) => ({
        name: header,
        sample: rows.length > 0 ? rows[0][header] || '' : '',
      }));
      setParsedColumns(columns);
      setParsedRows(rows);
      setParsedRowCount(rows.length);
    };
    reader.readAsText(selectedFile);
  }, []);

  const handleImport = useCallback(async () => {
    if (!listName || !defaultSource || parsedRows.length === 0) return;

    setIsImporting(true);
    setError(null);
    setPendingNotice(null);
    setImportResult(null);
    const requestId = generateImportRequestId();

    try {
      const leads = parsedRows.map((row) => ({
        ...row,
        address: row['address'] || '',
        owner_name: row['owner_name'] || null,
        owner_phone: row['owner_phone'] || null,
        source_url: row['source_url'] || null,
        listed_price: row['listed_price'] ? parseFloat(row['listed_price']) : null,
        lead_source: row['lead_source'] || defaultSource,
        beds: row['beds'] ? parseInt(row['beds'], 10) : null,
        baths: row['baths'] ? parseFloat(row['baths']) : null,
        sqft: row['sqft'] ? parseInt(row['sqft'], 10) : null,
        year_built: row['year_built'] ? parseInt(row['year_built'], 10) : null,
        dom: row['dom'] ? parseInt(row['dom'], 10) : null,
        raw_description: row['raw_description'] || null,
      }));

      const investmentMarketPayload = isBuyerList
        ? investmentMarkets
            .filter((m) => m.state.trim() && (m.entireState || m.city.trim()))
            .map((m) => ({
              city: m.entireState ? null : m.city.trim() || null,
              state: m.state.trim().toUpperCase(),
            }))
        : [];

      const result = await apiImportLeads(listName, leads, {
        isBuyerList,
        requestId,
        investmentMarkets: investmentMarketPayload,
        campaignListId: targetCampaignId || undefined,
      });
      setImportResult(toImportResult(result));
    } catch (err) {
      if (isAmbiguousImportFailure(err)) {
        // The proxy may have timed out while the backend committed — verify
        // against the server before reporting failure.
        const reconciled = await reconcileImport(requestId);
        if (reconciled) {
          setImportResult(toImportResult(reconciled));
        } else {
          setPendingNotice(
            'The import is still processing on the server. Check Campaign Lists in a moment before retrying.',
          );
        }
      } else {
        setError(err instanceof Error ? err.message : 'An unexpected error occurred');
      }
    } finally {
      setIsImporting(false);
    }
  }, [listName, parsedRows, isBuyerList, defaultSource, investmentMarkets, targetCampaignId]);

  return {
    listName,
    isBuyerList,
    isBuyerMode: buyerMode,
    targetCampaignId,
    campaignOptions,
    onTargetCampaignChange: setTargetCampaignId,
    sourceOptions,
    defaultSource,
    fileName,
    parsedColumns,
    parsedRowCount,
    investmentMarkets,
    isImporting,
    importResult,
    pendingNotice,
    error,
    backHref: buyerMode ? '/buyers' : '/prospects',
    backLabel: buyerMode ? 'Back to Buyers' : 'Back to Prospects',
    onListNameChange: setListName,
    onBuyerListChange: handleBuyerListChange,
    onDefaultSourceChange: setDefaultSource,
    onAddInvestmentMarket: addInvestmentMarket,
    onUpdateInvestmentMarket: updateInvestmentMarket,
    onRemoveInvestmentMarket: removeInvestmentMarket,
    onFileSelect: handleFileSelect,
    onImport: handleImport,
  };
}
