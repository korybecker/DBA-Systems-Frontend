/**
 * frontend/src/lib/csv.test.ts
 *
 * Unit tests for the RFC 4180 CSV parser used by the bulk import page.
 */

import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';

describe('parseCsv', () => {
  it('parses quoted commas, escaped quotes and embedded newlines', () => {
    const csv = [
      'Name,Address,Notes',
      '"Hanley, Lee","123 Main St, Apt 4","He said ""call me"""',
      'Jane,"Line one\nLine two",',
    ].join('\r\n');

    const { headers, rows } = parseCsv(csv);

    expect(headers).toEqual(['Name', 'Address', 'Notes']);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      Name: 'Hanley, Lee',
      Address: '123 Main St, Apt 4',
      Notes: 'He said "call me"',
    });
    expect(rows[1].Address).toBe('Line one\nLine two');
  });

  it('strips a UTF-8 BOM from the first header', () => {
    const csv = '\uFEFFBuyer First Name,Phone 1\r\nOPENDOOR LLC,3145551234\r\n';

    const { headers, rows } = parseCsv(csv);

    expect(headers[0]).toBe('Buyer First Name');
    expect(rows[0]['Buyer First Name']).toBe('OPENDOOR LLC');
  });

  it('ignores blank lines and handles LF-only input', () => {
    const csv = 'A,B\n\n1,2\n   \n3,4\n';

    const { rows } = parseCsv(csv);

    expect(rows).toEqual([
      { A: '1', B: '2' },
      { A: '3', B: '4' },
    ]);
  });

  it('auto-detects semicolon and tab delimiters', () => {
    const semicolon = parseCsv('Name;City\nJane;Nashville\n');
    expect(semicolon.rows[0]).toEqual({ Name: 'Jane', City: 'Nashville' });

    const tabbed = parseCsv('Name\tCity\nJane\tNashville\n');
    expect(tabbed.rows[0]).toEqual({ Name: 'Jane', City: 'Nashville' });
  });

  it('ignores empty headers and fills missing trailing cells with empty string', () => {
    const { headers, rows } = parseCsv('Name,City,\nJane,Nashville\n');

    expect(headers).toEqual(['Name', 'City']);
    expect(rows[0]).toEqual({ Name: 'Jane', City: 'Nashville' });
  });

  it('returns empty result for empty input', () => {
    expect(parseCsv('')).toEqual({ headers: [], rows: [] });
    expect(parseCsv('\n\n')).toEqual({ headers: [], rows: [] });
  });
});
