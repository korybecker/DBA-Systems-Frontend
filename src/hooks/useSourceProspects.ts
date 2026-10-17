/**
 * frontend/src/hooks/useSourceProspects.ts
 *
 * All state, side effects, and API interaction for the "Source Prospects"
 * modal on the Prospects page (S1 Part B):
 *
 *   - live eligible-adapter preview (debounced city input, 300ms);
 *   - job creation + 1.5s polling while pending/running/enriching;
 *   - window-focus revalidation during a running job;
 *   - candidate preview once the job completes;
 *   - commit (refreshes the campaign-list sidebar) and discard.
 *
 * The hook stays mounted on the Prospects page rather than inside the modal,
 * so closing the modal does not lose an in-flight job — reopening resumes the
 * same progress view.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiCommitSourcingJob,
  apiDiscardSourcingJob,
  apiGetSourcingAdapters,
  apiGetSourcingCandidates,
  apiGetSourcingJob,
  apiStartSourcingJob,
  type SourcingAdapterInfo,
  type SourcingCandidate,
  type SourcingCommitResult,
  type SourcingJob,
} from '../api/client';
import type {
  SourceProspectsModalProps,
  SourcingFormState,
} from '../components/presenters/SourceProspectsModal';
import { useDebounce } from './useDebounce';
import { useWindowFocusSync } from './useWindowFocusSync';

const POLL_INTERVAL_MS = 1500;
const CANDIDATE_PREVIEW_LIMIT = 50;

const DEFAULT_FORM: SourcingFormState = {
  marketState: 'TN',
  marketCity: 'Nashville',
  zipCodes: '',
  destination: 'buyer',
  includePaid: false,
  listName: 'Sourced - Nashville, TN',
};

function defaultListName(state: string, city: string): string {
  const market = city.trim() ? `${city.trim()}, ${state}` : state;
  return `Sourced - ${market}`;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function parseZipCodes(raw: string): string[] | undefined {
  const tokens = raw
    .replace(/,/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  return tokens.length > 0 ? tokens : undefined;
}

function isRunningJob(job: SourcingJob | null): boolean {
  return (
    !!job &&
    (job.status === 'pending' || job.status === 'running' || job.status === 'enriching')
  );
}

export interface UseSourceProspectsOptions {
  /** Refresh the campaign-list sidebar after a successful commit. */
  onCommitted?: () => void | Promise<unknown>;
}

