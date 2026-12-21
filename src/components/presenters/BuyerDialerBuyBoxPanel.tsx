/**
 * frontend/src/components/presenters/BuyerDialerBuyBoxPanel.tsx
 *
 * Compact buy box surface for the buyer power dialer (Task 1.2). Callers see
 * the investor's existing buy boxes at a glance (each independent), toggle
 * active/inactive, and quick-add a new box with essential criteria only
 * (name, strategy, market, price range, property types, renovation severity).
 * Optional details are available in the collapsible form section and can be
 * completed later in the investor profile.
 */

import { useState } from 'preact/hooks';
import {
  buyBoxCoverageScopeLabel,
  buyBoxMarketLabel,
  buyBoxPropertyTypeLabel,
  buyBoxRenovationSeverityLabel,
  buyerInvestmentStrategyLabel,
} from '../../hooks/useBuyers';
import {
  buyBoxPayloadFromDraft,
  emptyBuyBoxDraft,
  validateBuyBoxDraft,
  type BuyBoxFormDraft,
} from '../../lib/buyBoxForm';
import { formatPrice } from '../../lib/format';
import type {
  BuyerBuyBox,
  BuyerBuyBoxPayload,
} from '../../lib/types';
import { Alert, Badge, Button } from '../ui';
import { BuyerBuyBoxForm } from './BuyerBuyBoxForm';

