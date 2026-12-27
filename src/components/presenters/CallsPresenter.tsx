/**
 * frontend/src/components/presenters/CallsPresenter.tsx
 *
 * Phase 2B centralized Calls workspace UI. Renders the primary view tabs,
 * responsibility/search/date controls, secondary filters, historical call
 * rows, grouped outstanding callback rows, pagination, and the contextual
 * details panel. All state/effects live in useCalls.
 */

import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { authState } from '../../lib/auth';
import type {
  CallItem,
  CallResponsibility,
  CallViewTab,
  NeedsCallbackItem,
} from '../../lib/calls';
import {
  PRIMARY_VIEW_OPTIONS,
  RESPONSIBILITY_LABELS,
  callStateLabel,
  contactTypeLabel,
  formatCallDuration,
  formatTimestamp,
  resolutionLabel,
  resultBadgeVariant,
} from '../../lib/calls';
import type { UseCallsResult } from '../../hooks/useCalls';
import type { UseCallbackWorkspaceResult } from '../../hooks/useCallbackWorkspace';
import type { UseCallOutcomeEditorResult } from '../../hooks/useCallOutcomeEditor';
import { CallbackWorkspace } from './CallbackWorkspace';
import { PostCallForm } from '../common/PostCallForm';
import {
  Alert,
  Badge,
  Button,
  ButtonGroup,
  Card,
  CardBody,
  DataTable,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextArea,
  TextInput,
} from '../ui';
import { CallsDetailsPanel } from './CallsDetailsPanel';

function DirectionBadge({ direction }: { direction: 'inbound' | 'outbound' }) {
  return (
    <Badge variant={direction === 'inbound' ? 'info' : 'primary'} size="xs">
      {direction === 'inbound' ? 'Inbound' : 'Outbound'}
    </Badge>
  );
}

function ResultBadge({ item }: { item: CallItem }) {
  return (
    <Badge variant={resultBadgeVariant(item.result_code)} size="xs">
      {item.result_label}
    </Badge>
  );
}

function FilterLabel({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ComponentChildren;
  className?: string;
}) {
  return (
    <label class={`flex flex-col gap-1 min-w-0 ${className}`}>
      <span class="text-[11px] font-semibold uppercase tracking-wide text-base-content/50">
        {label}
      </span>
      {children}
    </label>
  );
}

function CallsTable({
  calls,
}: {
  calls: UseCallsResult;
}) {
  const response = calls.data as { items?: CallItem[]; pages?: number; total?: number } | null;
  const items = (response?.items ?? []) as CallItem[];
  const selectedId = calls.selectedCallId;
  const colSpan = 7;

  return (
    <>
      <DataTable
        framed
        pinRows
        testId="calls-table"
        head={
          <>
            <th>Contact</th>
            <th>Type</th>
            <th>Direction</th>
            <th>Call result</th>
            <th>Employee</th>
            <th>Date &amp; time</th>
            <th class="text-right">Duration</th>
          </>
        }
      >
        {calls.isLoading && items.length === 0 ? (
          <TableLoadingRow colSpan={colSpan} />
        ) : items.length === 0 ? (
          <TableEmptyRow
            colSpan={colSpan}
            message="No calls match these filters. Try widening the date range or clearing a filter."
          />
        ) : (
          items.map((item) => (
            <tr
              key={item.id}
              class={`cursor-pointer transition-colors ${
                selectedId === item.id ? 'bg-primary/10' : 'hover:bg-base-200/60'
              }`}
              tabIndex={0}
              aria-selected={selectedId === item.id}
              onClick={() => calls.selectCall(item.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  calls.selectCall(item.id);
                }
              }}
              data-testid={`call-row-${item.id}`}
            >
              <td>
                <div class="font-medium max-w-[220px] truncate" title={item.contact_name}>
                  {item.contact_name}
                </div>
                <div class="text-xs text-base-content/60">
                  {item.contact_phone || 'No phone number'}
                </div>
              </td>
              <td>
                <Badge variant="outline" size="xs">
                  {contactTypeLabel(item.contact_type)}
                </Badge>
              </td>
              <td>
                <DirectionBadge direction={item.direction} />
              </td>
              <td>
                <div class="flex flex-wrap items-center gap-1">
                  <ResultBadge item={item} />
                  {item.business_outcome_label &&
                    item.result_code !== item.business_outcome_label && (
                      <Badge variant="info" size="xs" testId={`call-outcome-${item.id}`}>
                        {item.business_outcome_label}
                      </Badge>
                    )}
                  {item.outcome_state === 'required' && (
                    <Badge variant="warning" size="xs">
                      Outcome required
                    </Badge>
                  )}
                  {item.open_obligation_state && (
                    <Badge variant="warning" size="xs">
                      Callback
                    </Badge>
                  )}
                </div>
              </td>
              <td class="text-sm">{item.employee_name || '—'}</td>
              <td class="text-sm whitespace-nowrap">{formatTimestamp(item.created_at)}</td>
              <td class="text-sm text-right whitespace-nowrap">
                {formatCallDuration(item.duration)}
              </td>
            </tr>
          ))
        )}
      </DataTable>

      <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
        <div class="text-xs text-base-content/60">
          Showing {items.length} of {response?.total ?? 0} calls
        </div>
        <Pagination
          page={calls.page}
          totalPages={response?.pages ?? 0}
          onPageChange={calls.setPage}
        />
      </div>
    </>
  );
}

