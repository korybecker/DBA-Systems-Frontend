/**
 * frontend/src/lib/csv.ts
 *
 * Pure CSV parsing utilities for the Off-Market bulk import flow.
 *
 * Parses RFC 4180-style input: quoted commas, escaped quotes (""), embedded
 * newlines, optional UTF-8 BOM, CRLF/LF/CR line endings, and comma/semicolon/
 * tab delimiters (auto-detected from the header row). Propwire exports are
 * UTF-8 BOM + quoted when re-saved through Excel, which the old line-split
 * parser silently corrupted (first header key carried the BOM).
 */

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

const CANDIDATE_DELIMITERS = [',', ';', '\t'];

function detectDelimiter(text: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
        continue;
      }
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') break;
      if (ch in counts) counts[ch]++;
    }
  }
  let best = ',';
  for (const delimiter of CANDIDATE_DELIMITERS) {
    if (counts[delimiter] > counts[best]) best = delimiter;
  }
  return best;
}

function parseRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const commitRecord = () => {
    record.push(field.trim());
    if (record.some((value) => value.length > 0)) {
      records.push(record);
    }
    record = [];
    field = '';
  };

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"' && field.trim().length === 0) {
      // Opening quote (any leading whitespace before it is padding).
      inQuotes = true;
      field = '';
      i++;
      continue;
    }

    if (ch === delimiter) {
      record.push(field.trim());
      field = '';
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      commitRecord();
      i++;
      continue;
    }

    field += ch;
    i++;
  }

  if (field.length > 0 || record.length > 0) {
    commitRecord();
  }
  return records;
}

/**
 * Parse a CSV string into header columns and data rows.
 */
export function parseCsv(text: string): ParsedCsv {
  if (typeof text !== 'string' || text.length === 0) {
    return { headers: [], rows: [] };
  }
  const cleaned = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(cleaned);
  const records = parseRecords(cleaned, delimiter);
  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = records[0].map((header) => header.replace(/^\uFEFF/, '').trim());
  const headers = rawHeaders.filter((header) => header.length > 0);
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < records.length; r++) {
    const values = records[r];
    const row: Record<string, string> = {};
    rawHeaders.forEach((header, idx) => {
      if (!header) return;
      row[header] = values[idx] ?? '';
    });
    rows.push(row);
  }

  return { headers, rows };
}
