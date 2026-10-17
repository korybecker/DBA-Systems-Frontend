/**
 * frontend/src/hooks/useSourceProspects.test.tsx
 *
 * Integration contract for the sourcing flow (msw, no real network):
 *   1. opening the modal loads the eligible-adapter preview for the form;
 *   2. the city input is debounced (300ms) and refetches the preview;
 *   3. start POSTs the normalized payload, then polls the job and loads the
 *      candidate preview once it completes;
 *   4. commit POSTs the list name, exposes the created list, and refreshes the
 *      campaign-list sidebar via onCommitted;
 *   5. discard DELETEs the job (confirm-gated);
 *   6. a 422 no-eligible-adapters problem is surfaced verbatim in startError.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import {
  useSourceProspects,
  type UseSourceProspectsOptions,
} from './useSourceProspects';
import type { SourceProspectsModalProps } from '../components/presenters/SourceProspectsModal';

const ADAPTER = {
  slug: 'nashville_permits',
  tier: 'free',
  includes_phone: true,
  has_zip: true,
};

const CANDIDATE = {
  id: 'cand-1',
  business_name: 'ACME LLC',
  owner_name: null,
  phone: '615-555-0101',
  email: null,
  address: '1 Main St, Nashville, TN 37201',
  city: 'Nashville',
  state: 'TN',
  zip_code: '37201',
  source_slug: 'nashville_permits',
  source_url: null,
  lead_source: 'Permit',
  kind: 'business',
  has_phone: true,
  created_at: '2026-01-01T00:00:00Z',
};

const COMPLETED_JOB = {
  id: 'job-1',
  status: 'completed',
  market_city: 'Nashville',
  market_state: 'TN',
  zip_codes: [],
  destination: 'buyer',
  include_paid: false,
  max_enrich_limit: null,
  list_name: 'Sourced - Nashville, TN',
  found_count: 1,
  phone_count: 1,
  enriched_count: 0,
  sources: [
    {
      slug: 'nashville_permits',
      tier: 'free',
      status: 'done',
      found: 1,
      phones: 1,
      error: null,
      note: null,
    },
  ],
  error: null,
  committed_list_id: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  started_at: '2026-01-01T00:00:00Z',
  completed_at: '2026-01-01T00:05:00Z',
};

let adapterRequests: string[] = [];
let startBody: any = null;
let commitBody: any = null;
let discardedJobId: string | null = null;

const server = setupServer(
  http.get('/api/sourcing/adapters', ({ request }) => {
    adapterRequests.push(request.url);
    return HttpResponse.json([ADAPTER]);
  }),
  http.post('/api/sourcing/jobs', async ({ request }) => {
    startBody = await request.json();
    return HttpResponse.json({ job_id: 'job-1' }, { status: 202 });
  }),
  http.get('/api/sourcing/jobs/job-1', () => HttpResponse.json(COMPLETED_JOB)),
  http.get('/api/sourcing/jobs/job-1/candidates', () =>
    HttpResponse.json({
      items: [CANDIDATE],
      total: 1,
      page: 1,
      per_page: 50,
      pages: 1,
    }),
  ),
  http.post('/api/sourcing/jobs/job-1/commit', async ({ request }) => {
    commitBody = await request.json();
    return HttpResponse.json({
      list_id: 'list-1',
      list_name: 'Sourced - Nashville, TN',
      imported_count: 1,
    });
  }),
  http.delete('/api/sourcing/jobs/job-1', ({ request }) => {
    discardedJobId = request.url;
    return HttpResponse.json({ status: 'discarded' });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  adapterRequests = [];
  startBody = null;
  commitBody = null;
  discardedJobId = null;
  vi.restoreAllMocks();
});

function renderSourceHook(options?: UseSourceProspectsOptions) {
  const ref: { current: SourceProspectsModalProps | null } = { current: null };
  function Harness() {
    ref.current = useSourceProspects(options);
    return null;
  }
  render(<Harness />);
  return ref;
}

async function openWithAdapters() {
  const hook = renderSourceHook();
  act(() => hook.current!.onOpen());
  await waitFor(() => expect(hook.current!.adapters).toHaveLength(1));
  return hook;
}

describe('useSourceProspects', () => {
  it('loads the eligible-adapter preview when opened', async () => {
    const hook = await openWithAdapters();

    expect(hook.current!.isOpen).toBe(true);
    expect(adapterRequests).toHaveLength(1);
    expect(adapterRequests[0]).toContain('market_state=TN');
    expect(adapterRequests[0]).toContain('market_city=Nashville');
    expect(adapterRequests[0]).toContain('destination=buyer');
  });

  it('debounces the city input before refetching the preview', async () => {
    const hook = await openWithAdapters();
    const before = adapterRequests.length;

    act(() => hook.current!.onFieldChange('marketCity', 'Memphis'));

    await waitFor(
      () => {
        expect(
          adapterRequests.slice(before).some((url) => url.includes('market_city=Memphis')),
        ).toBe(true);
      },
      { timeout: 2000 },
    );
    expect(hook.current!.form.listName).toBe('Sourced - Memphis, TN');
  });

  it('does not overwrite a list name the user edited', async () => {
    const hook = await openWithAdapters();

    act(() => hook.current!.onFieldChange('listName', 'My Custom List'));
    act(() => hook.current!.onFieldChange('marketCity', 'Knoxville'));

    expect(hook.current!.form.listName).toBe('My Custom List');
  });

  it('starts a job, polls to completion, and loads the candidate preview', async () => {
    const hook = await openWithAdapters();
    act(() => hook.current!.onFieldChange('zipCodes', '37201, 37203'));

    await act(async () => {
      hook.current!.onStart();
    });

    await waitFor(() => expect(hook.current!.job?.status).toBe('completed'));
    await waitFor(() => expect(hook.current!.candidates).toHaveLength(1));

    expect(startBody).toMatchObject({
      market_state: 'TN',
      market_city: 'Nashville',
      zip_codes: ['37201', '37203'],
      destination: 'buyer',
      include_paid: false,
      list_name: 'Sourced - Nashville, TN',
    });
    expect(hook.current!.candidates[0].business_name).toBe('ACME LLC');
    expect(hook.current!.candidatesTotal).toBe(1);
  });

  it('commits to the created list and refreshes the sidebar', async () => {
    const onCommitted = vi.fn();
    const hook = renderSourceHook({ onCommitted });
    act(() => hook.current!.onOpen());
    await waitFor(() => expect(hook.current!.adapters).toHaveLength(1));
    await act(async () => {
      hook.current!.onStart();
    });
    await waitFor(() => expect(hook.current!.job?.status).toBe('completed'));

    await act(async () => {
      hook.current!.onCommit();
    });

    await waitFor(() => expect(hook.current!.job?.status).toBe('committed'));
    expect(commitBody).toEqual({ list_name: 'Sourced - Nashville, TN' });
    expect(hook.current!.committed).toEqual({
      list_id: 'list-1',
      list_name: 'Sourced - Nashville, TN',
      imported_count: 1,
    });
    expect(onCommitted).toHaveBeenCalledTimes(1);
  });

  it('discards a job after confirmation', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const hook = await openWithAdapters();
    await act(async () => {
      hook.current!.onStart();
    });
    await waitFor(() => expect(hook.current!.job?.status).toBe('completed'));

    await act(async () => {
      hook.current!.onDiscard();
    });

    await waitFor(() => expect(hook.current!.job).toBeNull());
    expect(confirmSpy).toHaveBeenCalled();
    expect(discardedJobId).toContain('/api/sourcing/jobs/job-1');
  });

  it('surfaces the backend problem detail when no sources are eligible', async () => {
    server.use(
      http.post('/api/sourcing/jobs', () =>
        HttpResponse.json(
          {
            type: 'https://dba-system.example.com/errors/no-eligible-adapters',
            title: 'No Sources Available',
            status: 422,
            detail:
              'No sourcing source matches this market, destination, and spend mode.',
            instance: '/api/sourcing/jobs',
          },
          { status: 422 },
        ),
      ),
    );
    const hook = await openWithAdapters();

    await act(async () => {
      hook.current!.onStart();
    });

    await waitFor(() =>
      expect(hook.current!.startError).toContain('No sourcing source matches'),
    );
    expect(hook.current!.job).toBeNull();
  });
});