function NeedsCallbackTable({
  calls,
}: {
  calls: UseCallsResult;
}) {
  const response = calls.data as {
    items?: NeedsCallbackItem[];
    pages?: number;
    total?: number;
  } | null;
  const items = response?.items ?? [];
  const selectedId = calls.selectedObligationId;
  const colSpan = 7;

  return (
    <>
      <DataTable
        framed
        pinRows
        testId="needs-callback-table"
        head={
          <>
            <th>Contact</th>
            <th>Type</th>
            <th>Missed calls</th>
            <th>First missed</th>
            <th>Responsible</th>
            <th>Attempts</th>
            <th>Status</th>
          </>
        }
      >
        {calls.isLoading && items.length === 0 ? (
          <TableLoadingRow colSpan={colSpan} />
        ) : items.length === 0 ? (
          <TableEmptyRow
            colSpan={colSpan}
            message="No outstanding callbacks in your authorized scope."
          />
        ) : (
          items.map((ob) => (
            <tr
              key={ob.id}
              class={`cursor-pointer transition-colors ${
                selectedId === ob.id ? 'bg-primary/10' : 'hover:bg-base-200/60'
              }`}
              tabIndex={0}
              aria-selected={selectedId === ob.id}
              onClick={() => calls.selectObligation(ob.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  calls.selectObligation(ob.id);
                }
              }}
              data-testid={`callback-row-${ob.id}`}
            >
              <td>
                <div class="font-medium max-w-[220px] truncate" title={ob.contact_name}>
                  {ob.contact_name}
                </div>
                <div class="text-xs text-base-content/60">
                  {ob.contact_phone || ob.phone_key}
                </div>
              </td>
              <td>
                <Badge variant="outline" size="xs">
                  {contactTypeLabel(ob.contact_type)}
                </Badge>
              </td>
              <td class="text-sm">
                <div class="font-semibold">{ob.source_count}</div>
                <div class="text-xs text-base-content/60 whitespace-nowrap">
                  Last {formatTimestamp(ob.last_missed_at || ob.last_activity_at)}
                </div>
              </td>
              <td class="text-sm whitespace-nowrap">
                {formatTimestamp(ob.first_missed_at || ob.first_required_attention_at)}
              </td>
              <td class="text-sm">{ob.assigned_operator_name || 'Unassigned'}</td>
              <td class="text-sm">
                <div>{ob.attempt_count}</div>
                {ob.last_attempt_at && (
                  <div class="text-xs text-base-content/60 whitespace-nowrap">
                    {formatTimestamp(ob.last_attempt_at)}
                  </div>
                )}
              </td>
              <td>
                <div class="flex flex-wrap items-center gap-1">
                  <Badge
                    variant={ob.state === 'needs_callback' ? 'warning' : 'info'}
                    size="xs"
                  >
                    {callStateLabel(ob.state)}
                  </Badge>
                  {ob.is_overdue && (
                    <Badge variant="error" size="xs">
                      Overdue
                    </Badge>
                  )}
                </div>
                {ob.scheduled_for && (
                  <div class="text-xs text-base-content/60 mt-0.5 whitespace-nowrap">
                    {formatTimestamp(ob.scheduled_for)}
                  </div>
                )}
              </td>
            </tr>
          ))
        )}
      </DataTable>

      <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
        <div class="text-xs text-base-content/60">
          Showing {items.length} of {response?.total ?? 0} callback groups
        </div>
        <Pagination
          page={calls.page}
          totalPages={response?.pages ?? 0}
          onPageChange={calls.setPage}
        />
      </div>
    </>
  );
}

