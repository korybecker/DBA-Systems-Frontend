/**
 * frontend/src/components/presenters/MarketingPresenter.tsx
 *
 * Presenter for the ADMIN Marketing page (/marketing). Pure UI — every prop
 * comes from hooks/useMarketing.ts (form-local input state follows the
 * BuyersPresenter pattern).
 *
 * Sections:
 *  - "Markets to Source" panel: the active broadcast markets with buyer
 *    coverage, so the operator knows which markets to farm for buyers.
 *  - The marketing-entry worklist (buyer broadcasts + agent offers) with
 *    kind/status/search filters.
 *  - The create/edit editor modal (property/agent pickers, market, offer type,
 *    free-form params, PDF upload).
 *  - The send modal (bulk/selected buyer flier, or single agent offer).
 */

import { useRef, useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextArea,
  TextInput,
} from '../ui';
import type {
  MarketingEntry,
  MarketingEntryKind,
  MarketingEntryPayload,
  MarketingOfferType,
  MarketingRecipient,
} from '../../lib/types';
import {
  MARKETING_KINDS,
  MARKETING_STATUSES,
  type MarketingKindFilter,
  type MarketingStatusFilter,
  type UseMarketingResult,
} from '../../hooks/useMarketing';
import { useAgentSearch } from '../../hooks/useAgentSearch';
import { useLeadSearch } from '../../hooks/useLeadSearch';
import { formatDateTime } from '../../lib/format';

const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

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
// Editor form (local input state; onSave comes from the hook)
// ─────────────────────────────────────────────────────────────────────────────

interface MarketingFormProps {
  entry: MarketingEntry | null;
  defaultKind: MarketingEntryKind;
  isSaving: boolean;
  saveError: string | null;
  onSave: (payload: MarketingEntryPayload, editingId: string | null) => Promise<void>;
  onClose: () => void;
}

