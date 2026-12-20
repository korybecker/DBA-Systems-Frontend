/**
 * frontend/src/components/presenters/MarketingPresenter.tsx
 *
 * Presenter for the ADMIN Marketing page (/marketing). Pure UI — every prop
 * comes from hooks/useMarketing.ts.
 *
 * Sections:
 *  - "Markets to Source" panel: the active broadcast markets with buyer
 *    coverage, so the operator knows which markets to farm for buyers.
 *  - The marketing-entry worklist (buyer broadcasts + agent offers) with
 *    kind/status/search filters.
 *  - The create/edit modal, which hosts the multi-step MarketingWizard.
 *  - The send modal (bulk/selected buyer flier, or single agent offer).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
} from '../ui';
import type {
  MarketingEntry,
  MarketingEntryDocument,
  MarketingEntryKind,
  MarketingRecipient,
} from '../../lib/types';
import { usableAgentEmail } from '../../lib/email';
import {
  MARKETING_KINDS,
  MARKETING_STATUSES,
  type MarketingKindFilter,
  type MarketingStatusFilter,
  type UseMarketingResult,
} from '../../hooks/useMarketing';
import { MarketingWizard } from './MarketingWizard';
import { MarketingContractsModal } from './MarketingContractsModal';
import { formatDateTime } from '../../lib/format';
import { offerSubjectForDocuments } from '../../lib/marketingEmail';

const KIND_LABEL: Record<MarketingEntryKind, string> = {
  buyer_broadcast: 'Buyer broadcast',
  agent_offer: 'Agent offer',
};

const STATUS_BADGE: Record<string, 'success' | 'warning' | 'neutral'> = {
  active: 'success',
  paused: 'warning',
  closed: 'neutral',
};

function marketLabel(entry: MarketingEntry): string {
  if (entry.market_city && entry.market_state) return `${entry.market_city}, ${entry.market_state}`;
  if (entry.market_state) return `All of ${entry.market_state}`;
  return '—';
}

// ─────────────────────────────────────────────────────────────────────────────
// Send modal (recipient preview + bulk/selected)
// ─────────────────────────────────────────────────────────────────────────────

interface SendModalProps {
  entry: MarketingEntry | null;
  isOpen: boolean;
  recipients: MarketingRecipient[];
  recipientsLoading: boolean;
  recipientsError: string | null;
  isSending: boolean;
  sendError: string | null;
  sendNotice: string | null;
  /** Subject the backend will use (mirrors the offer/broadcast subject rule). */
  subject: string;
  /** Current contract versions available for an agent send (subset selectable). */
  documents: MarketingEntryDocument[];
  documentsLoading: boolean;
  documentsError: string | null;
  onConfirm: (buyerIds: string[] | null, documentIds?: string[] | null) => Promise<void>;
  onClose: () => void;
}

