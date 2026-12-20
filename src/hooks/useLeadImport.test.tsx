/**
 * frontend/src/hooks/useLeadImport.test.tsx
 *
 * Import-hardening contract for useLeadImport:
 *   1. The POST carries a client request_id idempotency key.
 *   2. A gateway timeout (non-JSON 504 from the proxy) is reconciled through
 *      GET /api/leads/import/status — if the backend committed, the hook shows
 *      the success result instead of a false "Import failed".
 *   3. A definitive RFC 7807 error is shown immediately (no status polling).
 *   4. skipped_count from the import response is surfaced in the result.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { useLeadImport } from './useLeadImport';

let importBodies: any[] = [];
let statusRequests: string[] = [];

const server = setupServer(
  http.post('/api/leads/import', async ({ request }) => {
    importBodies.push(await request.json());
    return HttpResponse.json(
      {
        list_id: 'list-1',
        list_name: 'Propwire Buyers',
        imported_count: 10,
        lead_ids: [],
        skipped_count: 2,
        created_count: 10,
        enriched_count: 0,
        duplicate_count: 1,
        invalid_count: 1,
      },
      { status: 201 },
    );
  }),
  http.get('/api/leads/import/status', ({ request }) => {
    const url = new URL(request.url);
    statusRequests.push(url.searchParams.get('request_id') ?? '');
    return HttpResponse.json({
      status: 'pending',
      request_id: url.searchParams.get('request_id') ?? '',
      list_id: null,
      list_name: null,
      imported_count: 0,
      is_buyer_list: true,
    });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  importBodies = [];
  statusRequests = [];
});

function csvFile(): File {
  return new File(
    ['Buyer First Name,Phone 1,Mailing Address\nACME LLC,3145551234,100 Main St\n'],
    'buyers.csv',
    { type: 'text/csv' },
  );
}

async function parseFile(
  result: { current: ReturnType<typeof useLeadImport> },
): Promise<void> {
  act(() => result.current.onFileSelect(csvFile()));
  await waitFor(() => expect(result.current.parsedRowCount).toBe(1));
  act(() => result.current.onListNameChange('Propwire Buyers'));
}

describe('useLeadImport hardening', () => {
  it('sends request_id and surfaces skipped_count on success', async () => {
    const { result } = renderHook(() => useLeadImport({ buyerMode: true }));
    await parseFile(result);

    await act(async () => {
      await result.current.onImport();
    });

    expect(importBodies).toHaveLength(1);
    expect(typeof importBodies[0].request_id).toBe('string');
    expect(importBodies[0].request_id.length).toBeGreaterThan(8);
    expect(importBodies[0].is_buyer_list).toBe(true);
    expect(result.current.importResult).toEqual({
      list_id: 'list-1',
      list_name: 'Propwire Buyers',
      imported_count: 10,
      skipped_count: 2,
      created_count: 10,
      enriched_count: 0,
      duplicate_count: 1,
      invalid_count: 1,
    });
    expect(result.current.error).toBeNull();
    expect(statusRequests).toEqual([]);
  });

  it('reconciles a gateway timeout to success when the backend committed', async () => {
    server.use(
      http.post('/api/leads/import', async ({ request }) => {
        importBodies.push(await request.json());
        return new HttpResponse('<html>504 Gateway Timeout</html>', {
          status: 504,
          headers: { 'Content-Type': 'text/html' },
        });
      }),
      http.get('/api/leads/import/status', ({ request }) => {
        const url = new URL(request.url);
        const requestId = url.searchParams.get('request_id') ?? '';
        statusRequests.push(requestId);
        return HttpResponse.json({
          status: 'completed',
          request_id: requestId,
          list_id: 'list-reconciled',
          list_name: 'Propwire Buyers',
          imported_count: 362,
          is_buyer_list: true,
        });
      }),
    );

    const { result } = renderHook(() => useLeadImport({ buyerMode: true }));
    await parseFile(result);

    await act(async () => {
      await result.current.onImport();
    });

    expect(importBodies).toHaveLength(1);
    const requestId = importBodies[0].request_id;
    expect(statusRequests).toContain(requestId);
    expect(result.current.importResult).toEqual({
      list_id: 'list-reconciled',
      list_name: 'Propwire Buyers',
      imported_count: 362,
      skipped_count: 0,
      created_count: 362,
      enriched_count: 0,
      duplicate_count: 0,
      invalid_count: 0,
    });
    expect(result.current.error).toBeNull();
    expect(result.current.pendingNotice).toBeNull();
  });

  it('shows a definitive RFC 7807 error without polling status', async () => {
    server.use(
      http.post('/api/leads/import', () =>
        HttpResponse.json(
          {
            type: 'https://dba-system.example.com/errors/internal',
            title: 'Bulk Import Failed',
            status: 500,
            detail: 'Bulk import failed. The transaction was rolled back and no records were created. Please try again.',
          },
          { status: 500 },
        ),
      ),
    );

    const { result } = renderHook(() => useLeadImport({ buyerMode: true }));
    await parseFile(result);

    await act(async () => {
      await result.current.onImport();
    });

    expect(result.current.error).toContain('Bulk import failed');
    expect(result.current.importResult).toBeNull();
    expect(statusRequests).toEqual([]);
  });

  it('sends explicit investment_markets for buyer imports, including whole-state selections', async () => {
    const { result } = renderHook(() => useLeadImport({ buyerMode: true }));
    await parseFile(result);

    act(() => {
      result.current.onAddInvestmentMarket();
      result.current.onUpdateInvestmentMarket(0, { city: 'Nashville', state: 'TN' });
      result.current.onAddInvestmentMarket();
      result.current.onUpdateInvestmentMarket(1, { entireState: true, state: 'AL' });
      result.current.onAddInvestmentMarket();
      // Blank row without a city or whole-state flag is not submitted.
      result.current.onUpdateInvestmentMarket(2, { city: '', state: 'GA' });
    });

    await act(async () => {
      await result.current.onImport();
    });

    expect(importBodies).toHaveLength(1);
    expect(importBodies[0].investment_markets).toEqual([
      { city: 'Nashville', state: 'TN' },
      { city: null, state: 'AL' },
    ]);
  });

  it('omits investment_markets when none were selected so buyers stay unclassified', async () => {
    const { result } = renderHook(() => useLeadImport({ buyerMode: true }));
    await parseFile(result);

    await act(async () => {
      await result.current.onImport();
    });

    expect(importBodies).toHaveLength(1);
    expect(importBodies[0].investment_markets).toBeUndefined();
  });
});