function MarketingForm({ entry, defaultKind, isSaving, saveError, onSave, onClose }: MarketingFormProps) {
  const [kind, setKind] = useState<MarketingEntryKind>(entry?.kind ?? defaultKind);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [marketCity, setMarketCity] = useState(entry?.market_city ?? '');
  const [marketState, setMarketState] = useState(entry?.market_state ?? '');
  const [offerType, setOfferType] = useState<MarketingOfferType | ''>(
    (entry?.offer_type as MarketingOfferType) ?? '',
  );
  const [paramsText, setParamsText] = useState(
    entry?.params ? JSON.stringify(entry.params, null, 2) : '',
  );
  const [status, setStatus] = useState(entry?.status ?? 'active');
  const [leadId, setLeadId] = useState(entry?.lead_id ?? '');
  const [leadLabel, setLeadLabel] = useState(entry?.lead_address ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  const leadSearch = useLeadSearch();
  const agentSearch = useAgentSearch();

  const agentId = agentSearch.selectedAgent?.id ?? entry?.agent_id ?? null;

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (kind === 'agent_offer' && !agentId) {
      setFormError('An agent offer requires an agent.');
      return;
    }
    let parsedParams: Record<string, unknown> | null = null;
    if (paramsText.trim()) {
      try {
        const parsed = JSON.parse(paramsText);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          setFormError('Params must be a JSON object.');
          return;
        }
        parsedParams = parsed as Record<string, unknown>;
      } catch {
        setFormError('Params is not valid JSON.');
        return;
      }
    }
    setFormError(null);
    await onSave(
      {
        kind,
        title: title.trim() || null,
        lead_id: leadId || null,
        agent_id: kind === 'agent_offer' ? agentId : null,
        market_city: marketCity.trim() || null,
        market_state: marketState || null,
        offer_type: kind === 'agent_offer' ? (offerType || null) : null,
        params: parsedParams,
        status,
      },
      entry?.id ?? null,
    );
  };

  return (
    <form onSubmit={handleSubmit} class="space-y-3">
      {saveError && <Alert variant="error">{saveError}</Alert>}
      {formError && <Alert variant="error">{formError}</Alert>}

      {!entry && (
        <FormField label="Type">
          <SelectInput
            value={kind}
            onChange={(e: any) => setKind(e.target.value as MarketingEntryKind)}
            data-testid="marketing-kind-select"
          >
            {MARKETING_KINDS.map((k) => (
              <option key={k} value={k}>{KIND_LABEL[k]}</option>
            ))}
          </SelectInput>
        </FormField>
      )}

      <FormField label="Title" hint="Optional — defaults to the property address or agent name.">
        <TextInput value={title} onInput={(e: any) => setTitle(e.target.value)} placeholder="e.g. 2106 Courtney Ave" />
      </FormField>

      {/* Lead / property picker */}
      <FormField label="Property (lead)" hint={leadLabel ? `Selected: ${leadLabel}` : 'Optional — links the flier/offer to a listing.'}>
        <div class="relative">
          <TextInput
            value={leadSearch.leadSearch}
            onInput={(e: any) => {
              leadSearch.setLeadSearch(e.target.value);
              setLeadId('');
            }}
            onFocus={() => leadSearch.setShowLeadDropdown(leadSearch.leadResults.length > 0)}
            placeholder="Search leads by address or owner..."
            data-testid="marketing-lead-search"
          />
          {leadSearch.showLeadDropdown && (
            <ul class="absolute z-20 mt-1 w-full max-h-56 overflow-auto rounded-box border border-base-300 bg-base-100 shadow-lg">
              {leadSearch.leadResults.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    class="block w-full px-3 py-2 text-left text-sm hover:bg-base-200"
                    onClick={() => {
                      setLeadId(l.id);
                      setLeadLabel(l.address);
                      leadSearch.setLeadSearch(l.address);
                      leadSearch.setShowLeadDropdown(false);
                    }}
                  >
                    <span class="font-semibold">{l.address}</span>
                    {l.owner_name && <span class="text-base-content/60"> · {l.owner_name}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </FormField>

      {kind === 'agent_offer' && (
        <>
          <FormField
            label="Agent"
            hint={agentSearch.selectedAgent ? `Selected: ${agentSearch.selectedAgent.full_name}` : 'Required for an agent offer.'}
          >
            <div class="relative">
              <TextInput
                value={agentSearch.agentSearch}
                onInput={(e: any) => {
                  agentSearch.setAgentSearch(e.target.value);
                  agentSearch.selectAgent(null);
                }}
                onFocus={() => agentSearch.setShowAgentDropdown(agentSearch.agentResults.length > 0)}
                placeholder="Search agents by name..."
                data-testid="marketing-agent-search"
              />
              {agentSearch.showAgentDropdown && (
                <ul class="absolute z-20 mt-1 w-full max-h-56 overflow-auto rounded-box border border-base-300 bg-base-100 shadow-lg">
                  {agentSearch.agentResults.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        class="block w-full px-3 py-2 text-left text-sm hover:bg-base-200"
                        onClick={() => agentSearch.selectAgent(a)}
                      >
                        <span class="font-semibold">{a.full_name}</span>
                        <span class="text-base-content/60"> · {a.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </FormField>

          <FormField label="Offer type">
            <SelectInput
              value={offerType}
              onChange={(e: any) => setOfferType(e.target.value as MarketingOfferType | '')}
            >
              <option value="">— select —</option>
              <option value="Cash">Cash</option>
              <option value="Subject-To">Subject-To</option>
              <option value="Seller Finance">Seller Finance</option>
            </SelectInput>
          </FormField>
        </>
      )}

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Market city" hint="Free-form — need not be in the catalog.">
          <TextInput value={marketCity} onInput={(e: any) => setMarketCity(e.target.value)} placeholder="Nashville" />
        </FormField>
        <FormField label="Market state" hint="Leave blank for a state-wide market.">
          <SelectInput value={marketState} onChange={(e: any) => setMarketState(e.target.value)}>
            <option value="">— none —</option>
            {US_STATES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </SelectInput>
        </FormField>
      </div>

      <FormField label="Status">
        <SelectInput value={status} onChange={(e: any) => setStatus(e.target.value)}>
          {MARKETING_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </SelectInput>
      </FormField>

      <FormField
        label="Parameters (JSON)"
        hint="Optional — forward-compatible offer/flier parameters (price, terms, etc.)."
      >
        <TextArea
          rows={3}
          value={paramsText}
          onInput={(e: any) => setParamsText(e.target.value)}
          placeholder='{ "price": 525000, "emd": 5000 }'
          data-testid="marketing-params-input"
        />
      </FormField>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" loading={isSaving}>
          {entry ? 'Save Changes' : 'Create Entry'}
        </Button>
      </div>
    </form>
  );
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
  onConfirm: (buyerIds: string[] | null) => Promise<void>;
  onClose: () => void;
}

function SendModal({
  entry,
  isOpen,
  recipients,
  recipientsLoading,
  recipientsError,
  isSending,
  sendError,
  sendNotice,
  onConfirm,
  onClose,
}: SendModalProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  if (!entry) return null;

  const isAgent = entry.kind === 'agent_offer';
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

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
            Offer for <strong>{entry.title || entry.lead_address}</strong> will be emailed to{' '}
            <strong>{entry.agent_name || entry.agent_id}</strong>
            {entry.agent_email ? ` <${entry.agent_email}>` : ''} with subject{' '}
            <code>Offer: {(entry.title || entry.lead_address || 'Property').split(',')[0]}</code>.
          </>
        ) : (
          <>
            Flier for <strong>{entry.title || entry.lead_address || 'the property'}</strong> will be
            emailed with subject <code>Buyer/Developer Opportunity</code>.
          </>
        )}
      </p>

      {!entry.has_document && (
        <Alert variant="warning">Upload a PDF for this entry before sending.</Alert>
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
              <div class="text-center py-6">
                <span class="loading loading-spinner loading-md"></span>
              </div>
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
            disabled={!entry.has_document}
            onClick={() => onConfirm(null)}
            data-testid="marketing-send-agent"
          >
            Send Offer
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
  confirmSend,
}: UseMarketingResult) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadRef = useRef<MarketingEntry | null>(null);

  const triggerUpload = (entry: MarketingEntry) => {
    pendingUploadRef.current = entry;
    fileInputRef.current?.click();
  };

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

      {/* ── Markets to source ────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <CardTitle>Markets to Source</CardTitle>
          <p class="text-sm text-base-content/50 mb-3">
            Every active buyer-broadcast market, with how many buyers already cover it.
            Low or zero coverage means it is time to farm that market for buyers.
          </p>
          {marketsError && <Alert variant="error">{marketsError}</Alert>}
          {marketsLoading ? (
            <div class="text-center py-6">
              <span class="loading loading-spinner loading-md"></span>
            </div>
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
            className="min-w-[860px]"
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
                        {entry.agent_name || 'No agent'}{entry.agent_email ? ` · ${entry.agent_email}` : ''}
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
                  <td class="text-right space-x-1 whitespace-nowrap">
                    <Button
                      size="xs"
                      onClick={() => openSendModal(entry)}
                      disabled={!entry.has_document}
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
                  </td>
                </tr>
              ))
            )}
          </DataTable>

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

      {/* ── Editor modal ─────────────────────────────────────────────── */}
      <Modal
        open={isEditorOpen}
        onClose={closeEditor}
        title={editingEntry ? `Edit: ${editingEntry.title || KIND_LABEL[editingEntry.kind]}` : 'New Marketing Entry'}
        maxWidth="2xl"
        lockClose={isSaving}
      >
        <MarketingForm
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
        onConfirm={confirmSend}
        onClose={closeSendModal}
      />
    </div>
  );
}