export function useSourceProspects(
  options: UseSourceProspectsOptions = {},
): SourceProspectsModalProps {
  const { onCommitted } = options;

  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<SourcingFormState>({ ...DEFAULT_FORM });
  const listNameTouched = useRef(false);

  const [adapters, setAdapters] = useState<SourcingAdapterInfo[]>([]);
  const [adaptersLoading, setAdaptersLoading] = useState(false);
  const [adaptersError, setAdaptersError] = useState<string | null>(null);

  const [job, setJob] = useState<SourcingJob | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);

  const [candidates, setCandidates] = useState<SourcingCandidate[]>([]);
  const [candidatesTotal, setCandidatesTotal] = useState(0);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [candidatesError, setCandidatesError] = useState<string | null>(null);

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [committed, setCommitted] = useState<SourcingCommitResult | null>(null);

  // ── Form ───────────────────────────────────────────────────────────────
  const onFieldChange = useCallback(
    (field: keyof SourcingFormState, value: string | boolean) => {
      setForm((prev) => {
        const next = { ...prev, [field]: value } as SourcingFormState;
        if (field === 'listName') {
          listNameTouched.current = true;
        }
        if (
          (field === 'marketState' || field === 'marketCity') &&
          !listNameTouched.current
        ) {
          next.listName = defaultListName(next.marketState, next.marketCity);
        }
        return next;
      });
    },
    [],
  );

  // ── Live eligible-adapter preview (debounced city) ─────────────────────
  const debouncedCity = useDebounce(form.marketCity, 300);

  useEffect(() => {
    // The preview belongs to the form phase; a job's source list is immutable.
    if (!isOpen || job) return;

    let cancelled = false;
    setAdaptersLoading(true);

    apiGetSourcingAdapters({
      market_state: form.marketState,
      market_city: debouncedCity.trim() || undefined,
      destination: form.destination,
      include_paid: form.includePaid,
    })
      .then((list) => {
        if (cancelled) return;
        setAdapters(list);
        setAdaptersError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setAdapters([]);
        setAdaptersError(errorMessage(err, 'Failed to load sourcing sources.'));
      })
      .finally(() => {
        if (!cancelled) setAdaptersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, job, form.marketState, debouncedCity, form.destination, form.includePaid]);

  // ── Polling ────────────────────────────────────────────────────────────
  const refreshJob = useCallback(async (jobId: string): Promise<SourcingJob | null> => {
    try {
      const snapshot = await apiGetSourcingJob(jobId);
      setJob(snapshot);
      setJobError(null);
      return snapshot;
    } catch (err) {
      setJobError(errorMessage(err, 'Failed to refresh sourcing progress.'));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isRunningJob(job)) return;
    const jobId = job!.id;
    const timer = window.setInterval(() => {
      void refreshJob(jobId);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, refreshJob]);

  const refreshOnFocus = useCallback(() => {
    if (isRunningJob(job)) {
      void refreshJob(job!.id);
    }
  }, [job, refreshJob]);

  useWindowFocusSync(refreshOnFocus);

  // ── Candidate preview ──────────────────────────────────────────────────
  const loadCandidates = useCallback(async (jobId: string) => {
    setCandidatesLoading(true);
    try {
      const result = await apiGetSourcingCandidates(jobId, {
        per_page: CANDIDATE_PREVIEW_LIMIT,
      });
      setCandidates(result.items ?? []);
      setCandidatesTotal(result.total ?? 0);
      setCandidatesError(null);
    } catch (err) {
      setCandidatesError(errorMessage(err, 'Failed to load the candidate preview.'));
    } finally {
      setCandidatesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!job) return;
    if (job.status === 'completed' || job.status === 'committed') {
      void loadCandidates(job.id);
    }
  }, [job?.id, job?.status, loadCandidates]);

  // ── Actions ────────────────────────────────────────────────────────────
  const start = useCallback(async () => {
    if (starting) return;
    setStarting(true);
    setStartError(null);
    setJobError(null);
    setCandidates([]);
    setCandidatesTotal(0);
    setCommitted(null);

    try {
      const created = await apiStartSourcingJob({
        market_state: form.marketState.trim().toUpperCase(),
        market_city: form.marketCity.trim() || undefined,
        zip_codes: parseZipCodes(form.zipCodes),
        destination: form.destination,
        include_paid: form.includePaid,
        list_name: form.listName.trim(),
      });
      const snapshot = await apiGetSourcingJob(created.job_id);
      setJob(snapshot);
    } catch (err) {
      setStartError(errorMessage(err, 'Failed to start sourcing.'));
    } finally {
      setStarting(false);
    }
  }, [form, starting]);

  const commit = useCallback(async () => {
    if (!job || committing) return;
    setCommitting(true);
    setCommitError(null);

    try {
      const result = await apiCommitSourcingJob(job.id, {
        list_name: form.listName.trim() || undefined,
      });
      setCommitted(result);
      setJob((prev) =>
        prev ? { ...prev, status: 'committed', committed_list_id: result.list_id } : prev,
      );
      // The new list must appear in the sidebar without a page reload.
      await onCommitted?.();
    } catch (err) {
      setCommitError(errorMessage(err, 'Failed to commit sourced contacts.'));
    } finally {
      setCommitting(false);
    }
  }, [job, committing, form.listName, onCommitted]);

  const discard = useCallback(async () => {
    if (!job || discarding) return;
    if (!window.confirm('Discard this sourcing job and delete its candidates?')) return;

    setDiscarding(true);
    setJobError(null);
    try {
      await apiDiscardSourcingJob(job.id);
      setJob(null);
      setCandidates([]);
      setCandidatesTotal(0);
      setCommitted(null);
      setCommitError(null);
      setStartError(null);
      setCandidatesError(null);
    } catch (err) {
      setJobError(errorMessage(err, 'Failed to discard the sourcing job.'));
    } finally {
      setDiscarding(false);
    }
  }, [job, discarding]);

  const open = useCallback(() => setIsOpen(true), []);

  const close = useCallback(() => {
    setIsOpen(false);
    // Completed-but-not-committed jobs stay in state so reopening resumes the
    // commit screen; committed jobs are done and reset to a fresh form.
    if (!job || job.status === 'committed') {
      setJob(null);
      setCandidates([]);
      setCandidatesTotal(0);
      setCommitted(null);
      setJobError(null);
      setStartError(null);
      setCommitError(null);
      setCandidatesError(null);
      setForm({ ...DEFAULT_FORM });
      listNameTouched.current = false;
    }
  }, [job]);

  return {
    isOpen,
    onOpen: open,
    onClose: close,
    form,
    onFieldChange,
    adapters,
    adaptersLoading,
    adaptersError,
    job,
    jobError,
    candidates,
    candidatesTotal,
    candidatesLoading,
    candidatesError,
    starting,
    startError,
    committing,
    commitError,
    discarding,
    committed,
    onStart: start,
    onCommit: commit,
    onDiscard: discard,
  } satisfies SourceProspectsModalProps;
}
