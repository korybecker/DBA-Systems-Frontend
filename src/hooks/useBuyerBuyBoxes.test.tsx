/**
 * frontend/src/hooks/useBuyerBuyBoxes.test.tsx
 *
 * Task 1.2 buy box hook contract (msw, no real network):
 * staged fetch order boxes -> history -> attribution with include_archived,
 * mutations hit the right endpoints and refetch related data, problem-detail
 * errors surface in buyBoxActionError, and a null buyer id makes no requests.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { useBuyerBuyBoxes } from './useBuyerBuyBoxes';

function makeBox(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bb-a',
    organization_id: 'org-1',
    buyer_id: 'b-1',
    name: 'Nashville Fix & Flip',
    is_active: true,
    is_archived: false,
    archived_at: null,
    investment_strategy: 'fix_and_flip',
    coverage_scope: 'local',
    preferred_markets: [{ id: 'm-a', city: 'Nashville', state: 'TN' }],
    preferred_zip_codes: [],
    excluded_zip_codes: [],
    counties: [],
    min_acquisition_price: 150000,
    max_acquisition_price: 300000,
    min_arv: null,
    max_arv: null,
    max_renovation_budget: null,
    max_percent_of_arv: null,
    min_projected_profit: null,
    min_bedrooms: null,
    max_bedrooms: null,
    min_bathrooms: null,
    max_bathrooms: null,
    min_square_feet: null,
    max_square_feet: null,
    min_year_built: null,
    max_year_built: null,
    min_lot_size_sqft: null,
    max_lot_size_sqft: null,
    property_types: ['single_family'],
    renovation_severities: ['moderate', 'heavy'],
    occupancy_preferences: [],
    funding_preferences: [],
    additional_notes: null,
    last_confirmed_date: null,
    hard_requirements: ['geography', 'investment_strategy', 'acquisition_price', 'property_types'],
    preference_criteria: ['renovation_severity'],
    specified_criteria: [],
    created_at: '2026-12-20T12:00:00+00:00',
    updated_at: '2026-12-20T12:00:00+00:00',
    created_by_operator_id: 'op-1',
    created_by_username: 'rep@example.com',
    updated_by_operator_id: 'op-1',
    updated_by_username: 'rep@example.com',
    ...overrides,
  };
}

let requests: string[] = [];
let createBody: unknown = null;
let updateBody: unknown = null;
let duplicateBody: unknown = null;
let failNextCreate = false;

const server = setupServer(
  http.get('/api/buyers/b-1/buy-boxes', ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    return HttpResponse.json({
      items: [
        makeBox(),
        makeBox({ id: 'bb-arch', name: 'Archived', is_archived: true, is_active: false }),
      ],
      total: 2,
    });
  }),
  http.get('/api/buyers/b-1/buy-boxes/history', ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    return HttpResponse.json([
      {
        id: 'h-1', buyer_id: 'b-1', buy_box_id: 'bb-a', action: 'updated',
        changes: {}, summary: 'Updated', created_at: '2026-12-20T14:00:00+00:00',
      },
    ]);
  }),
  http.get('/api/buyers/b-1/market-attribution', ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    return HttpResponse.json({
      buyer_id: 'b-1',
      source: 'manual_buy_box',
      nationwide: false,
      markets: [],
      preferred_zip_codes: [],
      excluded_zip_codes: [],
      counties: [],
      existing_markets: [],
      shadowed_inferred_markets: [],
    });
  }),
  http.post('/api/buyers/b-1/buy-boxes', async ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    createBody = await request.json();
    if (failNextCreate) {
      failNextCreate = false;
      return HttpResponse.json(
        {
          type: 'https://dba-system.example.com/errors/validation',
          title: 'Input Validation Failed',
          status: 422,
          detail: 'Minimum acquisition price cannot exceed maximum acquisition price',
        },
        { status: 422 },
      );
    }
    return HttpResponse.json(makeBox({ id: 'bb-new', name: 'New Box' }), { status: 201 });
  }),
  http.patch('/api/buyers/b-1/buy-boxes/bb-a', async ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    updateBody = await request.json();
    return HttpResponse.json(makeBox({ max_acquisition_price: 325000 }));
  }),
  http.post('/api/buyers/b-1/buy-boxes/bb-a/duplicate', async ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    duplicateBody = await request.json();
    return HttpResponse.json(makeBox({ id: 'bb-copy', name: 'Copy', is_active: false }), { status: 201 });
  }),
  http.post('/api/buyers/b-1/buy-boxes/bb-a/deactivate', ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    return HttpResponse.json(makeBox({ is_active: false }));
  }),
  http.post('/api/buyers/b-1/buy-boxes/bb-a/reactivate', ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    return HttpResponse.json(makeBox({ is_active: true }));
  }),
  http.post('/api/buyers/b-1/buy-boxes/bb-a/archive', ({ request }) => {
    requests.push(`${request.method} ${request.url}`);
    return HttpResponse.json(makeBox({ is_archived: true, is_active: false }));
  }),
);

function Harness({ buyerId }: { buyerId: string | null }) {
  const state = useBuyerBuyBoxes(buyerId);
  return (
    <div>
      <span data-testid="count">{state.buyBoxes.length}</span>
      <span data-testid="loading">{String(state.buyBoxesLoading)}</span>
      <span data-testid="error">{state.buyBoxesError ?? ''}</span>
      <span data-testid="action-error">{state.buyBoxActionError ?? ''}</span>
      <span data-testid="history">{state.buyBoxHistory.length}</span>
      <span data-testid="source">{state.marketAttribution?.source ?? 'none'}</span>
      <span data-testid="saving">{String(state.isSavingBuyBox)}</span>
      <button
        data-testid="create"
        onClick={() => void state.createBuyBox({ name: 'New Box' }).catch(() => {})}
      >
        create
      </button>
      <button
        data-testid="update"
        onClick={() =>
          void state.updateBuyBox('bb-a', { max_acquisition_price: 325000 }).catch(() => {})
        }
      >
        update
      </button>
      <button
        data-testid="duplicate"
        onClick={() => void state.duplicateBuyBox('bb-a', 'Copy').catch(() => {})}
      >
        duplicate
      </button>
      <button
        data-testid="deactivate"
        onClick={() => void state.deactivateBuyBox('bb-a').catch(() => {})}
      >
        deactivate
      </button>
      <button
        data-testid="reactivate"
        onClick={() => void state.reactivateBuyBox('bb-a').catch(() => {})}
      >
        reactivate
      </button>
      <button
        data-testid="archive"
        onClick={() => void state.archiveBuyBox('bb-a').catch(() => {})}
      >
        archive
      </button>
      <button data-testid="clear" onClick={() => state.clearBuyBoxActionError()}>
        clear
      </button>
    </div>
  );
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  requests = [];
  createBody = null;
  updateBody = null;
  duplicateBody = null;
  failNextCreate = false;
  vi.restoreAllMocks();
});
afterAll(() => server.close());

describe('useBuyerBuyBoxes', () => {
  it('loads boxes (include_archived), history and attribution in staged order', async () => {
    render(<Harness buyerId="b-1" />);
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
    await waitFor(() => expect(screen.getByTestId('history')).toHaveTextContent('1'));
    await waitFor(() => expect(screen.getByTestId('source')).toHaveTextContent('manual_buy_box'));

    const gets = requests.filter((r) => r.startsWith('GET '));
    expect(gets[0]).toContain('GET http://localhost:3000/api/buyers/b-1/buy-boxes?include_archived=true');
    expect(gets[1]).toContain('GET http://localhost:3000/api/buyers/b-1/buy-boxes/history');
    expect(gets[2]).toContain('GET http://localhost:3000/api/buyers/b-1/market-attribution');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('runs create/update/duplicate/deactivate/reactivate/archive and refetches', async () => {
    render(<Harness buyerId="b-1" />);
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
    requests = [];

    fireEvent.click(screen.getByTestId('create'));
    await waitFor(() => expect(createBody).toEqual({ name: 'New Box' }));
    await waitFor(() =>
      expect(requests.filter((r) => r.startsWith('GET ')).length).toBeGreaterThanOrEqual(3),
    );

    requests = [];
    fireEvent.click(screen.getByTestId('update'));
    await waitFor(() => expect(updateBody).toEqual({ max_acquisition_price: 325000 }));
    expect(requests.some((r) => r.startsWith('PATCH '))).toBe(true);

    requests = [];
    fireEvent.click(screen.getByTestId('duplicate'));
    await waitFor(() => expect(duplicateBody).toEqual({ name: 'Copy' }));

    for (const action of ['deactivate', 'reactivate', 'archive']) {
      requests = [];
      fireEvent.click(screen.getByTestId(action));
      await waitFor(() =>
        expect(requests.some((r) => r.startsWith(`POST `) && r.includes(`/${action}`))).toBe(true),
      );
    }
  });

  it('surfaces problem-detail errors in buyBoxActionError and clears them', async () => {
    failNextCreate = true;
    render(<Harness buyerId="b-1" />);
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
    fireEvent.click(screen.getByTestId('create'));
    await waitFor(() =>
      expect(screen.getByTestId('action-error')).toHaveTextContent(
        'Minimum acquisition price cannot exceed maximum acquisition price',
      ),
    );
    expect(screen.getByTestId('saving')).toHaveTextContent('false');
    fireEvent.click(screen.getByTestId('clear'));
    expect(screen.getByTestId('action-error')).toHaveTextContent('');
  });

  it('makes no requests when no buyer is selected', async () => {
    render(<Harness buyerId={null} />);
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('count')).toHaveTextContent('0');
    expect(screen.getByTestId('source')).toHaveTextContent('none');
    expect(requests).toEqual([]);
  });
});