export function SendModal({
  entry,
  isOpen,
  recipients,
  recipientsLoading,
  recipientsError,
  isSending,
  sendError,
  sendNotice,
  subject,
  documents,
  documentsLoading,
  documentsError,
  onConfirm,
  onClose,
}: SendModalProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  // Default the contract selection to every current version each time the
  // modal receives a fresh document list (modal open or refetch).
  useEffect(() => {
    setSelectedDocs(new Set(documents.map((doc) => doc.id)));
  }, [documents]);
  if (!entry) return null;

  const isAgent = entry.kind === 'agent_offer';
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleDoc = (id: string) =>
    setSelectedDocs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectedDocObjects = documents.filter((doc) => selectedDocs.has(doc.id));
  const agentSubject =
    isAgent && documents.length > 0 ? offerSubjectForDocuments(selectedDocObjects) : subject;
  const displaySubject = isAgent ? agentSubject : subject;
  const subjectText =
    isAgent && documents.length > 0 && selectedDocObjects.length === 0
      ? 'No contracts selected'
      : displaySubject;
  const docAddress = (doc: MarketingEntryDocument) =>
    doc.property_addresses?.length
      ? doc.property_addresses.join(' + ')
      : doc.lead_address || doc.title || 'Manual contract';

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={isAgent ? 'Send offer to agent' : 'Send flier to buyers'}
      maxWidth="2xl"
      lockClose={isSending}
      testId="marketing-send-modal"
    >
      {sendError && <Alert variant="error">{sendError}</Alert>}
      {sendNotice && <Alert variant="success">{sendNotice}</Alert>}

      <p class="text-sm text-base-content/70 mb-3">
        {isAgent ? (
          <>
            Will be emailed to <strong>{entry.agent_name || entry.agent_id}</strong>
            {usableAgentEmail(entry.agent_email)
              ? ` <${usableAgentEmail(entry.agent_email)}>`
              : ' (Email not provided)'} with subject{' '}
            <code>{subjectText}</code>.
          </>
        ) : (
          <>
            Flier for <strong>{entry.title || entry.lead_address || 'the property'}</strong> will be
            emailed with subject <code>{displaySubject}</code>.
          </>
        )}
      </p>

      {!entry.has_document && (
        <Alert variant="warning">
          {isAgent
            ? 'Generate a contract (or upload a PDF) for this entry before sending.'
            : 'Upload a PDF for this entry before sending.'}
        </Alert>
      )}

      {isAgent && documentsError && <Alert variant="error">{documentsError}</Alert>}

      {isAgent && (documentsLoading || documents.length > 0) && (
        <div class="mb-4">
          <div class="flex items-center justify-between my-2">
            <span class="text-sm text-base-content/60">
              {documentsLoading
                ? 'Loading current contracts…'
                : `${selectedDocs.size} of ${documents.length} current contract(s) selected`}
            </span>
            <Button
              size="xs"
              variant="ghost"
              disabled={documentsLoading || selectedDocs.size === documents.length}
              onClick={() => setSelectedDocs(new Set(documents.map((doc) => doc.id)))}
            >
              Select all
            </Button>
          </div>
          <div class="max-h-64 overflow-auto rounded-box border border-base-300">
            {documentsLoading ? (
              <LoadingBlock height="h-24" size="md" />
            ) : (
              <ul>
                {documents.map((doc) => (
                  <li
                    key={doc.id}
                    class="flex items-start gap-2 px-3 py-2 border-b border-base-200 last:border-0"
                  >
                    <input
                      type="checkbox"
                      class="checkbox checkbox-sm mt-0.5"
                      checked={selectedDocs.has(doc.id)}
                      onChange={() => toggleDoc(doc.id)}
                      data-testid={`marketing-send-contract-${doc.id}`}
                    />
                    <span class="text-sm min-w-0">
                      <span class="font-semibold break-words">{docAddress(doc)}</span>
                      <span class="ml-2 whitespace-nowrap">
                        <Badge variant="info" size="xs">
                          Version {doc.version}
                        </Badge>
                      </span>
                      <span class="block text-xs text-base-content/50">
                        {doc.property_addresses?.length > 1
                          ? `${doc.property_addresses.length} properties · joint contract`
                          : 'Single property'}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {!isAgent && (
        <>
          {recipientsError && <Alert variant="error">{recipientsError}</Alert>}
          <div class="flex items-center justify-between my-2">
            <span class="text-sm text-base-content/60">{recipients.length} matching buyer(s)</span>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setSelected(new Set(recipients.map((r) => r.id)))}
            >
              Select all
            </Button>
          </div>
          <div class="max-h-64 overflow-auto rounded-box border border-base-300">
            {recipientsLoading ? (
              <LoadingBlock height="h-24" size="md" />
            ) : recipients.length === 0 ? (
              <p class="text-center py-6 text-base-content/50">
                No buyers match this market yet.
              </p>
            ) : (
              <ul>
                {recipients.map((r) => (
                  <li key={r.id} class="flex items-center gap-2 px-3 py-2 border-b border-base-200 last:border-0">
                    <input
                      type="checkbox"
                      class="checkbox checkbox-sm"
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                    />
                    <span class="text-sm">
                      <span class="font-semibold">{r.full_name}</span>
                      <span class="text-base-content/60"> · {r.email || 'no email'}</span>
                      {r.is_nationwide && <Badge variant="warning" size="xs" className="ml-2">Nationwide</Badge>}
                      {r.last_sent_at && (
                        <span class="text-xs text-base-content/50 ml-2">
                          last sent {formatDateTime(r.last_sent_at)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSending}>
          Cancel
        </Button>
        {isAgent ? (
          <Button
            loading={isSending}
            disabled={
              !entry.has_document ||
              documentsLoading ||
              (documents.length > 0 && selectedDocs.size === 0)
            }
            onClick={() =>
              onConfirm(
                null,
                documents.length > 0 ? [...selectedDocs] : null,
              )
            }
            data-testid="marketing-send-agent"
          >
            {documents.length > 0
              ? `Send ${selectedDocs.size} contract${selectedDocs.size === 1 ? '' : 's'}`
              : 'Send Offer'}
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              outline
              loading={isSending}
              disabled={!entry.has_document || selected.size === 0}
              onClick={() => onConfirm([...selected])}
            >
              Send to selected ({selected.size})
            </Button>
            <Button
              loading={isSending}
              disabled={!entry.has_document || recipients.length === 0}
              onClick={() => onConfirm(null)}
              data-testid="marketing-send-all"
            >
              Send to all matching ({recipients.length})
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main presenter
// ─────────────────────────────────────────────────────────────────────────────

export function MarketingPresenter({
  entries,
  total,
  page,
  pages,
  isLoading,
  error,
  goToPage,
  search,
  setSearch,
  kindFilter,
  setKindFilter,
  statusFilter,
  setStatusFilter,
  hasActiveFilters,
  clearFilters,
  marketsToSource,
  marketsLoading,
  marketsError,
  isEditorOpen,
  editingEntry,
  createKind,
  openCreateModal,
  openEditModal,
  closeEditor,
  isSaving,
  saveError,
  saveEntry,
  busyEntryId,
  deleteEntry,
  togglingEntryId,
  toggleStatus,
  uploadingEntryId,
  uploadError,
  uploadDocument,
  openDocument,
  isSendOpen,
  sendEntry,
  openSendModal,
  closeSendModal,
  recipients,
  recipientsLoading,
  recipientsError,
  isSending,
  sendError,
  sendNotice,
  sendSubject,
  sendDocuments,
  sendDocumentsLoading,
  sendDocumentsError,
  confirmSend,
  testMode,
  testBuyerEmail,
  testAgentEmail,
  isTestOpen,
  testEntry,
  testRecipient,
  setTestRecipient,
  openTestModal,
  closeTestModal,
  isSendingTest,
  testError,
  testNotice,
  testSubject,
  confirmTestSend,
  contracts,
}: UseMarketingResult) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadRef = useRef<MarketingEntry | null>(null);

  const triggerUpload = (entry: MarketingEntry) => {
    pendingUploadRef.current = entry;
    fileInputRef.current?.click();
  };

  // Shared by the desktop table row and the mobile entry card so both
  // surfaces stay in lockstep (Contracts/Send test/Send/Upload/Edit/
  // Pause-Activate/Delete).
  const renderEntryActions = (entry: MarketingEntry) => (
    <div class="inline-flex flex-wrap items-center justify-end gap-1">
      {entry.kind === 'agent_offer' && (
        <Button
          size="xs"
          variant="primary"
          outline
          onClick={() => contracts.openContractsModal(entry)}
          data-testid="marketing-contracts-open"
        >
          Contracts
        </Button>
      )}
      <Button
        size="xs"
        variant="secondary"
        outline
        onClick={() => openTestModal(entry)}
        disabled={!entry.has_document}
        data-testid="marketing-send-test"
      >
        Send test
      </Button>
      <Button
        size="xs"
        onClick={() => openSendModal(entry)}
        disabled={!entry.has_document || testMode}
        title={testMode ? 'Test mode is on — use Send test' : undefined}
      >
        Send
      </Button>
      <Button
        size="xs"
        variant="ghost"
        loading={uploadingEntryId === entry.id}
        onClick={() => triggerUpload(entry)}
      >
        Upload
      </Button>
      <Button size="xs" variant="ghost" onClick={() => openEditModal(entry)}>
        Edit
      </Button>
      <Button
        size="xs"
        variant="ghost"
        loading={togglingEntryId === entry.id}
        onClick={() => toggleStatus(entry)}
      >
        {entry.status === 'active' ? 'Pause' : 'Activate'}
      </Button>
      <Button
        size="xs"
        variant="error"
        outline
        loading={busyEntryId === entry.id}
        onClick={() => deleteEntry(entry)}
      >
        Delete
      </Button>
    </div>
  );

  return (
    <div class="space-y-6">
      <PageHeader
        title="Marketing"
        subtitle="Broadcast fliers to buyers and dispatch offers to agents."
        actions={
          <>
            <Button variant="secondary" outline onClick={() => openCreateModal('agent_offer')}>
              New Agent Offer
            </Button>
            <Button onClick={() => openCreateModal('buyer_broadcast')}>New Buyer Broadcast</Button>
          </>
        }
      />

      {error && <Alert variant="error">{error}</Alert>}
      {uploadError && <Alert variant="error">{uploadError}</Alert>}
      {sendNotice && <Alert variant="success">{sendNotice}</Alert>}
      {/* The test modal closes on success, so surface its notice on the page. */}
      {testNotice && <Alert variant="success" testId="marketing-test-notice">{testNotice}</Alert>}

      {testMode && (
        <Alert variant="info" testId="marketing-test-mode-banner">
          <strong>Test mode is ON</strong> — real sends are disabled. Use{' '}
          <strong>Send test</strong> to email a single address; it never reaches real buyers or
          agents.
        </Alert>
      )}

      {/* ── Markets to source ────────────────────────────────────────── */}
      {/* Mobile drops this panel entirely: the stacked coverage cards made
          Marketing Entries take several screens of scrolling to reach. */}
      <Card class="hidden lg:block">
        <CardBody>
          <CardTitle>Markets to Source</CardTitle>
          <p class="text-sm text-base-content/50 mb-3">
            Every active buyer-broadcast market, with how many buyers already cover it.
            Low or zero coverage means it is time to farm that market for buyers.
          </p>
          {marketsError && <Alert variant="error">{marketsError}</Alert>}
          {marketsLoading ? (
            <LoadingBlock height="h-24" size="md" />
          ) : marketsToSource.length === 0 ? (
            <p class="text-base-content/50 py-4">
              No active buyer broadcasts yet — create one to start sourcing buyers.
            </p>
          ) : (
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {marketsToSource.map((m) => (
                <div key={`${m.market_city}-${m.market_state}`} class="rounded-box border border-base-300 p-3">
                  <div class="flex items-center justify-between">
                    <span class="font-semibold">
                      {m.market_city ? `${m.market_city}, ${m.market_state}` : `All of ${m.market_state}`}
                    </span>
                    {m.buyer_count === 0 ? (
                      <Badge variant="error" size="sm">Need buyers</Badge>
                    ) : (
                      <Badge variant="success" size="sm">{m.buyer_count} buyer(s)</Badge>
                    )}
                  </div>
                  <p class="text-xs text-base-content/60 mt-1">
                    {m.entry_count} active deal(s) in this market
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* ── Entry worklist ───────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <div class="flex items-center justify-between">
            <CardTitle>Marketing Entries</CardTitle>
            <span class="text-sm text-base-content/50">{total} entry(ies)</span>
          </div>

          <div class="flex flex-wrap items-center gap-2 my-3">
            <div class="relative w-full max-w-sm">
              <TextInput
                type="text"
                placeholder="🔍 Search by title, market, address, or agent..."
                value={search}
                onInput={(e: any) => setSearch(e.currentTarget.value)}
                data-testid="marketing-search-input"
              />
            </div>
            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Type:</span>
              <select
                class="select select-bordered select-sm"
                value={kindFilter}
                onChange={(e: any) => setKindFilter(e.currentTarget.value as MarketingKindFilter)}
              >
                <option value="all">All Types</option>
                {MARKETING_KINDS.map((k) => (
                  <option key={k} value={k}>{KIND_LABEL[k]}</option>
                ))}
              </select>
            </label>
            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Status:</span>
              <select
                class="select select-bordered select-sm"
                value={statusFilter}
                onChange={(e: any) => setStatusFilter(e.currentTarget.value as MarketingStatusFilter)}
              >
                <option value="all">All Statuses</option>
                {MARKETING_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            {hasActiveFilters && (
              <Button size="sm" variant="ghost" onClick={clearFilters}>
                Clear
              </Button>
            )}
          </div>

          <DataTable
            framed={false}
            className="hidden lg:table min-w-[860px]"
            head={
              <>
                <th>Type</th>
                <th>Property / Agent</th>
                <th>Market</th>
                <th>Offer</th>
                <th>Coverage</th>
                <th>PDF</th>
                <th>Status</th>
                <th></th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={8} />
            ) : entries.length === 0 ? (
              <TableEmptyRow colSpan={8} message="No marketing entries yet — create a buyer broadcast or agent offer." />
            ) : (
              entries.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <Badge variant={entry.kind === 'buyer_broadcast' ? 'info' : 'secondary'} size="sm">
                      {KIND_LABEL[entry.kind]}
                    </Badge>
                  </td>
                  <td class="max-w-72">
                    <div class="font-semibold truncate" title={entry.title ?? ''}>
                      {entry.title || '—'}
                    </div>
                    {entry.kind === 'agent_offer' && (
                      <div class="text-xs text-base-content/60 truncate">
                          {entry.agent_name || 'No agent'}
                          {usableAgentEmail(entry.agent_email)
                            ? ` · ${usableAgentEmail(entry.agent_email)}`
                            : ' · Email not provided'}
                      </div>
                    )}
                  </td>
                  <td class="whitespace-nowrap">{marketLabel(entry)}</td>
                  <td class="whitespace-nowrap">{entry.offer_type || '—'}</td>
                  <td class="whitespace-nowrap">
                    {entry.kind === 'buyer_broadcast' ? (
                      <Badge variant={entry.buyer_count ? 'info' : 'warning'} size="sm">
                        {entry.buyer_count ?? 0} buyer(s)
                      </Badge>
                    ) : (
                      <span class="text-base-content/50">—</span>
                    )}
                  </td>
                  <td class="whitespace-nowrap">
                    {entry.has_document ? (
                      <Button size="xs" variant="ghost" onClick={() => openDocument(entry)}>
                        View PDF
                      </Button>
                    ) : (
                      <span class="text-base-content/50 text-xs">none</span>
                    )}
                  </td>
                  <td>
                    <Badge variant={STATUS_BADGE[entry.status] ?? 'neutral'} size="sm">
                      {entry.status}
                    </Badge>
                  </td>
                  <td class="text-right whitespace-nowrap">{renderEntryActions(entry)}</td>
                </tr>
              ))
            )}
          </DataTable>

          {/* Mobile worklist: an 8-column, 860px-min table is unusable on a
              phone, so entries become stacked cards with the same actions. */}
          <div class="lg:hidden space-y-3" data-testid="marketing-entry-cards">
            {isLoading ? (
              <LoadingBlock height="h-24" size="md" />
            ) : entries.length === 0 ? (
              <EmptyState>No marketing entries yet — create a buyer broadcast or agent offer.</EmptyState>
            ) : (
              entries.map((entry) => (
                <div
                  key={entry.id}
                  class="rounded-box border border-base-300 p-3 space-y-3"
                  data-testid={`marketing-entry-card-${entry.id}`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <Badge variant={entry.kind === 'buyer_broadcast' ? 'info' : 'secondary'} size="sm">
                          {KIND_LABEL[entry.kind]}
                        </Badge>
                        <Badge variant={STATUS_BADGE[entry.status] ?? 'neutral'} size="sm">
                          {entry.status}
                        </Badge>
                      </div>
                      <div class="font-semibold mt-1 break-words">{entry.title || '—'}</div>
                      {entry.kind === 'agent_offer' && (
                        <div class="text-xs text-base-content/60 break-words">
                        {entry.agent_name || 'No agent'}
                        {usableAgentEmail(entry.agent_email)
                          ? ` · ${usableAgentEmail(entry.agent_email)}`
                          : ' · Email not provided'}
                        </div>
                      )}
                    </div>
                    {entry.has_document && (
                      <Button size="xs" variant="ghost" onClick={() => openDocument(entry)}>
                        View PDF
                      </Button>
                    )}
                  </div>

                  <div class="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <div class="text-xs text-base-content/50">Market</div>
                      <div class="break-words">{marketLabel(entry)}</div>
                    </div>
                    <div>
                      <div class="text-xs text-base-content/50">Offer</div>
                      <div class="break-words">{entry.offer_type || '—'}</div>
                    </div>
                    <div>
                      <div class="text-xs text-base-content/50">Coverage</div>
                      {entry.kind === 'buyer_broadcast' ? (
                        <Badge variant={entry.buyer_count ? 'info' : 'warning'} size="sm">
                          {entry.buyer_count ?? 0} buyer(s)
                        </Badge>
                      ) : (
                        <span class="text-base-content/50">—</span>
                      )}
                    </div>
                  </div>

                  {renderEntryActions(entry)}
                </div>
              ))
            )}
          </div>

          <div class="mt-4 flex justify-end">
            <Pagination page={page} totalPages={pages} onPageChange={goToPage} />
          </div>
        </CardBody>
      </Card>

      {/* Hidden file input shared by every row's Upload action. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        class="hidden"
        data-testid="marketing-file-input"
        onChange={(e: any) => {
          const file: File | undefined = e.currentTarget.files?.[0];
          const entry = pendingUploadRef.current;
          pendingUploadRef.current = null;
          e.currentTarget.value = '';
          if (file && entry) void uploadDocument(entry, file);
        }}
      />

      {/* ── Editor modal (multi-step wizard) ─────────────────────────── */}
      <Modal
        open={isEditorOpen}
        onClose={closeEditor}
        title={editingEntry ? `Edit: ${editingEntry.title || KIND_LABEL[editingEntry.kind]}` : 'New Marketing Entry'}
        maxWidth="2xl"
        lockClose={isSaving}
      >
        <MarketingWizard
          key={editingEntry?.id ?? `new-${createKind}`}
          entry={editingEntry}
          defaultKind={createKind}
          isSaving={isSaving}
          saveError={saveError}
          onSave={saveEntry}
          onClose={closeEditor}
        />
      </Modal>

      {/* ── Send modal ───────────────────────────────────────────────── */}
      <SendModal
        entry={sendEntry}
        isOpen={isSendOpen}
        recipients={recipients}
        recipientsLoading={recipientsLoading}
        recipientsError={recipientsError}
        isSending={isSending}
        sendError={sendError}
        sendNotice={sendNotice}
        subject={sendSubject}
        documents={sendDocuments}
        documentsLoading={sendDocumentsLoading}
        documentsError={sendDocumentsError}
        onConfirm={confirmSend}
        onClose={closeSendModal}
      />

      {/* ── Agent-offer contract generator (generate/preview/revert) ─── */}
      <MarketingContractsModal {...contracts} />

      {/* ── Test send modal (single address; never real recipients) ──── */}
      <Modal
        open={isTestOpen}
        onClose={closeTestModal}
        title="Send test email"
        maxWidth="lg"
        lockClose={isSendingTest}
        testId="marketing-test-modal"
      >
        {testError && <Alert variant="error">{testError}</Alert>}
        {testNotice && <Alert variant="success">{testNotice}</Alert>}
        <p class="text-sm text-base-content/70 mb-2">
          Sends this {testEntry?.kind === 'agent_offer' ? 'offer' : 'flier'} to <strong>one</strong>{' '}
          address only — the real {testEntry?.kind === 'agent_offer' ? 'agent' : 'buyer list'} is
          never contacted.
        </p>
        <p class="text-xs text-base-content/60 mb-3">
          Subject: <code>{testSubject}</code>
        </p>
        <FormField
          label="Send test to"
          hint={
            testEntry?.kind === 'agent_offer'
              ? testAgentEmail
                ? `Default test agent: ${testAgentEmail}`
                : 'Your test agent email.'
              : testBuyerEmail
                ? `Default test buyer: ${testBuyerEmail}`
                : 'Your test buyer email.'
          }
        >
          <TextInput
            type="email"
            value={testRecipient}
            onInput={(e: any) => setTestRecipient(e.currentTarget.value)}
            placeholder="you@example.com"
            data-testid="marketing-test-recipient"
          />
        </FormField>
        <div class="modal-action">
          <Button variant="ghost" onClick={closeTestModal} disabled={isSendingTest}>
            Cancel
          </Button>
          <Button
            loading={isSendingTest}
            onClick={confirmTestSend}
            data-testid="marketing-test-send"
          >
            Send test
          </Button>
        </div>
      </Modal>
    </div>
  );
}