export interface BuyerDialerBuyBoxPanelProps {
  buyBoxes: BuyerBuyBox[];
  loading: boolean;
  error: string | null;
  isSaving: boolean;
  actionError: string | null;
  onClearActionError: () => void;
  onCreate: (payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  onDeactivate: (boxId: string) => Promise<BuyerBuyBox>;
  onReactivate: (boxId: string) => Promise<BuyerBuyBox>;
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

function compactPriceRange(box: BuyerBuyBox): string | null {
  const { min_acquisition_price: min, max_acquisition_price: max } = box;
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${formatPrice(min)} - ${formatPrice(max)}`;
  if (min !== null) return `From ${formatPrice(min)}`;
  return `Up to ${formatPrice(max as number)}`;
}

export function BuyerDialerBuyBoxPanel({
  buyBoxes,
  loading,
  error,
  isSaving,
  actionError,
  onClearActionError,
  onCreate,
  onDeactivate,
  onReactivate,
}: BuyerDialerBuyBoxPanelProps) {
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [draft, setDraft] = useState<BuyBoxFormDraft>(() => emptyBuyBoxDraft());
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openableBoxes = buyBoxes.filter((box) => !box.is_archived);

  const openQuickAdd = () => {
    onClearActionError();
    setDraft(emptyBuyBoxDraft());
    setFormError(null);
    setNotice(null);
    setQuickAddOpen(true);
  };

  const closeQuickAdd = () => {
    if (isSaving) return;
    setQuickAddOpen(false);
    setFormError(null);
  };

  const handleCreate = async () => {
    if (isSaving) return;
    const validationError = validateBuyBoxDraft(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    try {
      await onCreate(buyBoxPayloadFromDraft(draft));
      setNotice(`Buy box "${draft.name.trim()}" added.`);
      setQuickAddOpen(false);
      setDraft(emptyBuyBoxDraft());
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to add the buy box.'));
    }
  };

  const handleToggle = async (box: BuyerBuyBox) => {
    onClearActionError();
    try {
      if (box.is_active) {
        await onDeactivate(box.id);
        setNotice(`"${box.name}" deactivated.`);
      } else {
        await onReactivate(box.id);
        setNotice(`"${box.name}" reactivated.`);
      }
    } catch {
      // actionError banner from the hook shows the problem detail.
    }
  };

  return (
    <div class="card bg-base-100 border border-base-300" data-testid="buyer-dialer-buy-boxes">
      <div class="card-body p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-semibold text-base">Buy boxes</h3>
            <p class="text-xs text-base-content/60">
              Each box is independent. Capture the essentials now; finish optional details in the
              investor profile later.
            </p>
          </div>
          {!quickAddOpen && (
            <Button
              variant="primary"
              outline
              size="xs"
              onClick={openQuickAdd}
              disabled={loading}
              testId="dialer-buy-box-open-quick-add"
            >
              + Quick add buy box
            </Button>
          )}
        </div>

        {notice && (
          <Alert variant="success" className="text-sm" testId="dialer-buy-box-notice">
            {notice}
          </Alert>
        )}
        {actionError && (
          <Alert variant="error" className="text-sm" testId="dialer-buy-box-action-error">
            {actionError}
          </Alert>
        )}
        {error && (
          <Alert variant="error" className="text-sm" testId="dialer-buy-box-list-error">
            {error}
          </Alert>
        )}

        {loading ? (
          <div class="flex items-center gap-2 text-sm text-base-content/60">
            <span class="loading loading-spinner loading-sm"></span>
            Loading buy boxes...
          </div>
        ) : openableBoxes.length === 0 ? (
          <p class="text-sm text-base-content/60" data-testid="dialer-buy-boxes-empty">
            No buy boxes captured yet. Use quick add to capture the first strategy.
          </p>
        ) : (
          <ul class="space-y-2">
            {openableBoxes.map((box) => {
              const markets = box.preferred_markets.map((m) => buyBoxMarketLabel(m)).join('; ');
              const price = compactPriceRange(box);
              const reno = box.renovation_severities
                .map((s) => buyBoxRenovationSeverityLabel(s))
                .join(', ');
              const types = box.property_types
                .map((t) => buyBoxPropertyTypeLabel(t))
                .join(', ');
              return (
                <li
                  class="border border-base-300 rounded-box p-2.5 space-y-1"
                  key={box.id}
                  data-testid={`dialer-buy-box-${box.id}`}
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-medium text-sm">{box.name}</span>
                      {box.is_active ? (
                        <Badge variant="success" size="xs">Active</Badge>
                      ) : (
                        <Badge variant="neutral" size="xs">Inactive</Badge>
                      )}
                      <Badge variant="outline" size="xs">
                        {box.investment_strategy
                          ? buyerInvestmentStrategyLabel(box.investment_strategy)
                          : 'Unspecified strategy'}
                      </Badge>
                      {box.coverage_scope !== 'local' && (
                        <Badge variant="outline" size="xs">
                          {buyBoxCoverageScopeLabel(box.coverage_scope)}
                        </Badge>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => handleToggle(box)}
                      disabled={isSaving}
                      testId={`dialer-buy-box-toggle-${box.id}`}
                    >
                      {box.is_active ? 'Deactivate' : 'Reactivate'}
                    </Button>
                  </div>
                  <p class="text-xs text-base-content/70">
                    {[
                      markets || 'Markets unspecified',
                      price ?? 'Price unspecified',
                      reno ? `Renovation: ${reno}` : 'Renovation unspecified',
                      types ? `Types: ${types}` : null,
                    ]
                      .filter(Boolean)
                      .join(' | ')}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {quickAddOpen && (
          <div
            class="border-t border-base-300 pt-3 space-y-3"
            data-testid="dialer-buy-box-quick-add-form"
          >
            <div class="flex items-center justify-between">
              <h4 class="font-semibold text-sm">Quick add buy box</h4>
              <Button variant="ghost" size="xs" onClick={closeQuickAdd} disabled={isSaving}>
                Close
              </Button>
            </div>
            {formError && (
              <Alert variant="error" className="text-sm" testId="dialer-buy-box-form-error">
                {formError}
              </Alert>
            )}
            <div class="max-h-[50vh] overflow-y-auto pr-1">
              <BuyerBuyBoxForm
                draft={draft}
                onChange={setDraft}
                disabled={isSaving}
                compact
                idPrefix="dialer-buy-box"
              />
            </div>
            <div class="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={closeQuickAdd} disabled={isSaving}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={isSaving}
                onClick={handleCreate}
                testId="dialer-buy-box-save"
              >
                Add buy box
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
