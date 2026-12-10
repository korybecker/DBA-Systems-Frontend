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
 */

import { useState, useCallback, useMemo } from 'preact/hooks';
import { apiImportLeads } from '../api/client';
import { parseCsv } from '../lib/csv';
import { LEAD_SOURCES } from './useLeads';

export const BUYER_IMPORT_SOURCE = 'Propwire Buyer';

export interface CsvColumn {
  name: string;
  sample: string;
}

export interface UseLeadImportOptions {
  /** Buyer import launched from the Buyers page; locks the buyer-list flag. */
  buyerMode?: boolean;
}

export function useLeadImport(options: UseLeadImportOptions = {}) {
  const buyerMode = options.buyerMode ?? false;
  const [listName, setListName] = useState('');
  const [isBuyerList, setIsBuyerList] = useState(buyerMode);
  // Buyer imports default to the Propwire cash-buyers source so a buyer CSV
  // never lands unattributed (and the backend buyer adapter keeps it).
  const [defaultSource, setDefaultSource] = useState(
    buyerMode ? BUYER_IMPORT_SOURCE : '',
  );
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedColumns, setParsedColumns] = useState<CsvColumn[]>([]);
  const [parsedRowCount, setParsedRowCount] = useState(0);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported_count: number } | null>(null);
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

  const handleFileSelect = useCallback((selectedFile: File) => {
    setFileName(selectedFile.name);
    setImportResult(null);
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
    setImportResult(null);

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

      const result = await apiImportLeads(listName, leads, { isBuyerList });
      setImportResult({ imported_count: result.imported_count });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred');
    } finally {
      setIsImporting(false);
    }
  }, [listName, parsedRows, isBuyerList, defaultSource]);

  return {
    listName,
    isBuyerList,
    isBuyerMode: buyerMode,
    sourceOptions,
    defaultSource,
    fileName,
    parsedColumns,
    parsedRowCount,
    isImporting,
    importResult,
    error,
    backHref: buyerMode ? '/buyers' : '/prospects',
    backLabel: buyerMode ? 'Back to Buyers' : 'Back to Prospects',
    onListNameChange: setListName,
    onBuyerListChange: handleBuyerListChange,
    onDefaultSourceChange: setDefaultSource,
    onFileSelect: handleFileSelect,
    onImport: handleImport,
  };
}
