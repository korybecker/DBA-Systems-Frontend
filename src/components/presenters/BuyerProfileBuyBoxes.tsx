/**
 * frontend/src/components/presenters/BuyerProfileBuyBoxes.tsx
 *
 * Full buy box management surface embedded in the investor profile
 * (Task 1.2). Lists each independent buy box as its own card (so criteria are
 * visibly never combined across boxes), supports create/edit via the
 * progressive-disclosure BuyerBuyBoxForm modal, duplicate (new inactive copy),
 * deactivate/reactivate, archive (historical access behind an explicit
 * toggle), auditable buy box activity, and the effective market attribution
 * summary where manual buy boxes take precedence over inferred data.
 */

import { useMemo, useState } from 'preact/hooks';
import {
  buyBoxCoverageScopeLabel,
  buyBoxCriterionLabel,
  buyBoxMarketLabel,
  buyBoxOccupancyPreferenceLabel,
  buyBoxPropertyTypeLabel,
  buyBoxRenovationSeverityLabel,
  buyerFundingMethodLabel,
  buyerInvestmentStrategyLabel,
} from '../../hooks/useBuyers';
import {
  buyBoxDraftFromBox,
  buyBoxPayloadFromDraft,
  emptyBuyBoxDraft,
  validateBuyBoxDraft,
  type BuyBoxFormDraft,
} from '../../lib/buyBoxForm';
import { formatDateTime, formatPrice } from '../../lib/format';
import type {
  BuyerBuyBox,
  BuyerBuyBoxHistoryEntry,
  BuyerBuyBoxPayload,
  BuyerMarketAttribution,
} from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  LoadingBlock,
  Modal,
} from '../ui';
import { BuyerBuyBoxForm } from './BuyerBuyBoxForm';

export interface BuyerProfileBuyBoxesProps {
  buyBoxes: BuyerBuyBox[];
  loading: boolean;
  error: string | null;
  isSaving: boolean;
  actionError: string | null;
  onClearActionError: () => void;
  onCreate: (payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  onUpdate: (boxId: string, payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  onDuplicate: (boxId: string, name?: string) => Promise<BuyerBuyBox>;
  onDeactivate: (boxId: string) => Promise<BuyerBuyBox>;
  onReactivate: (boxId: string) => Promise<BuyerBuyBox>;
  onArchive: (boxId: string) => Promise<BuyerBuyBox>;
  marketAttribution: BuyerMarketAttribution | null;
  marketAttributionLoading: boolean;
  history: BuyerBuyBoxHistoryEntry[];
  historyLoading: boolean;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON - fall through.
  }
  return err.message;
}

function formatRange(
  min: number | null,
  max: number | null,
  format: (value: number) => string,
): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${format(min)} - ${format(max)}`;
  if (min !== null) return `From ${format(min)}`;
  return `Up to ${format(max as number)}`;
}

function formatNumberRange(min: number | null, max: number | null, suffix = ''): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${min}${suffix} - ${max}${suffix}`;
  if (min !== null) return `Min ${min}${suffix}`;
  return `Max ${max}${suffix}`;
}

interface Fact {
  label: string;
  value: string;
}

