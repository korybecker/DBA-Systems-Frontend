/**
 * frontend/src/components/presenters/CallbackWorkspace.tsx
 *
 * Phase 2C authoritative callback workspace inside Calls: lifecycle tabs
 * (Needs Callback, Scheduled, Overdue, Resolved, Dismissed, Restricted,
 * manager/admin Legacy Review), distinct work-pipeline counts, filters,
 * actionable rows, contextual details, action modals, and consecutive-work
 * auto-advance (managed by useCallbackWorkspace).
 */

import { useMemo } from 'preact/hooks';
import type { UseCallbackWorkspaceResult } from '../../hooks/useCallbackWorkspace';
import { authState } from '../../lib/auth';
import { useCallbackWorkflowConfig } from '../../hooks/useCallbackWorkflowConfig';
import type { CallbackItem, CallResponsibility } from '../../lib/calls';
import {
  CALLBACK_TAB_OPTIONS,
  RESPONSIBILITY_LABELS,
  callStateLabel,
  contactTypeLabel,
  formatElapsedSince,
  formatTimestamp,
} from '../../lib/calls';
import {
  Alert,
  Badge,
  Button,
  ButtonGroup,
  Card,
  CardBody,
  DataTable,
  EmptyState,
  Pagination,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
} from '../ui';
import { CallbackActionModals } from './CallbackActionModals';
import { CallbackDetailsPanel } from './CallbackDetailsPanel';

function SummaryCards({ workspace }: { workspace: UseCallbackWorkspaceResult }) {
  const s = workspace.summary;
  if (!s) return null;
  const cards = [
    { key: 'mine' as const, label: 'My Callbacks', value: s.personal, hint: 'Assigned · needs action', tone: 'primary' },
    { key: 'unassigned' as const, label: 'Unassigned', value: s.unassigned, hint: 'Eligible to claim', tone: 'info' },
    { key: 'scheduled' as const, label: 'Scheduled', value: s.scheduled, hint: 'Future commitments', tone: 'neutral' },
    { key: 'overdue' as const, label: 'Overdue', value: s.overdue, hint: 'Past due now', tone: 'error' },
    { key: 'restricted' as const, label: 'Restricted', value: s.restricted, hint: 'Separate review', tone: 'warning' },
  ];
  const isActive = (key: string) => {
    if (key === 'mine' || key === 'unassigned') return workspace.cardFilter === key;
    return workspace.tab === key && !workspace.cardFilter;
  };
  return (
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2" data-testid="callback-summary-cards">
      {cards.map((card) => (
        <button
          key={card.key}
          type="button"
          onClick={() => workspace.focusCard(card.key)}
          aria-pressed={isActive(card.key)}
          data-testid={`callback-summary-card-${card.key}`}
          class={`rounded-box border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
            isActive(card.key)
              ? 'bg-primary/10 border-primary/50'
              : 'bg-base-100 border-base-300 hover:bg-base-200/60'
          }`}
        >
          <div class="text-[11px] uppercase tracking-wide text-base-content/50">{card.label}</div>
          <div class="text-xl font-bold mt-0.5">{card.value}</div>
          <div class="text-[11px] text-base-content/60">{card.hint}</div>
        </button>
      ))}
    </div>
  );
}

