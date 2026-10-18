/**
 * frontend/src/hooks/useLeadImport.ts
 *
 * State and side effects for the Off-Market CSV bulk import page:
 * file reading/parsing, column preview, and the import POST itself.
 */

import { useState, useCallback } from 'preact/hooks';
import { apiImportLeads } from '../api/client';
import { parseCsv } from '../lib/csv';

export interface CsvColumn {
  name: string;
  sample: string;
}

export function useLeadImport() {
  const [listName, setListName] = useState('');
  const [isBuyerList, setIsBuyerList] = useState(false);
  // Required default source: a CSV without a `lead_source` column used to
  // import NULL rows that later surfaced as "Unknown" in Source ROI. The
  // operator now attributes the list once and every unattributed row inherits
  // it.
  const [defaultSource, setDefaultSource] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedColumns, setParsedColumns] = useState<CsvColumn[]>([]);
  const [parsedRowCount, setParsedRowCount] = useState(0);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported_count: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    defaultSource,
    fileName,
    parsedColumns,
    parsedRowCount,
    isImporting,
    importResult,
    error,
    onListNameChange: setListName,
    onBuyerListChange: setIsBuyerList,
    onDefaultSourceChange: setDefaultSource,
    onFileSelect: handleFileSelect,
    onImport: handleImport,
  };
}
