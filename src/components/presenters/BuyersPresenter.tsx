/**
 * frontend/src/components/presenters/BuyersPresenter.tsx
 *
 * Presenter for the ADMIN Buyers page (/admin/buyers). Pure UI — every prop
 * comes from hooks/useBuyers.ts.
 *
 * Sections: the buyer table (with markets and source badges) + the
 * create/edit editor modal, and the buyer blast history table — the approval
 * queue where an admin approves or cancels the blast queued by a signed
 * contract (nothing is emailed automatically).
 */

import { useState } from 'preact/hooks';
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
  TextInput,
} from '../ui';
import { SmsBatchComposer } from '../common/SmsBatchComposer';
import { FacebookIcon } from '../common/FacebookIcon';
import { BuyerDetailsModal } from './BuyerDetailsModal';
import type { Buyer, BuyerPayload } from '../../lib/types';
import {
  BUYER_SOURCES,
  BUYER_TYPES,
  buyerSourceLabel,
  type BuyerSourceFilter,
  type BuyerTypeFilter,
  type UseBuyersResult,
} from '../../hooks/useBuyers';
import { formatBuyerMarket, formatDateTime } from '../../lib/format';

/** US state display list for the market picker (backend validates 2-letter
 *  uppercase states; the markets API may not cover every state). */
const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

// Source badge variants for the (non-Facebook) source cells.
const SOURCE_BADGE_VARIANT: Record<Buyer['source'], 'success' | 'primary' | 'neutral'> = {
  manual: 'neutral',
  public_form: 'success',
  dialer: 'primary',
  facebook: 'neutral',
};

// Defensive XSS guard for the Facebook profile href (only http(s) links).
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

interface MarketRowState {
  city: string;
  state: string;
  entireState: boolean;
}

interface BuyerFormProps {
  buyer: Buyer | null;
  isSaving: boolean;
  saveError: string | null;
  onSave: (payload: BuyerPayload) => Promise<void>;
  onClose: () => void;
}

