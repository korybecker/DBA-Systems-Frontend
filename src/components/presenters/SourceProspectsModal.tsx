/**
 * frontend/src/components/presenters/SourceProspectsModal.tsx
 *
 * Pure UI for the "Source Prospects" flow (S1 Part B).
 *
 * Four phases, driven entirely by props:
 *   1. form       — market/destination/paid toggle/list name + live source list
 *   2. progress   — polling job counts and per-source checklist
 *   3. completion — candidate preview + destination-aware Commit / Discard
 *   4. committed  — success summary for the created campaign list
 *
 * No state, effects, or API calls live here; useSourceProspects owns them.
 */

import type {
  SourcingAdapterInfo,
  SourcingCandidate,
  SourcingCommitResult,
  SourcingDestination,
  SourcingJob,
} from '../../api/client';
import { SOURCING_DESTINATIONS } from '../../api/client';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  FormField,
  Modal,
  SelectInput,
  Spinner,
  StatItem,
  Stats,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
  Toggle,
  type BadgeVariant,
} from '../ui';

export interface SourcingFormState {
  marketState: string;
  marketCity: string;
  zipCodes: string;
  destination: SourcingDestination;
  includePaid: boolean;
  listName: string;
}

export interface SourceProspectsModalProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;

  form: SourcingFormState;
  onFieldChange: (field: keyof SourcingFormState, value: string | boolean) => void;

  adapters: SourcingAdapterInfo[];
  adaptersLoading: boolean;
  adaptersError: string | null;

  job: SourcingJob | null;
  jobError: string | null;

  candidates: SourcingCandidate[];
  candidatesTotal: number;
  candidatesLoading: boolean;
  candidatesError: string | null;

  starting: boolean;
  startError: string | null;
  committing: boolean;
  commitError: string | null;
  discarding: boolean;
  committed: SourcingCommitResult | null;

  onStart: () => void;
  onCommit: () => void;
  onDiscard: () => void;
}

const US_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'AL', name: 'Alabama' },
  { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },
  { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },
  { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' },
  { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },
  { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },
  { code: 'WY', name: 'Wyoming' },
];

const DESTINATION_GROUP: Record<SourcingDestination, string> = {
  prospect: 'Prospects',
  buyer: 'Buyers',
  agent: 'Agents',
};

const SOURCE_LABEL: Record<string, string> = {
  al_genconbd: 'Alabama General Contractors',
  ga_agr_licenses: 'Georgia Agriculture Licenses',
  oh_ocilb_rosters: 'Ohio OCILB Rosters',
  nashville_permits: 'Nashville Building Permits',
};

function sourceLabel(slug: string): string {
  return SOURCE_LABEL[slug] ?? slug.replace(/_/g, ' ');
}

function sourceBadgeVariant(status: string): BadgeVariant {
  if (status === 'done') return 'success';
  if (status === 'failed') return 'error';
  if (status === 'skipped') return 'warning';
  return 'neutral';
}

function sourceStatusLabel(status: string): string {
  if (status === 'done') return 'Done';
  if (status === 'failed') return 'Failed';
  if (status === 'skipped') return 'Skipped';
  return 'Waiting';
}