function buyBoxFacts(box: BuyerBuyBox): Fact[] {
  const facts: Fact[] = [];
  if (box.preferred_markets.length > 0) {
    facts.push({
      label: 'Markets',
      value: box.preferred_markets.map((m) => buyBoxMarketLabel(m)).join('; '),
    });
  }
  if (box.preferred_zip_codes.length > 0) {
    facts.push({ label: 'Preferred ZIPs', value: box.preferred_zip_codes.join(', ') });
  }
  if (box.excluded_zip_codes.length > 0) {
    facts.push({ label: 'Excluded ZIPs', value: box.excluded_zip_codes.join(', ') });
  }
  if (box.counties.length > 0) {
    facts.push({
      label: 'Counties',
      value: box.counties.map((c) => `${c.county}, ${c.state}`).join('; '),
    });
  }
  const price = formatRange(box.min_acquisition_price, box.max_acquisition_price, formatPrice);
  if (price) facts.push({ label: 'Acquisition price', value: price });
  const arv = formatRange(box.min_arv, box.max_arv, formatPrice);
  if (arv) facts.push({ label: 'ARV', value: arv });
  if (box.max_renovation_budget !== null) {
    facts.push({
      label: 'Max renovation budget',
      value: formatPrice(box.max_renovation_budget),
    });
  }
  if (box.max_percent_of_arv !== null) {
    facts.push({ label: 'Max % of ARV', value: `${box.max_percent_of_arv}%` });
  }
  if (box.min_projected_profit !== null) {
    facts.push({
      label: 'Min projected profit',
      value: formatPrice(box.min_projected_profit),
    });
  }
  if (box.property_types.length > 0) {
    facts.push({
      label: 'Property types',
      value: box.property_types.map((t) => buyBoxPropertyTypeLabel(t)).join(', '),
    });
  }
  const beds = formatNumberRange(box.min_bedrooms, box.max_bedrooms);
  if (beds) facts.push({ label: 'Bedrooms', value: beds });
  const baths = formatNumberRange(box.min_bathrooms, box.max_bathrooms);
  if (baths) facts.push({ label: 'Bathrooms', value: baths });
  const sqft = formatNumberRange(box.min_square_feet, box.max_square_feet, ' sq ft');
  if (sqft) facts.push({ label: 'Square footage', value: sqft });
  const years = formatNumberRange(box.min_year_built, box.max_year_built);
  if (years) facts.push({ label: 'Year built', value: years });
  const lot = formatNumberRange(box.min_lot_size_sqft, box.max_lot_size_sqft, ' sq ft');
  if (lot) facts.push({ label: 'Lot size', value: lot });
  if (box.renovation_severities.length > 0) {
    facts.push({
      label: 'Renovation severity',
      value: box.renovation_severities
        .map((s) => buyBoxRenovationSeverityLabel(s))
        .join(', '),
    });
  }
  if (box.occupancy_preferences.length > 0) {
    facts.push({
      label: 'Occupancy',
      value: box.occupancy_preferences
        .map((o) => buyBoxOccupancyPreferenceLabel(o))
        .join(', '),
    });
  }
  if (box.funding_preferences.length > 0) {
    facts.push({
      label: 'Funding',
      value: box.funding_preferences.map((f) => buyerFundingMethodLabel(f)).join(', '),
    });
  }
  if (box.last_confirmed_date) {
    facts.push({ label: 'Last confirmed', value: box.last_confirmed_date });
  }
  if (box.additional_notes) {
    facts.push({ label: 'Notes', value: box.additional_notes });
  }
  return facts;
}

const ATTRIBUTION_SOURCE_LABELS: Record<string, string> = {
  manual_buy_box: 'Manual buy boxes (highest precedence)',
  confirmed_markets: 'Confirmed buyer markets',
  inferred_only: 'Inferred data only',
  unspecified: 'Unspecified',
};