export function CallsPresenter({
  calls,
  callbacks,
  outcomeEditor,
}: {
  calls: UseCallsResult;
  callbacks?: UseCallbackWorkspaceResult;
  outcomeEditor?: UseCallOutcomeEditorResult;
}) {
  const profile = authState.value.profile;
  const role = profile?.role;
  const canUseTeam = role === 'manager' || role === 'admin';
  const operatorOptions = calls.filterOptions?.operators ?? [];
  const canFilterEmployee = operatorOptions.length > 1;
  const options = calls.filterOptions;

  if (calls.view === 'needs_callback' && callbacks) {
    return (
      <div class="max-w-[1700px] mx-auto space-y-4">
        <PageHeader
          title="Calls"
          subtitle="Manage outstanding callbacks, responsibility, scheduling, and communication history."
        />
        <div class="flex flex-wrap items-center gap-2">
          <ButtonGroup<CallViewTab>
            options={PRIMARY_VIEW_OPTIONS}
            value={calls.view}
            onChange={calls.setView}
            size="sm"
            activeVariant="primary"
          />
        </div>
        <CallbackWorkspace workspace={callbacks} />
      </div>
    );
  }

  const responsibilityOptions = useMemo(() => {
    const values: CallResponsibility[] = [
      'all',
      'my_calls',
      'my_relationships',
      'assigned_to_me',
      'unassigned',
    ];
    if (canUseTeam) values.push('team');
    if (canFilterEmployee) values.push('employee');
    return values;
  }, [canUseTeam, canFilterEmployee]);

  return (
    <div class="max-w-[1600px] mx-auto space-y-4">
      <PageHeader
        title="Calls"
        subtitle="Review call activity and outstanding callback work across your authorized relationships."
      />

      <Card>
        <CardBody className="p-3 sm:p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="overflow-x-auto max-w-full">
              <ButtonGroup<CallViewTab>
                options={PRIMARY_VIEW_OPTIONS}
                value={calls.view}
                onChange={calls.setView}
                size="sm"
                activeVariant="primary"
              />
            </div>
            <div class="flex flex-wrap items-center gap-2">
              {!calls.isCallbackView && (
                <Button
                  variant={calls.outcomeState === 'required' ? 'warning' : 'ghost'}
                  outline={calls.outcomeState !== 'required'}
                  size="sm"
                  onClick={() =>
                    calls.setOutcomeStateFilter?.(
                      calls.outcomeState === 'required' ? '' : 'required',
                    )
                  }
                  data-testid="calls-filter-outcome-required"
                >
                  Outcome required
                  <Badge variant="neutral" size="xs" className="ml-1">
                    {Number(
                      (calls.data as { outcome_required_count?: number } | null)
                        ?.outcome_required_count ?? 0,
                    )}
                  </Badge>
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => calls.setShowMore(!calls.showMore)}
                aria-expanded={calls.showMore}
                data-testid="calls-more-filters"
              >
                {calls.showMore ? 'Hide filters' : 'More filters'}
                {calls.activeSecondaryFilterCount > 0 && (
                  <Badge variant="primary" size="xs">
                    {calls.activeSecondaryFilterCount}
                  </Badge>
                )}
              </Button>
              <Button variant="ghost" size="sm" onClick={calls.clearFilters}>
                Reset
              </Button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2 items-end">
            <FilterLabel label="Responsibility" className="xl:col-span-2">
              <SelectInput
                value={calls.responsibility}
                onChange={(e: any) =>
                  calls.setResponsibility(e.currentTarget.value as CallResponsibility)
                }
                aria-label="Responsibility filter"
                data-testid="calls-responsibility"
              >
                {responsibilityOptions.map((value) => (
                  <option key={value} value={value}>
                    {RESPONSIBILITY_LABELS[value]}
                  </option>
                ))}
              </SelectInput>
            </FilterLabel>

            {calls.responsibility === 'employee' && (
              <FilterLabel label="Employee" className="xl:col-span-2">
                <SelectInput
                  value={calls.specificOperatorId}
                  onChange={(e: any) => calls.setSpecificOperatorId(e.currentTarget.value)}
                  aria-label="Specific employee"
                  data-testid="calls-specific-employee"
                >
                  {operatorOptions.map((operator) => (
                    <option key={operator.id} value={operator.id}>
                      {operator.name}
                    </option>
                  ))}
                </SelectInput>
              </FilterLabel>
            )}

            <FilterLabel
              label="Search"
              className={calls.responsibility === 'employee' ? 'xl:col-span-2' : 'xl:col-span-2'}
            >
              <TextInput
                type="search"
                value={calls.searchInput}
                placeholder="Contact name or phone"
                aria-label="Search calls"
                onInput={(e: any) => calls.setSearchInput(e.currentTarget.value)}
                data-testid="calls-search"
              />
            </FilterLabel>

            <FilterLabel label="From">
              <TextInput
                type="date"
                value={calls.dateFrom}
                aria-label="Calls from date"
                onInput={(e: any) => calls.setDateFrom(e.currentTarget.value)}
                data-testid="calls-date-from"
              />
            </FilterLabel>

            <FilterLabel label="To">
              <TextInput
                type="date"
                value={calls.dateTo}
                aria-label="Calls to date"
                onInput={(e: any) => calls.setDateTo(e.currentTarget.value)}
                data-testid="calls-date-to"
              />
            </FilterLabel>
          </div>

          {calls.isCallbackView && !calls.dateFilterDirty && (
            <div class="text-xs text-base-content/60">
              Outstanding callbacks are shown regardless of age. Set a date filter only if you
              want to narrow the list.
            </div>
          )}

          {calls.showMore && (
            <div class="border-t border-base-300 pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {!calls.isCallbackView && (
                <FilterLabel label="Direction">
                  <SelectInput
                    value={calls.direction}
                    onChange={(e: any) => calls.setDirection(e.currentTarget.value)}
                    aria-label="Direction"
                    data-testid="calls-filter-direction"
                  >
                    <option value="">Any direction</option>
                    {(options?.directions ?? []).map((value) => (
                      <option key={value} value={value}>
                        {value === 'inbound' ? 'Inbound' : 'Outbound'}
                      </option>
                    ))}
                  </SelectInput>
                </FilterLabel>
              )}

              <FilterLabel label="Contact type">
                <SelectInput
                  value={calls.contactType}
                  onChange={(e: any) => calls.setContactType(e.currentTarget.value)}
                  aria-label="Contact type"
                  data-testid="calls-filter-contact-type"
                >
                  <option value="">Any contact type</option>
                  {(options?.contact_types ?? []).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectInput>
              </FilterLabel>

              {!calls.isCallbackView && (
                <FilterLabel label="Business outcome">
                  <SelectInput
                    value={calls.outcome}
                    onChange={(e: any) => calls.setOutcome(e.currentTarget.value)}
                    aria-label="Business outcome"
                    data-testid="calls-filter-outcome"
                  >
                    <option value="">Any outcome</option>
                    {(options?.outcomes ?? []).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </SelectInput>
                </FilterLabel>
              )}

              {!calls.isCallbackView && (
                <FilterLabel label="Outcome status">
                  <SelectInput
                    value={calls.outcomeState}
                    onChange={(e: any) => calls.setOutcomeStateFilter?.(e.currentTarget.value)}
                    aria-label="Outcome status"
                    data-testid="calls-filter-outcome-state"
                  >
                    <option value="">Any outcome state</option>
                    <option value="required">Outcome required</option>
                    <option value="recorded">Outcome recorded</option>
                    <option value="not_required">No outcome required</option>
                  </SelectInput>
                </FilterLabel>
              )}

              {!calls.isCallbackView && (
                <FilterLabel label="Resolution status">
                  <SelectInput
                    value={calls.resolutionStatus}
                    onChange={(e: any) => calls.setResolutionStatus(e.currentTarget.value)}
                    aria-label="Resolution status"
                    data-testid="calls-filter-resolution"
                  >
                    <option value="">Any resolution</option>
                    {(options?.resolution_statuses ?? []).map((value) => (
                      <option key={value} value={value}>
                        {resolutionLabel(value)}
                      </option>
                    ))}
                  </SelectInput>
                </FilterLabel>
              )}

              <FilterLabel label="Campaign">
                <SelectInput
                  value={calls.campaign}
                  onChange={(e: any) => calls.setCampaign(e.currentTarget.value)}
                  aria-label="Campaign"
                  data-testid="calls-filter-campaign"
                >
                  <option value="">Any campaign</option>
                  {(options?.campaigns ?? []).map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </SelectInput>
              </FilterLabel>

              <FilterLabel label="Market">
                <SelectInput
                  value={calls.market}
                  onChange={(e: any) => calls.setMarket(e.currentTarget.value)}
                  aria-label="Market"
                  data-testid="calls-filter-market"
                >
                  <option value="">Any market</option>
                  {(options?.markets ?? []).map((market) => (
                    <option key={market} value={market}>
                      {market}
                    </option>
                  ))}
                </SelectInput>
              </FilterLabel>

              <FilterLabel label="Relationship status">
                <SelectInput
                  value={calls.relationshipStatus}
                  onChange={(e: any) => calls.setRelationshipStatus(e.currentTarget.value)}
                  aria-label="Relationship status"
                  data-testid="calls-filter-relationship"
                >
                  <option value="">Any relationship status</option>
                  {(options?.relationship_statuses ?? []).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </SelectInput>
              </FilterLabel>
            </div>
          )}

          {calls.filterOptionsError && (
            <div class="text-xs text-warning">
              Some filter options could not be loaded: {calls.filterOptionsError}
            </div>
          )}
        </CardBody>
      </Card>

      {calls.isRestricted ? (
        <Alert variant="error" testId="calls-restricted">
          {calls.error || 'Calls access is restricted for your account.'}
        </Alert>
      ) : calls.error ? (
        <Alert variant="error" testId="calls-error">
          {calls.error}
        </Alert>
      ) : (
        <div class="grid grid-cols-1 gap-4 items-start">
          <div class="min-w-0 w-full">
            {calls.isCallbackView ? <NeedsCallbackTable calls={calls} /> : <CallsTable calls={calls} />}
          </div>
          {(calls.callDetail || calls.obligationDetail || calls.detailLoading || calls.detailError) && (
            <>
              <div
                class="fixed inset-0 z-40 bg-black/30"
                aria-hidden="true"
                onClick={calls.clearSelection}
              />
              <div class="fixed inset-y-0 right-0 z-50 w-full max-w-[460px] overflow-y-auto bg-base-100 p-3 shadow-2xl">
                <CallsDetailsPanel
                  callDetail={calls.callDetail}
                  obligationDetail={calls.obligationDetail}
                  loading={calls.detailLoading}
                  error={calls.detailError}
                  restricted={calls.detailRestricted}
                  createRecordingAudioUrl={calls.createRecordingAudioUrl}
                  onSelectCall={calls.selectCall}
                  onClose={calls.clearSelection}
                  onReviewForwarded={callbacks?.reviewForwardedCall}
                  forwardActionBusy={callbacks?.actionBusy}
                  onRecordOutcome={outcomeEditor?.openRecord}
                  onCorrectOutcome={outcomeEditor?.openCorrect}
                />
              </div>
            </>
          )}
        </div>
      )}

      {outcomeEditor && outcomeEditor.mode && (
        <Modal
          open={!!outcomeEditor.mode}
          onClose={outcomeEditor.close}
          title={
            outcomeEditor.mode === 'record'
              ? `Record outcome — ${outcomeEditor.call?.contact_name || 'Call'}`
              : `Correct outcome — ${outcomeEditor.call?.contact_name || 'Call'}`
          }
          maxWidth="2xl"
          className="text-left"
          testId="call-outcome-modal"
          lockClose={outcomeEditor.correctionSubmitting}
        >
          {outcomeEditor.loading && !outcomeEditor.context ? (
            <LoadingBlock message="Loading post-call details…" />
          ) : outcomeEditor.error ? (
            <Alert variant="error" className="text-sm">
              {outcomeEditor.error}
            </Alert>
          ) : outcomeEditor.mode === 'record' && outcomeEditor.context ? (
            <PostCallForm
              context={outcomeEditor.context}
              surface="backfill"
              operators={outcomeEditor.operators}
              onSubmitted={() => outcomeEditor.handleRecorded()}
              onCancel={outcomeEditor.close}
            />
          ) : outcomeEditor.mode === 'correct' && outcomeEditor.context ? (
            <div className="space-y-3">
              <div className="text-sm text-base-content/70">
                Current outcome:{' '}
                <span className="font-medium">
                  {outcomeEditor.context.business_outcome
                    ? outcomeEditor.outcomeLabels[outcomeEditor.context.business_outcome]
                    : 'None'}
                </span>
                {outcomeEditor.context.outcome_recorded_by_operator_id
                  ? ' · recorded employee outcome'
                  : outcomeEditor.context.business_outcome_source
                    ? ` · ${outcomeEditor.context.business_outcome_source} outcome`
                    : ''}
              </div>
              <FormField label="Corrected outcome">
                <SelectInput
                  value={outcomeEditor.correctionOutcome}
                  onChange={(e: any) =>
                    outcomeEditor.setCorrectionOutcome(e.currentTarget.value)
                  }
                  data-testid="correction-outcome"
                >
                  <option value="">Select outcome…</option>
                  {outcomeEditor.outcomeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
              {outcomeEditor.correctionOutcome === 'do_not_contact' && (
                <div className="space-y-2" data-testid="correction-dnc-section">
                  <Alert variant="error" className="text-xs">
                    Correcting to Do Not Contact will apply organization-wide all-channel
                    suppression for this phone, set the linked contact's Do Not Contact flag,
                    and dismiss applicable outstanding callbacks. Suppression can only be
                    revoked by an administrator.
                  </Alert>
                  <FormField label="Do Not Contact reason (optional)">
                    <TextInput
                      type="text"
                      value={outcomeEditor.correctionDncReason}
                      onInput={(e: any) =>
                        outcomeEditor.setCorrectionDncReason(e.currentTarget.value)
                      }
                      placeholder="Contact asked not to be contacted"
                      data-testid="correction-dnc-reason"
                    />
                  </FormField>
                  <label className="label cursor-pointer justify-start gap-2 py-1">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-sm checkbox-error"
                      checked={outcomeEditor.correctionDncConfirmed}
                      onChange={(e: any) =>
                        outcomeEditor.setCorrectionDncConfirmed(!!e.target.checked)
                      }
                      data-testid="correction-dnc-confirm-checkbox"
                    />
                    <span className="label-text text-sm font-medium">
                      I confirm I want to correct this outcome to Do Not Contact with these
                      consequences
                    </span>
                  </label>
                </div>
              )}
              {outcomeEditor.correctionOutcome === 'requested_callback' && (
                <div className="space-y-2" data-testid="correction-callback-section">
                  <p className="text-xs text-base-content/70">
                    Creates or links the outstanding callback for this call/contact. Optionally
                    schedule it and choose an assignee; leave the date empty for an unscheduled
                    callback.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <FormField label="Callback date & time (optional)">
                      <TextInput
                        type="datetime-local"
                        value={outcomeEditor.correctionCallbackTime}
                        onInput={(e: any) =>
                          outcomeEditor.setCorrectionCallbackTime(e.currentTarget.value)
                        }
                        data-testid="correction-callback-time"
                      />
                    </FormField>
                    <FormField label="Assigned to (optional)">
                      <SelectInput
                        value={outcomeEditor.correctionCallbackAssignee}
                        onChange={(e: any) =>
                          outcomeEditor.setCorrectionCallbackAssignee(e.currentTarget.value)
                        }
                        data-testid="correction-callback-assignee"
                      >
                        <option value="">Relationship owner / me</option>
                        {outcomeEditor.operators.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.display_name || op.username}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                  </div>
                </div>
              )}
              {outcomeEditor.context.business_outcome === 'do_not_contact' &&
                outcomeEditor.correctionOutcome &&
                outcomeEditor.correctionOutcome !== 'do_not_contact' && (
                  <Alert variant="info" className="text-xs" testId="correction-dnc-no-revoke-note">
                    The existing Do Not Contact suppression is an independent action and is not
                    automatically revoked by correcting this outcome. An administrator must
                    revoke it separately.
                  </Alert>
                )}
              {outcomeEditor.correctionNeedsMeaningfulConfirm && (
                <label className="label cursor-pointer justify-start gap-2 py-1">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm checkbox-primary"
                    checked={outcomeEditor.correctionMeaningful}
                    onChange={(e: any) =>
                      outcomeEditor.setCorrectionMeaningful(!!e.target.checked)
                    }
                    data-testid="correction-meaningful"
                  />
                  <span className="label-text text-sm">
                    This was a substantive conversation (record a meaningful interaction)
                  </span>
                </label>
              )}
              <FormField label="Correction reason (required)">
                <TextArea
                  className="bg-base-200 text-sm min-h-16 w-full"
                  rows={2}
                  value={outcomeEditor.correctionReason}
                  onInput={(e: any) =>
                    outcomeEditor.setCorrectionReason(e.currentTarget.value)
                  }
                  data-testid="correction-reason"
                />
              </FormField>
              {outcomeEditor.correctionError && (
                <Alert variant="error" className="text-sm">
                  {outcomeEditor.correctionError}
                </Alert>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={outcomeEditor.close}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!outcomeEditor.canSubmitCorrection}
                  loading={outcomeEditor.correctionSubmitting}
                  onClick={outcomeEditor.submitCorrection}
                  data-testid="correction-submit"
                >
                  Save correction
                </Button>
              </div>
            </div>
          ) : null}
        </Modal>
      )}

      {calls.isRestricted && calls.filterOptions?.contact_types?.length === 0 && (
        <EmptyState>Contact your administrator if you believe this is a mistake.</EmptyState>
      )}
    </div>
  );
}
