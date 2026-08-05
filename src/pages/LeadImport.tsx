/**
 * pages/LeadImport.tsx
 *
 * Container component for the Off-Market CSV bulk import page.
 * Handles file parsing, state management, and API calls.
 * Renders via LeadImportPresenter.
 */

import { useState } from 'preact/hooks';
import { getToken } from '../lib/auth';
import { LeadImportPresenter } from '../components/presenters/LeadImportPresenter';

interface CsvColumn {
  name: string;
  sample: string;
}

interface BulkImportResponse {
  list_id: string;
  list_name: string;
  imported_count: number;
  lead_ids: string[];
}

/**
 * Parse a CSV string into header columns and data rows.
 */
function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  // Robust CSV line parser that respects commas inside quotes
  const parseLine = (line: string) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result.map(v => v.replace(/^"|"$/g, '').trim());
  };

  const headers = parseLine(lines[0]);
  const rows: Record<string, string>[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] || '';
    });
    rows.push(row);
  }
  
  return { headers, rows };
}

export function LeadImport() {
  const [listName, setListName] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedColumns, setParsedColumns] = useState<CsvColumn[]>([]);
  const [parsedRowCount, setParsedRowCount] = useState(0);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported_count: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelect = (selectedFile: File) => {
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
  };

  const handleImport = async () => {
    if (!listName || parsedRows.length === 0) return;

    setIsImporting(true);
    setError(null);
    setImportResult(null);

    try {
      const token = getToken();
      const leads = parsedRows.map((row) => ({
        ...row,
        address: row['address'] || '',
        owner_name: row['owner_name'] || null,
        owner_phone: row['owner_phone'] || null,
        source_url: row['source_url'] || null,
        listed_price: row['listed_price'] ? parseFloat(row['listed_price']) : null,
        lead_source: row['lead_source'] || null,
        beds: row['beds'] ? parseInt(row['beds'], 10) : null,
        baths: row['baths'] ? parseFloat(row['baths']) : null,
        sqft: row['sqft'] ? parseInt(row['sqft'], 10) : null,
        year_built: row['year_built'] ? parseInt(row['year_built'], 10) : null,
        dom: row['dom'] ? parseInt(row['dom'], 10) : null,
        raw_description: row['raw_description'] || null,
      }));

      const response = await fetch('/api/leads/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ list_name: listName, leads }),
      });

      if (!response.ok) {
        const errData = await response.json();
        const detail = errData.detail?.detail || errData.detail || 'Import failed';
        throw new Error(typeof detail === 'string' ? detail : 'Import failed');
      }

      const result: BulkImportResponse = await response.json();
      setImportResult({ imported_count: result.imported_count });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <LeadImportPresenter
      listName={listName}
      fileName={fileName}
      parsedColumns={parsedColumns}
      parsedRowCount={parsedRowCount}
      isImporting={isImporting}
      importResult={importResult}
      error={error}
      onListNameChange={setListName}
      onFileSelect={handleFileSelect}
      onImport={handleImport}
    />
  );
}