export function BuyerProfileBuyBoxes({
  buyBoxes,
  loading,
  error,
  isSaving,
  actionError,
  onClearActionError,
  onCreate,
  onUpdate,
  onDuplicate,
  onDeactivate,
  onReactivate,
  onArchive,
  marketAttribution,
  marketAttributionLoading,
  history,
  historyLoading,
}: BuyerProfileBuyBoxesProps) {
  const [showArchived, setShowArchived] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingBox, setEditingBox] = useState<BuyerBuyBox | null>(null);
  const [draft, setDraft] = useState<BuyBoxFormDraft>(() => emptyBuyBoxDraft());
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const archivedCount = useMemo(
    () => buyBoxes.filter((box) => box.is_archived).length,
    [buyBoxes],
  );
  const visibleBoxes = useMemo(
    () => (showArchived ? buyBoxes : buyBoxes.filter((box) => !box.is_archived)),
    [buyBoxes, showArchived],
  );
  const boxNames = useMemo(
    () => new Map(buyBoxes.map((box) => [box.id, box.name])),
    [buyBoxes],
  );

  const openCreate = () => {
    onClearActionError();
    setEditingBox(null);
    setDraft(emptyBuyBoxDraft());
    setFormError(null);
    setNotice(null);
    setEditorOpen(true);
  };

  const openEdit = (box: BuyerBuyBox) => {
    if (box.is_archived) return;
    onClearActionError();
    setEditingBox(box);
    setDraft(buyBoxDraftFromBox(box));
    setFormError(null);
    setNotice(null);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (isSaving) return;
    setEditorOpen(false);
    setEditingBox(null);
    setFormError(null);
  };

  const handleSave = async () => {
    if (isSaving) return;
    const validationError = validateBuyBoxDraft(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    const payload = buyBoxPayloadFromDraft(draft);
    try {
      if (editingBox) {
        await onUpdate(editingBox.id, payload);
        setNotice(`Buy box "${draft.name.trim()}" updated.`);
      } else {
        await onCreate(payload);
        setNotice(`Buy box "${draft.name.trim()}" created.`);
      }
      setEditorOpen(false);
      setEditingBox(null);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to save the buy box.'));
    }
  };

  const handleDuplicate = async (box: BuyerBuyBox) => {
    onClearActionError();
    try {
      const copy = await onDuplicate(box.id);
      setNotice(`Duplicated "${box.name}" as "${copy.name}" (inactive). Edit and activate it when ready.`);
    } catch {
      // buyBoxActionError from the hook renders the problem detail.
    }
  };

  const handleDeactivate = async (box: BuyerBuyBox) => {
    onClearActionError();
    try {
      await onDeactivate(box.id);
      setNotice(`"${box.name}" deactivated.`);
    } catch {
      // hook error banner
    }
  };

  const handleReactivate = async (box: BuyerBuyBox) => {
    onClearActionError();
    try {
      await onReactivate(box.id);
      setNotice(`"${box.name}" reactivated.`);
    } catch {
      // hook error banner
    }
  };

  const handleArchive = async (box: BuyerBuyBox) => {
    if (
      !confirm(
        `Archive buy box "${box.name}"? Archived boxes stay in history but are excluded from active matching.`,
      )
    ) {
      return;
    }
    onClearActionError();
    try {
      await onArchive(box.id);
      setNotice(`"${box.name}" archived. It remains available under archived boxes.`);
    } catch {
      // hook error banner
    }
  };

  return (
    <div class="space-y-4" data-testid="buyer-profile-buy-boxes">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">Investment buy boxes</h2>
          <p class="text-sm text-base-content/60">
            Each buy box is independent: its strategy, geography, price band and
            renovation tolerance are matched on their own and never combined with
            another box's criteria.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={openCreate} disabled={loading}>
          + New buy box
        </Button>
      </div>

      {notice && (
        <Alert variant="success" className="text-sm" testId="buy-box-notice">
          {notice}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" className="text-sm" testId="buy-box-action-error">
          {actionError}
        </Alert>
      )}
      {error && (
        <Alert variant="error" className="text-sm" testId="buy-box-list-error">
          {error}
        </Alert>
      )}

      {loading ? (
        <LoadingBlock height="h-32" testId="buy-boxes-loading" />
      ) : visibleBoxes.length === 0 ? (
        <EmptyState testId="buy-boxes-empty">
          <p class="font-medium">
            {buyBoxes.length === 0 ? 'No buy boxes yet.' : 'No active or inactive buy boxes.'}
          </p>
          <p class="text-sm mt-1">
            Start with a name, strategy, market and price range - optional details can be
            completed later.
          </p>
          <Button variant="primary" size="sm" className="mt-3" onClick={openCreate}>
            + Add the first buy box
          </Button>
        </EmptyState>
      ) : (
        <div class="space-y-3">
          {visibleBoxes.map((box) => {
            const facts = buyBoxFacts(box);
            return (
              <div
                class="card bg-base-100 border border-base-300"
                key={box.id}
                data-testid={`buy-box-card-${box.id}`}
              >
                <div class="card-body p-4 space-y-3">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <h3 class="font-semibold text-base">{box.name}</h3>
                        {box.is_archived ? (
                          <Badge variant="warning" size="xs">Archived</Badge>
                        ) : box.is_active ? (
                          <Badge variant="success" size="xs">Active</Badge>
                        ) : (
                          <Badge variant="neutral" size="xs">Inactive</Badge>
                        )}
                        <Badge variant="outline" size="xs">
                          {box.investment_strategy
                            ? buyerInvestmentStrategyLabel(box.investment_strategy)
                            : 'Strategy unspecified'}
                        </Badge>
                        <Badge variant="outline" size="xs">
                          {buyBoxCoverageScopeLabel(box.coverage_scope)}
                        </Badge>
                      </div>
                      {box.is_archived && box.archived_at && (
                        <p class="text-xs text-base-content/60">
                          Archived {formatDateTime(box.archived_at)} - read-only historical record,
                          excluded from active matching. Duplicate it to create a new box.
                        </p>
                      )}
                    </div>
                    <div class="flex flex-wrap gap-1">
                      {!box.is_archived && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => openEdit(box)}
                          disabled={isSaving}
                          testId={`buy-box-edit-${box.id}`}
                        >
                          Edit
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => handleDuplicate(box)}
                        disabled={isSaving}
                        testId={`buy-box-duplicate-${box.id}`}
                      >
                        Duplicate
                      </Button>
                      {!box.is_archived && box.is_active && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => handleDeactivate(box)}
                          disabled={isSaving}
                          testId={`buy-box-deactivate-${box.id}`}
                        >
                          Deactivate
                        </Button>
                      )}
                      {!box.is_archived && !box.is_active && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => handleReactivate(box)}
                          disabled={isSaving}
                          testId={`buy-box-reactivate-${box.id}`}
                        >
                          Reactivate
                        </Button>
                      )}
                      {!box.is_archived && (
                        <Button
                          variant="error"
                          outline
                          size="xs"
                          onClick={() => handleArchive(box)}
                          disabled={isSaving}
                          testId={`buy-box-archive-${box.id}`}
                        >
                          Archive
                        </Button>
                      )}
                    </div>
                  </div>

                  {facts.length === 0 ? (
                    <p class="text-sm text-base-content/60">
                      All criteria unspecified - only the name is set so far.
                    </p>
                  ) : (
                    <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
                      {facts.map((fact) => (
                        <div class="flex gap-2" key={fact.label}>
                          <dt class="text-base-content/60 shrink-0">{fact.label}:</dt>
                          <dd class="break-words">{fact.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  <div class="space-y-1 text-xs">
                    {box.hard_requirements.length > 0 && (
                      <div class="flex flex-wrap items-center gap-1">
                        <span class="text-base-content/60">Hard requirements:</span>
                        {box.hard_requirements.map((criterion) => (
                          <Badge key={criterion} variant="error" size="xs">
                            {buyBoxCriterionLabel(criterion)}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {box.preference_criteria.length > 0 && (
                      <div class="flex flex-wrap items-center gap-1">
                        <span class="text-base-content/60">Preferences:</span>
                        {box.preference_criteria.map((criterion) => (
                          <Badge key={criterion} variant="ghost" size="xs">
                            {buyBoxCriterionLabel(criterion)}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {box.excluded_zip_codes.length > 0 && (
                      <p class="text-base-content/60">
                        Excluded ZIP codes are always hard exclusions.
                      </p>
                    )}
                  </div>

                  <div class="text-xs text-base-content/50 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Created {box.created_at ? formatDateTime(box.created_at) : 'unknown'}
                      {box.created_by_username ? ` by ${box.created_by_username}` : ''}
                    </span>
                    <span>
                      Updated {box.updated_at ? formatDateTime(box.updated_at) : 'unknown'}
                      {box.updated_by_username ? ` by ${box.updated_by_username}` : ''}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {archivedCount > 0 && (
        <label class="label cursor-pointer justify-start gap-2 py-0">
          <input
            type="checkbox"
            class="checkbox checkbox-sm"
            checked={showArchived}
            onChange={(e) => setShowArchived((e.currentTarget as HTMLInputElement).checked)}
            data-testid="buy-box-show-archived"
          />
          <span class="label-text text-sm">
            Show archived buy boxes ({archivedCount}) - historical access only, never matched
          </span>
        </label>
      )}

      {/* ── Effective market attribution ─────────────────────────────────── */}
      <div class="card bg-base-100 border border-base-300" data-testid="buy-box-market-attribution">
        <div class="card-body p-4 space-y-2">
          <h3 class="font-semibold">Effective market attribution</h3>
          {marketAttributionLoading ? (
            <LoadingBlock height="h-16" size="sm" />
          ) : marketAttribution ? (
            <>
              <div class="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="info" size="sm">
                  {ATTRIBUTION_SOURCE_LABELS[marketAttribution.source] ?? marketAttribution.source}
                </Badge>
                {marketAttribution.nationwide && (
                  <Badge variant="accent" size="sm">Nationwide</Badge>
                )}
                <span class="text-xs text-base-content/60">
                  Manually confirmed buy boxes take precedence over conflicting inferred data
                  without deleting existing attribution rows.
                </span>
              </div>
              {marketAttribution.markets.length > 0 ? (
                <div class="flex flex-wrap gap-1">
                  {marketAttribution.markets.map((market, index) => (
                    <Badge variant="outline" size="sm" key={`${market.state}-${market.city}-${index}`}>
                      {market.city ? `${market.city}, ${market.state}` : `${market.state} (statewide)`}
                      {market.buy_box_name ? ` - ${market.buy_box_name}` : ''}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p class="text-sm text-base-content/60">No effective markets specified.</p>
              )}
              {(marketAttribution.preferred_zip_codes.length > 0
                || marketAttribution.excluded_zip_codes.length > 0) && (
                <p class="text-xs text-base-content/70">
                  {marketAttribution.preferred_zip_codes.length > 0 && (
                    <>Preferred ZIPs: {marketAttribution.preferred_zip_codes.join(', ')}. </>
                  )}
                  {marketAttribution.excluded_zip_codes.length > 0 && (
                    <>Excluded ZIPs: {marketAttribution.excluded_zip_codes.join(', ')}.</>
                  )}
                </p>
              )}
              {marketAttribution.shadowed_inferred_markets.length > 0 && (
                <Alert variant="warning" className="text-xs" testId="buy-box-shadowed-inferred">
                  Inferred market data shadowed by manual buy boxes (preserved, not deleted):{' '}
                  {marketAttribution.shadowed_inferred_markets
                    .map((m) => `${m.city ? `${m.city}, ` : ''}${m.state} (${m.provenance ?? 'inferred'})`)
                    .join('; ')}
                </Alert>
              )}
            </>
          ) : (
            <p class="text-sm text-base-content/60">Market attribution unavailable.</p>
          )}
        </div>
      </div>

      {/* ── Auditable buy box activity ───────────────────────────────────── */}
      <div class="card bg-base-100 border border-base-300" data-testid="buy-box-activity">
        <div class="card-body p-4 space-y-2">
          <h3 class="font-semibold">Buy box activity</h3>
          {historyLoading ? (
            <LoadingBlock height="h-16" size="sm" />
          ) : history.length === 0 ? (
            <p class="text-sm text-base-content/60">No buy box changes recorded yet.</p>
          ) : (
            <ul class="space-y-3">
              {history.slice(0, 12).map((entry) => (
                <li class="text-sm border-b border-base-200 last:border-b-0 pb-2" key={entry.id}>
                  <div class="flex flex-wrap items-center gap-2">
                    <Badge variant="ghost" size="xs">{entry.action}</Badge>
                    {entry.buy_box_id && (
                      <span class="font-medium">
                        {boxNames.get(entry.buy_box_id) ?? 'Buy box'}
                      </span>
                    )}
                    <span class="text-base-content/70">{entry.summary}</span>
                  </div>
                  <div class="text-xs text-base-content/50 mt-0.5">
                    {entry.actor_display_name || entry.actor_username || 'Unknown operator'}
                    {' - '}
                    {formatDateTime(entry.created_at)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* ── Create / edit modal ──────────────────────────────────────────── */}
      <Modal
        open={editorOpen}
        onClose={closeEditor}
        title={editingBox ? `Edit buy box: ${editingBox.name}` : 'New buy box'}
        maxWidth="2xl"
        lockClose={isSaving}
        testId="buy-box-editor-modal"
        actions={
          <>
            <Button variant="ghost" onClick={closeEditor} disabled={isSaving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={isSaving}
              onClick={handleSave}
              testId="buy-box-save"
            >
              {editingBox ? 'Save buy box' : 'Create buy box'}
            </Button>
          </>
        }
      >
        <div class="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {editingBox && (
            <p class="text-xs text-base-content/60">
              Editing "{editingBox.name}". The buy box is independent from every other box; its
              criteria are never combined with another box.
            </p>
          )}
          {formError && (
            <Alert variant="error" className="text-sm" testId="buy-box-form-error">
              {formError}
            </Alert>
          )}
          <BuyerBuyBoxForm
            draft={draft}
            onChange={setDraft}
            disabled={isSaving}
            idPrefix="profile-buy-box"
          />
        </div>
      </Modal>
    </div>
  );
}