function jobStatusLabel(job: SourcingJob): string {
  switch (job.status) {
    case 'pending':
      return 'Queued';
    case 'running':
      return 'Sourcing…';
    case 'enriching':
      return 'Enriching…';
    case 'completed':
      return 'Completed';
    case 'committed':
      return 'Committed';
    case 'failed':
      return 'Failed';
    default:
      return job.status;
  }
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

export function SourceProspectsModal({
  isOpen,
  onClose,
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
  onStart,
  onCommit,
  onDiscard,
}: SourceProspectsModalProps) {
  const running =
    !!job && (job.status === 'pending' || job.status === 'running' || job.status === 'enriching');
  const completed = !!job && job.status === 'completed';
  const committedView = !!job && job.status === 'committed';
  const failed = !!job && job.status === 'failed';

  const canStart =
    !starting &&
    adapters.length > 0 &&
    /^[A-Za-z]{2}$/.test(form.marketState.trim()) &&
    form.listName.trim().length > 0 &&
    !adaptersLoading;

  const finishedSources = job ? job.sources.filter((source) => source.status !== 'pending').length : 0;
  const progressMax = job ? Math.max(job.sources.length, 1) : 1;

  const handleFormSubmit = (event: Event) => {
    event.preventDefault();
    if (canStart) onStart();
  };

  const actions = (() => {
    if (committedView) {
      return (
        <Button variant="primary" size="sm" onClick={onClose} disabled={discarding}>
          Close
        </Button>
      );
    }
    if (running) {
      return (
        <Button variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      );
    }
    if (completed || failed) {
      const commitLabel = completed
        ? `Add ${job?.phone_count ?? 0} ${pluralize(job?.phone_count ?? 0, 'contact', 'contacts')} to ${
            DESTINATION_GROUP[job?.destination ?? 'buyer']
          }`
        : null;
      return (
        <>
          <Button
            variant="ghost"
            size="sm"
            onClick={onDiscard}
            loading={discarding}
            disabled={committing}
            testId="source-discard-button"
          >
            Discard
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={committing || discarding}>
            Close
          </Button>
          {completed && (
            <Button
              variant="primary"
              size="sm"
              onClick={onCommit}
              loading={committing}
              disabled={(job?.phone_count ?? 0) === 0 || discarding}
              testId="source-commit-button"
            >
              {commitLabel}
            </Button>
          )}
        </>
      );
    }
    return (
      <>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={starting}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          type="submit"
          form="source-prospects-form"
          loading={starting}
          disabled={!canStart}
          testId="source-start-button"
        >
          Start Sourcing
        </Button>
      </>
    );
  })();

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Source Prospects"
      maxWidth="3xl"
      lockClose={starting || committing || discarding}
      actions={actions}
      testId="source-prospects-modal"
    >
      {/* ── Phase 1: market + destination form ─────────────────────────── */}
      {!job && (
        <form id="source-prospects-form" onSubmit={handleFormSubmit}>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FormField label="Market State *">
              <SelectInput
                value={form.marketState}
                onChange={(e: any) => onFieldChange('marketState', e.currentTarget.value)}
                data-testid="source-market-state"
              >
                {US_STATES.map((state) => (
                  <option key={state.code} value={state.code}>
                    {state.name} ({state.code})
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField label="City (optional)" hint="Leave blank to source the whole state.">
              <TextInput
                type="text"
                placeholder="Nashville"
                value={form.marketCity}
                onInput={(e: any) => onFieldChange('marketCity', e.currentTarget.value)}
                data-testid="source-market-city"
              />
            </FormField>

            <FormField label="ZIP codes (optional)" hint="Comma-separated 5-digit ZIPs.">
              <TextInput
                type="text"
                placeholder="37201, 37203"
                value={form.zipCodes}
                onInput={(e: any) => onFieldChange('zipCodes', e.currentTarget.value)}
                data-testid="source-zip-codes"
              />
            </FormField>

            <FormField label="Destination *">
              <SelectInput
                value={form.destination}
                onChange={(e: any) => onFieldChange('destination', e.currentTarget.value)}
                data-testid="source-destination"
              >
                {SOURCING_DESTINATIONS.map((destination) => (
                  <option key={destination.value} value={destination.value}>
                    {destination.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField label="Campaign list name *" className="md:col-span-2">
              <TextInput
                type="text"
                value={form.listName}
                onInput={(e: any) => onFieldChange('listName', e.currentTarget.value)}
                data-testid="source-list-name"
              />
            </FormField>
          </div>

          <Toggle
            label="Paid enrichment (coming in v1.1)"
            checked={form.includePaid}
            onChange={(checked) => onFieldChange('includePaid', checked)}
            disabled
            size="sm"
            hint="Free, phone-bearing public records only for now."
            className="mt-3"
            testId="source-paid-toggle"
          />

          <div class="mt-4" data-testid="source-adapter-list">
            <div class="text-xs uppercase tracking-wide text-base-content/50 mb-2">
              Sources that will run
            </div>
            {adaptersLoading && <Spinner size="sm" />}
            {!adaptersLoading && adaptersError && (
              <Alert variant="error" className="text-sm">
                {adaptersError}
              </Alert>
            )}
            {!adaptersLoading && !adaptersError && adapters.length === 0 && (
              <Alert variant="warning" className="text-sm" testId="source-no-adapters">
                No sources match this market and destination. Try a city with a free phone
                source (e.g. Nashville, TN) or another destination.
              </Alert>
            )}
            {!adaptersLoading && adapters.length > 0 && (
              <ul class="space-y-1">
                {adapters.map((adapter) => (
                  <li
                    key={adapter.slug}
                    class="flex items-center justify-between rounded-box bg-base-200 px-3 py-2 text-sm"
                  >
                    <span>{sourceLabel(adapter.slug)}</span>
                    <span class="flex items-center gap-2 text-xs">
                      <Badge variant="neutral" size="xs">
                        {adapter.tier}
                      </Badge>
                      <Badge variant={adapter.has_zip ? 'info' : 'warning'} size="xs">
                        {adapter.has_zip ? 'ZIP filter' : 'No ZIP filter'}
                      </Badge>
                      {adapter.includes_phone && (
                        <Badge variant="success" size="xs">
                          Phones
                        </Badge>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {startError && (
            <Alert variant="error" className="mt-4 text-sm">
              {startError}
            </Alert>
          )}
        </form>
      )}

      {/* ── Phase 2: live progress ─────────────────────────────────────── */}
      {job && (running || failed) && (
        <div data-testid="source-job-status">
          <div class="flex items-center justify-between mb-2">
            <span class="font-semibold">{jobStatusLabel(job)}</span>
            <span class="text-sm text-base-content/60">
              {finishedSources} of {job.sources.length} sources complete
            </span>
          </div>
          <progress
            class="progress progress-primary w-full"
            value={running ? finishedSources : progressMax}
            max={progressMax}
            data-testid="source-progress"
          />
          <Stats className="mt-4" responsive="sm">
            <StatItem title="Found" value={job.found_count} compact />
            <StatItem title="With phones" value={job.phone_count} compact variant="success" />
          </Stats>

          {failed && (
            <Alert variant="error" className="mt-4 text-sm">
              {job.error || 'This sourcing job failed. Discard it and try again.'}
            </Alert>
          )}
          {jobError && (
            <Alert variant="warning" className="mt-4 text-sm">
              {jobError}
            </Alert>
          )}

          <ul class="mt-4 space-y-1" data-testid="source-progress-list">
            {job.sources.map((source) => (
              <li
                key={source.slug}
                class="flex items-start justify-between gap-3 rounded-box bg-base-200 px-3 py-2 text-sm"
              >
                <div>
                  <div class="font-medium">{sourceLabel(source.slug)}</div>
                  {source.error && <div class="text-xs text-error">{source.error}</div>}
                  {source.note && <div class="text-xs text-base-content/60">{source.note}</div>}
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-xs text-base-content/60">
                    {source.found} found / {source.phones} phones
                  </span>
                  <Badge variant={sourceBadgeVariant(source.status)} size="xs">
                    {sourceStatusLabel(source.status)}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── Phase 3: completion preview + commit ───────────────────────── */}
      {job && completed && (
        <div data-testid="source-job-status">
          <Stats responsive="sm">
            <StatItem title="Contacts ready" value={job.found_count} compact />
            <StatItem title="With phones" value={job.phone_count} compact variant="success" />
          </Stats>

          {job.sources.some((source) => source.status === 'skipped' || source.status === 'failed') && (
            <Alert variant="warning" className="mt-3 text-sm">
              Some sources could not run. See the per-source notes below; the rest of the
              contacts are ready to commit.
            </Alert>
          )}

          {jobError && (
            <Alert variant="warning" className="mt-3 text-sm">
              {jobError}
            </Alert>
          )}

          <ul class="mt-3 space-y-1">
            {job.sources.map((source) => (
              <li
                key={source.slug}
                class="flex items-start justify-between gap-3 rounded-box bg-base-200 px-3 py-2 text-sm"
              >
                <div>
                  <div class="font-medium">{sourceLabel(source.slug)}</div>
                  {source.error && <div class="text-xs text-error">{source.error}</div>}
                  {source.note && <div class="text-xs text-base-content/60">{source.note}</div>}
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-xs text-base-content/60">
                    {source.found} found / {source.phones} phones
                  </span>
                  <Badge variant={sourceBadgeVariant(source.status)} size="xs">
                    {sourceStatusLabel(source.status)}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>

          <div class="mt-4">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs uppercase tracking-wide text-base-content/50">
                Candidate preview
              </span>
              <span class="text-xs text-base-content/60">
                Showing {candidates.length} of {candidatesTotal}
              </span>
            </div>
            <DataTable
              framed
              testId="source-candidate-table"
              head={
                <>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Address</th>
                  <th>Source</th>
                </>
              }
            >
              {candidatesLoading && <TableLoadingRow colSpan={4} />}
              {!candidatesLoading && candidatesError && (
                <TableEmptyRow colSpan={4} message={candidatesError} />
              )}
              {!candidatesLoading && !candidatesError && candidates.length === 0 && (
                <TableEmptyRow colSpan={4} message="No candidates left after deduplication." />
              )}
              {!candidatesLoading &&
                !candidatesError &&
                candidates.map((candidate) => (
                  <tr key={candidate.id}>
                    <td>{candidate.business_name || candidate.owner_name || 'Unknown'}</td>
                    <td>{candidate.phone || '—'}</td>
                    <td class="text-sm">{candidate.address}</td>
                    <td class="text-xs">{candidate.lead_source}</td>
                  </tr>
                ))}
            </DataTable>
          </div>

          {(job.phone_count ?? 0) === 0 && (
            <Alert variant="warning" className="mt-3 text-sm">
              No dialable phone numbers were found. Discard this job and try another market.
            </Alert>
          )}

          {commitError && (
            <Alert variant="error" className="mt-3 text-sm">
              {commitError}
            </Alert>
          )}
        </div>
      )}

      {/* ── Phase 4: committed summary ─────────────────────────────────── */}
      {job && committedView && (
        <div data-testid="source-job-status">
          <Alert variant="success" className="text-sm" testId="source-commit-success">
            Added {committed?.imported_count ?? job.found_count}{' '}
            {pluralize(committed?.imported_count ?? job.found_count, 'contact', 'contacts')} to{' '}
            <strong>{committed?.list_name || job.list_name}</strong>. The list is in the{' '}
            {DESTINATION_GROUP[job.destination ?? 'buyer']} page sidebar.
          </Alert>
        </div>
      )}
    </Modal>
  );
}
