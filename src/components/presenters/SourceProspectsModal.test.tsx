/**
 * frontend/src/components/presenters/SourceProspectsModal.test.tsx
 *
 * Pure-presenter contract for the sourcing modal:
 *   - form phase: live source list, Start disabled with no sources, submit;
 *   - running phase: progress, derived counters, per-source statuses;
 *   - completion: candidate preview, destination-aware Commit, Discard;
 *   - committed: success summary with the imported count;
 *   - failed: error + Discard, no Commit.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

import {
  SourceProspectsModal,
  type SourceProspectsModalProps,
} from './SourceProspectsModal';

const ADAPTER = {
  slug: 'nashville_permits',
  tier: 'free',
  includes_phone: true,
  has_zip: true,
};

const BASE: SourceProspectsModalProps = {
  isOpen: true,
  onOpen: vi.fn(),
  onClose: vi.fn(),
  form: {
    marketState: 'TN',
    marketCity: 'Nashville',
    zipCodes: '',
    destination: 'buyer',
    includePaid: false,
    listName: 'Sourced - Nashville, TN',
  },
  onFieldChange: vi.fn(),
  adapters: [ADAPTER],
  adaptersLoading: false,
  adaptersError: null,
  job: null,
  jobError: null,
  candidates: [],
  candidatesTotal: 0,
  candidatesLoading: false,
  candidatesError: null,
  starting: false,
  startError: null,
  committing: false,
  commitError: null,
  discarding: false,
  committed: null,
  onStart: vi.fn(),
  onCommit: vi.fn(),
  onDiscard: vi.fn(),
};

function job(overrides: Partial<NonNullable<SourceProspectsModalProps['job']>> = {}) {
  return {
    id: 'job-1',
    status: 'running' as const,
    market_city: 'Nashville',
    market_state: 'TN',
    zip_codes: [],
    destination: 'buyer' as const,
    include_paid: false,
    max_enrich_limit: null,
    list_name: 'Sourced - Nashville, TN',
    found_count: 0,
    phone_count: 0,
    enriched_count: 0,
    sources: [],
    error: null,
    committed_list_id: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    started_at: '2026-01-01T00:00:00Z',
    completed_at: null,
    ...overrides,
  };
}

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

describe('SourceProspectsModal form phase', () => {
  it('lists the sources that will run and submits the form', () => {
    const onStart = vi.fn();
    render(<SourceProspectsModal {...BASE} onStart={onStart} />);

    expect(screen.getByTestId('source-prospects-modal')).toBeInTheDocument();
    expect(screen.getByText('Nashville Building Permits')).toBeInTheDocument();
    expect(screen.getByTestId('source-start-button')).toBeEnabled();

    fireEvent.submit(document.getElementById('source-prospects-form')!);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('disables Start when no source matches the market', () => {
    render(<SourceProspectsModal {...BASE} adapters={[]} />);

    expect(screen.getByTestId('source-no-adapters')).toBeInTheDocument();
    expect(screen.getByTestId('source-start-button')).toBeDisabled();
  });

  it('surfaces an adapter-preview failure', () => {
    render(<SourceProspectsModal {...BASE} adapters={[]} adaptersError="Preview failed." />);

    expect(screen.getByText('Preview failed.')).toBeInTheDocument();
    expect(screen.getByTestId('source-start-button')).toBeDisabled();
  });

  it('surfaces a start failure', () => {
    render(<SourceProspectsModal {...BASE} startError="No sources available." />);

    expect(screen.getByText('No sources available.')).toBeInTheDocument();
  });
});

describe('SourceProspectsModal progress phase', () => {
  it('renders derived counts and per-source statuses', () => {
    render(
      <SourceProspectsModal
        {...BASE}
        job={job({
          found_count: 3,
          phone_count: 2,
          sources: [
            {
              slug: 'nashville_permits',
              tier: 'free',
              status: 'done',
              found: 3,
              phones: 2,
              error: null,
              note: null,
            },
            {
              slug: 'ga_agr_licenses',
              tier: 'free',
              status: 'skipped',
              found: 0,
              phones: 0,
              error: 'UI-only export; no programmatic endpoint.',
              note: null,
            },
          ],
        })}
      />,
    );

    expect(screen.getByText('Sourcing…')).toBeInTheDocument();
    // done + skipped are both terminal, so both count as complete.
    expect(screen.getByText('2 of 2 sources complete')).toBeInTheDocument();
    expect(screen.getByText('Found')).toBeInTheDocument();
    expect(screen.getByText('With phones')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByText('Skipped')).toBeInTheDocument();
    expect(screen.getByText('UI-only export; no programmatic endpoint.')).toBeInTheDocument();
    expect(screen.queryByTestId('source-commit-button')).not.toBeInTheDocument();
  });
});

describe('SourceProspectsModal completion phase', () => {
  const completedJob = job({
    status: 'completed',
    found_count: 1,
    phone_count: 1,
    completed_at: '2026-01-01T00:05:00Z',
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
  });

  it('previews candidates and commits to the destination group', () => {
    const onCommit = vi.fn();
    render(
      <SourceProspectsModal
        {...BASE}
        job={completedJob}
        candidates={[CANDIDATE]}
        candidatesTotal={1}
        onCommit={onCommit}
      />,
    );

    expect(screen.getByTestId('source-candidate-table')).toHaveTextContent('ACME LLC');
    expect(screen.getByTestId('source-candidate-table')).toHaveTextContent('615-555-0101');
    expect(screen.getByTestId('source-commit-button')).toHaveTextContent(
      'Add 1 contact to Buyers',
    );

    fireEvent.click(screen.getByTestId('source-commit-button'));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('wires Discard in the completion phase', () => {
    const onDiscard = vi.fn();
    render(
      <SourceProspectsModal
        {...BASE}
        job={completedJob}
        candidates={[CANDIDATE]}
        candidatesTotal={1}
        onDiscard={onDiscard}
      />,
    );

    fireEvent.click(screen.getByTestId('source-discard-button'));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('disables Commit when no dialable phones remain', () => {
    render(
      <SourceProspectsModal
        {...BASE}
        job={job({ status: 'completed', found_count: 0, phone_count: 0 })}
      />,
    );

    expect(screen.getByTestId('source-commit-button')).toBeDisabled();
    expect(screen.getByText(/No dialable phone numbers/)).toBeInTheDocument();
  });

  it('uses the destination label for the Commit action', () => {
    render(
      <SourceProspectsModal
        {...BASE}
        job={job({
          status: 'completed',
          destination: 'agent',
          found_count: 2,
          phone_count: 2,
        })}
      />,
    );

    expect(screen.getByTestId('source-commit-button')).toHaveTextContent(
      'Add 2 contacts to Agents',
    );
  });
});

describe('SourceProspectsModal terminal phases', () => {
  it('shows the committed summary with the imported count', () => {
    render(
      <SourceProspectsModal
        {...BASE}
        job={job({ status: 'committed', found_count: 2, phone_count: 2 })}
        committed={{
          list_id: 'list-1',
          list_name: 'Nashville Buyers',
          imported_count: 2,
        }}
      />,
    );

    expect(screen.getByTestId('source-commit-success')).toHaveTextContent(
      'Added 2 contacts to Nashville Buyers',
    );
    expect(screen.queryByTestId('source-commit-button')).not.toBeInTheDocument();
  });

  it('shows a failed job with Discard and no Commit', () => {
    render(
      <SourceProspectsModal
        {...BASE}
        job={job({ status: 'failed', error: 'Sourcing job failed. Please retry.' })}
      />,
    );

    expect(screen.getByText('Sourcing job failed. Please retry.')).toBeInTheDocument();
    expect(screen.getByTestId('source-discard-button')).toBeInTheDocument();
    expect(screen.queryByTestId('source-commit-button')).not.toBeInTheDocument();
  });
});