export function CallbackWorkspace({ workspace }: { workspace: UseCallbackWorkspaceResult }) {
  const callbackWorkflow = useCallbackWorkflowConfig();
  const workflowDisabled = callbackWorkflow ? !callbackWorkflow.enabled : false;
  const profile = authState.value.profile;
  const canUseTeam = profile?.role === 'manager' || profile?.role === 'admin';
  const canReviewLegacy = canUseTeam;
  const tabOptions = useMemo(
    () =>
      CALLBACK_TAB_OPTIONS.filter(
        (option) => option.value !== 'legacy_review' || canReviewLegacy,
      ),
    [canReviewLegacy],
  );
  const responsibilityOptions = useMemo(() => {
    const values: CallResponsibility[] = ['all', 'assigned_to_me', 'unassigned', 'my_relationships'];
    if (canUseTeam) values.push('team');
    return values;
  }, [canUseTeam]);

  const isLegacy = workspace.tab === 'legacy_review';
  const items = workspace.data?.items ?? [];
  const legacyItems = workspace.legacyData?.items ?? [];
  const colSpan = 8;

  return (
    <div class="space-y-4" data-testid="callback-workspace">
      {workflowDisabled && (
        <Alert variant="info" testId="callback-rollback-banner">
          Callback workflow activation is currently disabled. Existing callback obligations remain
          visible and actionable here; new missed calls follow legacy callback lists until activation
          is re-enabled.
        </Alert>
      )}
      {workspace.cardFilter && (
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="primary" size="sm" className="whitespace-nowrap">
            Filter: {workspace.cardFilter === 'mine' ? 'My Callbacks' : 'Unassigned'} · actionable now
          </Badge>
          <Button variant="ghost" size="xs" onClick={() => workspace.setTab(workspace.tab)}>
            Clear filter
          </Button>
        </div>
      )}
      <SummaryCards workspace={workspace} />

      <Card>
        <CardBody className="p-3 sm:p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="overflow-x-auto max-w-full">
              <ButtonGroup
                options={tabOptions as Array<{ value: any; label: string }>}
                value={workspace.tab}
                onChange={(value) => workspace.setTab(value)}
                size="sm"
                activeVariant="primary"
              />
            </div>
            <Button variant="ghost" size="sm" onClick={workspace.refresh}>
              Refresh
            </Button>
          </div>

          {!isLegacy && (
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
              <label class="flex flex-col gap-1">
                <span class="text-[11px] font-semibold uppercase tracking-wide text-base-content/50">Responsibility</span>
                <SelectInput
                  value={workspace.responsibility}
                  onChange={(e: any) => workspace.setResponsibility(e.currentTarget.value as CallResponsibility)}
                  data-testid="callback-filter-responsibility"
                >
                  {responsibilityOptions.map((v) => (
                    <option key={v} value={v}>{RESPONSIBILITY_LABELS[v]}</option>
                  ))}
                </SelectInput>
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-[11px] font-semibold uppercase tracking-wide text-base-content/50">Contact type</span>
                <SelectInput
                  value={workspace.contactType}
                  onChange={(e: any) => workspace.setContactType(e.currentTarget.value)}
                  data-testid="callback-filter-contact-type"
                >
                  <option value="">Any contact type</option>
                  <option value="lead">Seller prospect</option>
                  <option value="agent">Agent</option>
                  <option value="buyer">Buyer</option>
                  <option value="unknown">Unknown caller</option>
                </SelectInput>
              </label>
              <label class="flex flex-col gap-1 lg:col-span-2">
                <span class="text-[11px] font-semibold uppercase tracking-wide text-base-content/50">Search</span>
                <TextInput
                  type="search"
                  value={workspace.searchInput}
                  placeholder="Contact name, phone, or responsible employee"
                  onInput={(e: any) => workspace.setSearchInput(e.currentTarget.value)}
                  data-testid="callback-search"
                />
              </label>
            </div>
          )}
        </CardBody>
      </Card>

      {workspace.errorStatus === 403 ? (
        <Alert variant="error">{workspace.error || 'You do not have access to this callback workspace.'}</Alert>
      ) : workspace.error ? (
        <Alert variant="error">{workspace.error}</Alert>
      ) : (
        <div class="grid grid-cols-1 gap-4 items-start">
          <div class="min-w-0 space-y-3 w-full">
            {workspace.actionSuccess && (
              <Alert variant="success" testId="callback-row-success">{workspace.actionSuccess}</Alert>
            )}
            {workspace.actionError && (
              <Alert variant="error" testId="callback-row-error">{workspace.actionError}</Alert>
            )}

            {isLegacy ? (
              <>
                <DataTable
                  framed
                  pinRows
                  testId="legacy-review-table"
                  className="min-w-[860px]"
                  head={
                    <>
                      <th>Contact</th>
                      <th>Type</th>
                      <th>Latest missed</th>
                      <th>Reason</th>
                      <th>Evidence</th>
                      <th class="text-right">Actions</th>
                    </>
                  }
                >
                  {workspace.isLoading && legacyItems.length === 0 ? (
                    <TableLoadingRow colSpan={6} />
                  ) : legacyItems.length === 0 ? (
                    <TableEmptyRow colSpan={6} message="No pending ambiguous legacy entries to review." />
                  ) : (
                    legacyItems.map((entry) => (
                      <tr key={entry.id} data-testid={`legacy-row-${entry.id}`}>
                        <td>
                          <div class="font-medium">{entry.contact_name || 'Unknown contact'}</div>
                          <div class="text-xs text-base-content/60">{entry.contact_phone || 'No phone'}</div>
                        </td>
                        <td class="text-sm">{contactTypeLabel(entry.entity_type)}</td>
                        <td class="text-sm">{formatTimestamp(entry.latest_missed_at)}</td>
                        <td class="text-sm">{entry.reason.replace(/_/g, ' ')}</td>
                        <td class="text-xs text-base-content/60 max-w-[240px]">{entry.evidence || '—'}</td>
                        <td class="text-right">
                          <div class="flex justify-end gap-1 flex-wrap">
                            <Button
                              variant="primary"
                              size="xs"
                              loading={workspace.actionBusy}
                              onClick={() => workspace.resolveLegacy(entry.id, 'convert')}
                            >
                              Convert
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              loading={workspace.actionBusy}
                              onClick={() => {
                                if (window.confirm('Dismiss this legacy entry and remove it from the legacy callback list?')) {
                                  workspace.resolveLegacy(entry.id, 'dismiss');
                                }
                              }}
                            >
                              Dismiss
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </DataTable>
                <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
                  <div class="text-xs text-base-content/60">
                    Showing {legacyItems.length} of {workspace.legacyData?.total ?? 0} legacy entries
                  </div>
                  <Pagination
                    page={workspace.page}
                    totalPages={workspace.legacyData?.pages ?? 0}
                    onPageChange={workspace.setPage}
                  />
                </div>
              </>
            ) : (
              <>
                <DataTable
                  framed
                  pinRows
                  testId="needs-callback-table"
                  className="min-w-[1080px]"
                  head={
                    <>
                      <th>Contact</th>
                      <th>Type</th>
                      <th>Missed / latest</th>
                      <th>Responsible</th>
                      <th>Outstanding</th>
                      <th>Attempts</th>
                      <th>Status</th>
                      <th class="text-right">Actions</th>
                    </>
                  }
                >
                  {workspace.isLoading && items.length === 0 ? (
                    <TableLoadingRow colSpan={colSpan} />
                  ) : items.length === 0 ? (
                    <TableEmptyRow colSpan={colSpan} message="No callbacks match this view and filter set." />
                  ) : (
                    items.map((ob: CallbackItem) => {
                      const selected = workspace.selectedId === ob.id;
                      const perms = ob.permissions;
                      const showOwner =
                        ob.relationship_owner_name &&
                        ob.relationship_owner_name !== ob.assigned_operator_name;
                      return (
                        <tr
                          key={ob.id}
                          class={`cursor-pointer transition-colors ${selected ? 'bg-primary/10' : 'hover:bg-base-200/60'}`}
                          tabIndex={0}
                          aria-selected={selected}
                          onClick={() => workspace.selectObligation(ob.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              workspace.selectObligation(ob.id);
                            }
                          }}
                          data-testid={`callback-row-${ob.id}`}
                        >
                          <td>
                            <div class="font-medium break-words max-w-[260px]" title={ob.contact_name}>{ob.contact_name}</div>
                            <div class="text-xs text-base-content/60 whitespace-nowrap">{ob.contact_phone || ob.phone_key}</div>
                            {ob.identity_uncertain && <Badge variant="warning" size="xs" className="whitespace-nowrap">Identity uncertain</Badge>}
                          </td>
                          <td>
                            <Badge variant="secondary" size="xs">{contactTypeLabel(ob.contact_type)}</Badge>
                          </td>
                          <td class="text-sm">
                            <div class="font-semibold">{ob.source_count}</div>
                            <div class="text-xs text-base-content/60 whitespace-nowrap">
                              {formatTimestamp(ob.last_missed_at || ob.last_activity_at)}
                            </div>
                          </td>
                          <td class="text-sm">
                            <div>{ob.assigned_operator_name || 'Unassigned'}</div>
                            {showOwner && (
                              <div class="text-xs text-base-content/60 whitespace-nowrap">Owner: {ob.relationship_owner_name}</div>
                            )}
                          </td>
                          <td class="text-sm whitespace-nowrap">
                            <div class="font-semibold">{formatElapsedSince(ob.first_missed_at || ob.first_required_attention_at)}</div>
                            <div class="text-xs text-base-content/60" title={formatTimestamp(ob.first_missed_at || ob.first_required_attention_at)}>
                              {formatTimestamp(ob.first_missed_at || ob.first_required_attention_at)}
                            </div>
                          </td>
                          <td class="text-sm">
                            <div>{ob.attempt_count}</div>
                            {ob.last_attempt_at && (
                              <div class="text-xs text-base-content/60 whitespace-nowrap">{formatTimestamp(ob.last_attempt_at)}</div>
                            )}
                          </td>
                          <td>
                            <div class="flex flex-wrap items-center gap-1">
                              <Badge variant={ob.state === 'needs_callback' ? 'warning' : ob.state === 'scheduled' ? 'info' : 'ghost'} size="xs" className="whitespace-nowrap">
                                {callStateLabel(ob.state)}
                              </Badge>
                              {ob.is_overdue && <Badge variant="error" size="xs" className="whitespace-nowrap">Overdue</Badge>}
                              {ob.is_restricted && (
                                <Badge
                                  variant="error"
                                  size="xs"
                                  className="whitespace-nowrap"
                                  title={(ob.restriction_reasons || []).join(' · ')}
                                >
                                  Contact Restricted
                                </Badge>
                              )}
                            </div>
                            {ob.scheduled_for && (
                              <div class="text-xs text-base-content/60 mt-0.5 whitespace-nowrap">{formatTimestamp(ob.scheduled_for)}</div>
                            )}
                          </td>
                          <td>
                            <div class="flex flex-wrap justify-end gap-1 min-w-[190px]">
                              {perms?.can_call && (
                                <Button
                                  variant="primary"
                                  size="xs"
                                  loading={workspace.actionBusy}
                                  onClick={(e: any) => {
                                    e.stopPropagation();
                                    workspace.callBack(ob);
                                  }}
                                  data-testid={`callback-call-${ob.id}`}
                                >
                                  Call Back
                                </Button>
                              )}
                              {perms?.can_claim && (
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  disabled={workspace.actionBusy}
                                  onClick={(e: any) => {
                                    e.stopPropagation();
                                    workspace.claim(ob);
                                  }}
                                  data-testid={`callback-claim-${ob.id}`}
                                >
                                  Claim
                                </Button>
                              )}
                              {perms?.can_schedule && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  disabled={workspace.actionBusy}
                                  onClick={(e: any) => {
                                    e.stopPropagation();
                                    workspace.openModal({
                                      type: 'schedule',
                                      item: ob,
                                      reschedule: ob.state === 'scheduled',
                                      successfulContact: false,
                                    });
                                  }}
                                  data-testid={`callback-schedule-${ob.id}`}
                                >
                                  Schedule
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={(e: any) => {
                                  e.stopPropagation();
                                  workspace.selectObligation(ob.id);
                                }}
                                data-testid={`callback-details-${ob.id}`}
                              >
                                Details
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </DataTable>
                <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
                  <div class="text-xs text-base-content/60">
                    Showing {items.length} of {workspace.data?.total ?? 0} callback{workspace.data?.total === 1 ? '' : 's'}
                    {workspace.tab === 'restricted' && ' · restricted work requires separate review'}
                  </div>
                  <Pagination
                    page={workspace.page}
                    totalPages={workspace.data?.pages ?? 0}
                    onPageChange={workspace.setPage}
                  />
                </div>
              </>
            )}
          </div>

          {workspace.selectedId && (
            <>
              <div
                class="fixed inset-0 z-40 bg-black/30"
                aria-hidden="true"
                onClick={workspace.clearSelection}
              />
              <div
                class="fixed inset-y-0 right-0 z-50 w-full max-w-[460px] overflow-y-auto bg-base-100 p-3 shadow-2xl"
                data-testid="callback-details-drawer"
              >
                <CallbackDetailsPanel workspace={workspace} />
              </div>
            </>
          )}
        </div>
      )}

      {isLegacy ? (
        <div class="text-xs text-base-content/60">
          Legacy entries are ambiguous imports; convert reliable missed-call evidence into Calls or
          dismiss and remove the legacy list pointer. Campaign memberships are preserved.
        </div>
      ) : items.length === 0 && !workspace.isLoading && !workspace.error ? (
        <EmptyState>No callback obligations match this view.</EmptyState>
      ) : null}

      <CallbackActionModals
        callbacks={workspace}
        candidates={workspace.detail?.candidates ?? []}
      />
    </div>
  );
}