function BuyerForm({ buyer, isSaving, saveError, onSave, onClose }: BuyerFormProps) {
  const [fullName, setFullName] = useState(buyer?.full_name ?? '');
  const [phone, setPhone] = useState(buyer?.phone ?? '');
  const [email, setEmail] = useState(buyer?.email ?? '');
  const [buyerType, setBuyerType] = useState<'buyer' | 'developer'>(
    buyer?.buyer_type ?? 'buyer',
  );
  const [isNationwide, setIsNationwide] = useState(buyer?.is_nationwide ?? false);
  const [facebookUrl, setFacebookUrl] = useState(buyer?.facebook_url ?? '');
  const [markets, setMarkets] = useState<MarketRowState[]>(
    buyer && buyer.markets.length > 0
      ? buyer.markets.map((m) => ({
          city: m.city ?? '',
          state: m.state,
          entireState: !m.city,
        }))
      : [{ city: '', state: 'TN', entireState: false }],
  );
  const [formError, setFormError] = useState<string | null>(null);

  const updateMarket = (index: number, patch: Partial<MarketRowState>) => {
    setMarkets((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const addMarket = () => {
    setMarkets((prev) => [...prev, { city: '', state: 'TN', entireState: false }]);
  };

  const removeMarket = (index: number) => {
    setMarkets((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    const cleanMarkets = markets
      .filter((m) => m.state.trim())
      .map((m) => ({
        city: m.entireState ? null : (m.city.trim() || null),
        state: m.state.trim().toUpperCase(),
      }));
    if (!fullName.trim() || !phone.trim()) {
      setFormError('Name and phone are required.');
      return;
    }
    // A nationwide buyer covers every market, so markets are not required (and
    // are cleared) while the checkbox is on.
    if (!isNationwide && cleanMarkets.length === 0) {
      setFormError('Add at least one market, or mark the buyer as Nationwide.');
      return;
    }
    setFormError(null);
    await onSave({
      full_name: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      buyer_type: buyerType,
      is_nationwide: isNationwide,
      markets: isNationwide ? [] : cleanMarkets,
      facebook_url: facebookUrl.trim() || null,
    });
  };

  return (
    <form onSubmit={handleSubmit} class="space-y-3">
      {saveError && <Alert variant="error">{saveError}</Alert>}
      {formError && <Alert variant="error">{formError}</Alert>}

      <FormField label="Full name">
        <TextInput value={fullName} onInput={(e: any) => setFullName(e.target.value)} placeholder="John Buyer" required />
      </FormField>

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Phone">
          <TextInput value={phone} onInput={(e: any) => setPhone(e.target.value)} placeholder="(615) 555-0123" required />
        </FormField>
        <FormField label="Email" hint="Optional">
          <TextInput type="email" value={email} onInput={(e: any) => setEmail(e.target.value)} placeholder="buyer@example.com" />
        </FormField>
      </div>

      <FormField label="Buyer type">
        <SelectInput value={buyerType} onChange={(e: any) => setBuyerType(e.target.value)}>
          <option value="buyer">Buyer</option>
          <option value="developer">Developer</option>
        </SelectInput>
      </FormField>

      <FormField
        label="Facebook URL"
        hint="Optional — a buyer with a profile link is tagged as a Facebook source."
      >
        <TextInput
          type="url"
          value={facebookUrl}
          onInput={(e: any) => setFacebookUrl(e.target.value)}
          placeholder="https://facebook.com/john.buyer"
          data-testid="buyer-facebook-url-input"
        />
      </FormField>

      <label class="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          class="checkbox checkbox-sm"
          checked={isNationwide}
          onChange={(e: any) => setIsNationwide(e.target.checked)}
        />
        Nationwide — receives every blast regardless of market
      </label>

      <FormField
        label="Markets"
        hint={
          isNationwide
            ? 'Nationwide buyers cover every market; the picker is disabled.'
            : "A buyer can have multiple markets; 'Entire state' covers every city in it."
        }
      >
        <div class="space-y-2">
          {markets.map((market, index) => (
            <div key={index} class="grid grid-cols-[1fr_6rem_auto] gap-2 items-center">
              <TextInput
                value={market.city}
                disabled={isNationwide || market.entireState}
                onInput={(e: any) => updateMarket(index, { city: e.target.value })}
                placeholder={market.entireState ? 'Entire state' : 'City (e.g. Nashville)'}
              />
              <SelectInput
                value={market.state}
                disabled={isNationwide}
                onChange={(e: any) => updateMarket(index, { state: e.target.value })}
              >
                {US_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </SelectInput>
              <div class="flex items-center gap-1">
                <label class="flex items-center gap-1 text-xs text-base-content/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={market.entireState}
                    disabled={isNationwide}
                    onChange={(e: any) => updateMarket(index, { entireState: e.target.checked })}
                    class="checkbox checkbox-xs"
                  />
                  All
                </label>
                {markets.length > 1 && (
                  <Button size="xs" variant="ghost" disabled={isNationwide} onClick={() => removeMarket(index)}>
                    ✕
                  </Button>
                )}
              </div>
            </div>
          ))}
          <Button size="sm" variant="secondary" outline disabled={isNationwide} onClick={addMarket}>
            + Add Market
          </Button>
        </div>
      </FormField>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" loading={isSaving}>
          {buyer ? 'Save Changes' : 'Add Buyer'}
        </Button>
      </div>
    </form>
  );
}

const BLAST_STATUS_BADGE: Record<string, 'info' | 'success' | 'error' | 'warning' | 'neutral'> = {
  awaiting_approval: 'warning',
  pending: 'info',
  in_progress: 'info',
  completed: 'success',
  failed: 'error',
  cancelled: 'neutral',
};

export function BuyersPresenter({
  buyers,
  total,
  page,
  pages,
  isLoading,
  error,
  goToPage,
  search,
  setSearch,
  typeFilter,
  setTypeFilter,
  sourceFilter,
  setSourceFilter,
  marketFilter,
  setMarketFilter,
  hasActiveFilters,
  clearFilters,
  isDetailsOpen,
  detailsBuyer,
  openDetailsModal,
  closeDetailsModal,
  editFromDetails,
  isEditorOpen,
  editingBuyer,
  openCreateModal,
  openEditModal,
  closeEditor,
  isSaving,
  saveError,
  saveBuyer,
  busyBuyerId,
  deleteBuyer,
  blasts,
  blastPage,
  blastPages,
  blastLoading,
  blastError,
  goToBlastPage,
  resendBlast,
  resendingBlastId,
  approveBlast,
  approvingBlastId,
  cancelBlast,
  cancellingBlastId,
  blastNotice,
  blastActionError,
  marketsError,
  markets,
  isBatchTextOpen,
  setIsBatchTextOpen,
  batchTextSending,
  batchTextError,
  onBatchText,
}: UseBuyersResult) {
  return (
    <div class="space-y-6">
      <PageHeader
        title="Buyers"
        actions={
          <>
            <Button variant="primary" outline onClick={() => setIsBatchTextOpen(true)} data-testid="batch-text-buyers-button">
              💬 Batch Text Buyers
            </Button>
            <Button onClick={openCreateModal}>
              Add Buyer
            </Button>
          </>
        }
      />

      {error && <Alert variant="error">{error}</Alert>}

      {/* ── Buyers table ─────────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <div class="flex items-center justify-between">
            <CardTitle>Buyer List</CardTitle>
            <span class="text-sm text-base-content/50">{total} buyer(s)</span>
          </div>

          {/* Search + filters (server-side; mirrors the agents page) */}
          <div class="flex flex-wrap items-center gap-2 my-3">
            <div class="relative w-full max-w-sm">
              <TextInput
                type="text"
                placeholder="🔍 Search by name, phone, or email..."
                value={search}
                onInput={(e: any) => setSearch(e.currentTarget.value)}
                data-testid="buyer-search-input"
              />
            </div>

            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Type:</span>
              <select
                class="select select-bordered select-sm"
                value={typeFilter}
                onChange={(e: any) => setTypeFilter(e.currentTarget.value as BuyerTypeFilter)}
                data-testid="buyer-type-filter"
              >
                <option value="all">All Types</option>
                {BUYER_TYPES.map((t) => (
                  <option key={t} value={t}>{t === 'developer' ? 'Developer' : 'Buyer'}</option>
                ))}
              </select>
            </label>

            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Source:</span>
              <select
                class="select select-bordered select-sm"
                value={sourceFilter}
                onChange={(e: any) => setSourceFilter(e.currentTarget.value as BuyerSourceFilter)}
                data-testid="buyer-source-filter"
              >
                <option value="all">All Sources</option>
                {BUYER_SOURCES.map((s) => (
                  <option key={s} value={s}>{buyerSourceLabel(s)}</option>
                ))}
              </select>
            </label>

            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Market:</span>
              <select
                class="select select-bordered select-sm min-w-40"
                value={marketFilter ?? ''}
                onChange={(e: any) => setMarketFilter(e.currentTarget.value || null)}
                data-testid="buyer-market-filter"
              >
                <option value="">All Markets</option>
                {[...markets]
                  .sort((a, b) => a.city.localeCompare(b.city))
                  .map((m) => (
                    <option key={m.id} value={`${m.city}, ${m.state}`}>
                      {m.city}, {m.state}
                    </option>
                  ))}
              </select>
            </label>

            {hasActiveFilters && (
              <Button size="sm" variant="ghost" onClick={clearFilters} data-testid="buyer-clear-filters">
                Clear
              </Button>
            )}
          </div>

          <DataTable
            framed={false}
            className="min-w-[640px]"
            head={
              <>
                <th>Name</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Markets</th>
                <th>Source</th>
                <th></th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={6} />
            ) : buyers.length === 0 ? (
              <TableEmptyRow colSpan={6} message="No buyers yet — add one or share the signup form on the main website." />
            ) : (
              buyers.map((buyer) => (
                <tr key={buyer.id}>
                  <td class="font-semibold whitespace-nowrap">{buyer.full_name}</td>
                  <td class="whitespace-nowrap">{buyer.phone}</td>
                  <td class="whitespace-nowrap">{buyer.email || '—'}</td>
                  <td>
                    {buyer.is_nationwide ? (
                      <Badge variant="warning" size="sm">Nationwide</Badge>
                    ) : (
                      <div class="flex flex-wrap gap-1">
                        {buyer.markets.map((market) => (
                          <Badge key={market.id} variant="info" size="sm">
                            {formatBuyerMarket(market)}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </td>
                  <td class="whitespace-nowrap">
                    {buyer.source === 'facebook' && buyer.facebook_url && isHttpUrl(buyer.facebook_url) ? (
                      <a
                        href={buyer.facebook_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open Facebook profile in a new tab"
                        class="inline-flex items-center gap-1 text-info hover:underline"
                        data-testid="buyer-facebook-link"
                      >
                        <FacebookIcon size={16} />
                        <span class="text-xs">Facebook ↗</span>
                      </a>
                    ) : (
                      <Badge variant={SOURCE_BADGE_VARIANT[buyer.source] ?? 'neutral'} size="sm">
                        {buyerSourceLabel(buyer.source)}
                      </Badge>
                    )}
                  </td>
                  <td class="text-right space-x-2 whitespace-nowrap">
                    <Button size="xs" variant="ghost" onClick={() => openDetailsModal(buyer)} data-testid="buyer-details-button">
                      Details
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => openEditModal(buyer)}>
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="error"
                      outline
                      loading={busyBuyerId === buyer.id}
                      onClick={() => deleteBuyer(buyer)}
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

      {/* ── Blast history ────────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <CardTitle>Buyer Blast History</CardTitle>
          <p class="text-sm text-base-content/50 mb-3">
            A signed contract queues its market's buyers here and waits for
            approval — nothing is emailed automatically. Approve to send, or
            cancel to dismiss the queued blast.
          </p>

          {blastNotice && <Alert variant="info">{blastNotice}</Alert>}
          {blastError && <Alert variant="error">{blastError}</Alert>}
          {blastActionError && <Alert variant="error">{blastActionError}</Alert>}
          {marketsError && (
            <Alert variant="warning">
              Market data unavailable ({marketsError}) — states still work for new buyers.
            </Alert>
          )}

          <DataTable
            framed={false}
            className="min-w-[760px]"
            head={
              <>
                <th>Lead</th>
                <th>Status</th>
                <th>Recipients</th>
                <th>Sent</th>
                <th>Started</th>
                <th>Finished</th>
                <th></th>
              </>
            }
          >
            {blastLoading ? (
              <TableLoadingRow colSpan={7} />
            ) : blasts.length === 0 ? (
              <TableEmptyRow colSpan={7} message="No blasts yet — a signed contract queues a blast here for approval." />
            ) : (
              blasts.map((blast) => (
                <tr key={blast.id}>
                  <td class="max-w-64 truncate" title={blast.lead_address ?? ''}>
                    {blast.lead_address ?? blast.lead_id ?? '—'}
                  </td>
                  <td>
                    <Badge variant={BLAST_STATUS_BADGE[blast.status] ?? 'neutral'} size="sm">
                      {blast.status === 'awaiting_approval' ? 'awaiting approval' : blast.status}
                    </Badge>
                  </td>
                  <td>
                    {blast.recipient_count}
                    {blast.status === 'awaiting_approval' && blast.recipient_count === 0 && (
                      <span class="ml-2 text-xs text-warning whitespace-nowrap">
                        no buyers matched
                      </span>
                    )}
                  </td>
                  <td>{blast.sent_count}</td>
                  <td class="whitespace-nowrap">{blast.started_at ? formatDateTime(blast.started_at) : '—'}</td>
                  <td class="whitespace-nowrap">{blast.completed_at ? formatDateTime(blast.completed_at) : '—'}</td>
                  <td class="text-right">
                    <div class="flex justify-end gap-2">
                      {blast.status === 'awaiting_approval' && (
                        <>
                          <Button
                            size="xs"
                            variant="success"
                            loading={approvingBlastId === blast.id}
                            disabled={blast.recipient_count === 0}
                            title={
                              blast.recipient_count === 0
                                ? 'No buyers match this market — add buyer markets before sending.'
                                : 'Approve and email the signed contract to the matched buyers.'
                            }
                            onClick={() => approveBlast(blast)}
                          >
                            Approve &amp; Send
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            outline
                            loading={cancellingBlastId === blast.id}
                            onClick={() => cancelBlast(blast)}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                      {blast.lead_id
                        && blast.status !== 'awaiting_approval'
                        && blast.status !== 'pending'
                        && blast.status !== 'in_progress' && (
                        <Button
                          size="xs"
                          variant="secondary"
                          outline
                          loading={resendingBlastId === blast.id}
                          title="Queue a fresh blast for this lead; it will wait for approval."
                          onClick={() => resendBlast(blast)}
                        >
                          Requeue
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </DataTable>

          <div class="mt-4 flex justify-end">
            <Pagination page={blastPage} totalPages={blastPages} onPageChange={goToBlastPage} />
          </div>
        </CardBody>
      </Card>

      {/* ── Details modal ────────────────────────────────────────────── */}
      <BuyerDetailsModal
        isOpen={isDetailsOpen}
        buyer={detailsBuyer}
        onClose={closeDetailsModal}
        onEdit={editFromDetails}
      />

      {/* ── Editor modal ─────────────────────────────────────────────── */}
      <Modal
        open={isEditorOpen}
        onClose={closeEditor}
        title={editingBuyer ? `Edit: ${editingBuyer.full_name}` : 'Add Buyer'}
        lockClose={isSaving}
      >
        {/* Key remounts the form per buyer so edit prefill stays simple. */}
        <BuyerForm
          key={editingBuyer?.id ?? 'new'}
          buyer={editingBuyer}
          isSaving={isSaving}
          saveError={saveError}
          onSave={saveBuyer}
          onClose={closeEditor}
        />
      </Modal>

      {/* ── Batch text buyers modal ─────────────────────────────────── */}
      <SmsBatchComposer
        open={isBatchTextOpen}
        onClose={() => setIsBatchTextOpen(false)}
        busy={batchTextSending}
        error={batchTextError}
        prefill={{ audience: 'buyer', templateKey: 'buyer_deal' }}
        onSend={onBatchText}
      />
    </div>
  );
}
