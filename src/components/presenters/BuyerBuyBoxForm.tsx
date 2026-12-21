/**
 * frontend/src/components/presenters/BuyerBuyBoxForm.tsx
 *
 * Pure controlled form fields for one structured investment buy box
 * (Task 1.2), shared by the full investor-profile editor and the compact
 * buyer-dialer quick-add form.
 *
 * Progressive disclosure: essential criteria (name, strategy, coverage,
 * preferred markets, price range, property types, renovation severity) are
 * always visible; everything else lives in native <details> disclosure panels
 * so callers can save quickly and complete optional details later. Empty
 * inputs map to NULL / [] (unspecified) in lib/buyBoxForm.ts.
 */

import {
  BUY_BOX_COVERAGE_SCOPES,
  BUY_BOX_CRITERIA,
  BUY_BOX_OCCUPANCY_PREFERENCES,
  BUY_BOX_PROPERTY_TYPES,
  BUY_BOX_RENOVATION_SEVERITIES,
  BUYER_FUNDING_METHODS,
  BUYER_INVESTMENT_STRATEGIES,
  buyBoxCoverageScopeLabel,
  buyBoxCriterionLabel,
  buyBoxOccupancyPreferenceLabel,
  buyBoxPropertyTypeLabel,
  buyBoxRenovationSeverityLabel,
  buyerFundingMethodLabel,
  buyerInvestmentStrategyLabel,
} from '../../hooks/useBuyers';
import type { BuyBoxFormDraft } from '../../lib/buyBoxForm';
import type {
  BuyBoxCriterion,
  BuyBoxCoverageScope,
  BuyBoxOccupancyPreference,
  BuyBoxPropertyType,
  BuyBoxRenovationSeverity,
  BuyerFundingMethod,
} from '../../lib/types';
import {
  Button,
  FormField,
  SelectInput,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';

export interface BuyerBuyBoxFormProps {
  draft: BuyBoxFormDraft;
  onChange: (updater: (draft: BuyBoxFormDraft) => BuyBoxFormDraft) => void;
  disabled?: boolean;
  /** Compact dialer variant: essentials + a small optional-details panel. */
  compact?: boolean;
  idPrefix?: string;
  nameError?: string;
}

function toggleInList<T extends string>(items: T[], value: T, allowed: readonly T[]): T[] {
  const next = items.includes(value)
    ? items.filter((item) => item !== value)
    : [...items, value];
  return allowed.filter((item) => next.includes(item));
}

export function BuyerBuyBoxForm({
  draft,
  onChange,
  disabled = false,
  compact = false,
  idPrefix = 'buy-box',
  nameError,
}: BuyerBuyBoxFormProps) {
  const setField = <K extends keyof BuyBoxFormDraft>(
    field: K,
    value: BuyBoxFormDraft[K],
  ) => {
    onChange((current) => ({ ...current, [field]: value }));
  };

  const updateMarket = (index: number, patch: Partial<BuyBoxFormDraft['preferred_markets'][number]>) => {
    onChange((current) => ({
      ...current,
      preferred_markets: current.preferred_markets.map((market, idx) =>
        idx === index ? { ...market, ...patch } : market,
      ),
    }));
  };

  const addMarket = () => {
    onChange((current) => ({
      ...current,
      preferred_markets: [...current.preferred_markets, { city: '', state: '' }],
    }));
  };

  const removeMarket = (index: number) => {
    onChange((current) => ({
      ...current,
      preferred_markets: current.preferred_markets.filter((_, idx) => idx !== index),
    }));
  };

  const numberInput = (
    field:
      | 'min_acquisition_price'
      | 'max_acquisition_price'
      | 'min_arv'
      | 'max_arv'
      | 'max_renovation_budget'
      | 'max_percent_of_arv'
      | 'min_projected_profit'
      | 'min_bedrooms'
      | 'max_bedrooms'
      | 'min_bathrooms'
      | 'max_bathrooms'
      | 'min_square_feet'
      | 'max_square_feet'
      | 'min_year_built'
      | 'max_year_built'
      | 'min_lot_size_sqft'
      | 'max_lot_size_sqft',
    placeholder: string,
    step?: string,
  ) => (
    <TextInput
      id={`${idPrefix}-${field}`}
      type="number"
      min={0}
      step={step}
      inputMode="decimal"
      placeholder={placeholder}
      value={draft[field]}
      disabled={disabled}
      onInput={(e) =>
        setField(field, (e.currentTarget as HTMLInputElement).value)
      }
    />
  );

  const marketRows = draft.preferred_markets;

  return (
    <div class="space-y-5" data-testid="buy-box-form">
      {/* ── Essential criteria (always visible) ─────────────────────────── */}
      <section class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField
            label="Buy box name"
            error={nameError}
            hint="e.g. Nashville Fix & Flip"
          >
            <TextInput
              id={`${idPrefix}-name`}
              type="text"
              placeholder="Nashville Fix & Flip"
              value={draft.name}
              disabled={disabled}
              error={Boolean(nameError)}
              onInput={(e) =>
                setField('name', (e.currentTarget as HTMLInputElement).value)
              }
            />
          </FormField>
          <FormField label="Investment strategy">
            <SelectInput
              id={`${idPrefix}-strategy`}
              value={draft.investment_strategy}
              disabled={disabled}
              onChange={(e) =>
                setField(
                  'investment_strategy',
                  (e.currentTarget as HTMLSelectElement).value,
                )
              }
            >
              <option value="">Unspecified</option>
              {BUYER_INVESTMENT_STRATEGIES.map((strategy) => (
                <option key={strategy} value={strategy}>
                  {buyerInvestmentStrategyLabel(strategy)}
                </option>
              ))}
            </SelectInput>
          </FormField>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField
            label="Coverage"
            hint={
              draft.coverage_scope === 'nationwide'
                ? 'Nationwide buys anywhere; excluded ZIP codes still apply.'
                : draft.coverage_scope === 'statewide'
                  ? 'Covers every city in the states listed below.'
                  : 'Specific cities and/or ZIPs and counties.'
            }
          >
            <SelectInput
              id={`${idPrefix}-coverage`}
              value={draft.coverage_scope}
              disabled={disabled}
              onChange={(e) =>
                setField(
                  'coverage_scope',
                  (e.currentTarget as HTMLSelectElement).value as BuyBoxCoverageScope,
                )
              }
            >
              {BUY_BOX_COVERAGE_SCOPES.map((scope) => (
                <option key={scope} value={scope}>
                  {buyBoxCoverageScopeLabel(scope)}
                </option>
              ))}
            </SelectInput>
          </FormField>
          <div class="grid grid-cols-2 gap-3">
            <FormField label="Min acquisition price ($)">
              {numberInput('min_acquisition_price', '150000', '1000')}
            </FormField>
            <FormField label="Max acquisition price ($)">
              {numberInput('max_acquisition_price', '300000', '1000')}
            </FormField>
          </div>
        </div>

        {/* Preferred markets */}
        <div class="space-y-2" data-testid="buy-box-markets">
          <div class="flex items-center justify-between">
            <span class="label-text font-semibold">Preferred markets</span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              onClick={addMarket}
            >
              + Add market
            </Button>
          </div>
          {marketRows.length === 0 ? (
            <p class="text-xs text-base-content/60">
              No markets specified (unspecified geography).
            </p>
          ) : (
            <div class="space-y-2">
              {marketRows.map((market, index) => (
                <div class="flex items-center gap-2" key={`market-${index}`}>
                  <TextInput
                    type="text"
                    placeholder="City (leave blank for entire state)"
                    aria-label={`Preferred market ${index + 1} city`}
                    value={market.city}
                    disabled={disabled}
                    onInput={(e) =>
                      updateMarket(index, {
                        city: (e.currentTarget as HTMLInputElement).value,
                      })
                    }
                  />
                  <TextInput
                    type="text"
                    placeholder="ST"
                    aria-label={`Preferred market ${index + 1} state`}
                    class="w-20 uppercase"
                    maxLength={2}
                    value={market.state}
                    disabled={disabled}
                    onInput={(e) =>
                      updateMarket(index, {
                        state: (e.currentTarget as HTMLInputElement).value.toUpperCase(),
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={disabled}
                    onClick={() => removeMarket(index)}
                    aria-label={`Remove preferred market ${index + 1}`}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
          {draft.coverage_scope === 'statewide' && (
            <p class="text-xs text-base-content/60">
              Statewide: add the state(s) to cover (city can stay blank).
            </p>
          )}
        </div>

        {/* Property types */}
        <fieldset class="space-y-1">
          <legend class="label-text font-semibold">Property types</legend>
          <p class="text-xs text-base-content/60">
            Leave all unchecked for unspecified (any property type).
          </p>
          <div
            class={
              compact
                ? 'grid grid-cols-2 gap-x-3 gap-y-1'
                : 'grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1'
            }
            data-testid="buy-box-property-types"
          >
            {BUY_BOX_PROPERTY_TYPES.map((type: BuyBoxPropertyType) => (
              <label class="label cursor-pointer justify-start gap-2 py-0.5" key={type}>
                <input
                  type="checkbox"
                  class="checkbox checkbox-sm checkbox-primary"
                  checked={draft.property_types.includes(type)}
                  disabled={disabled}
                  onChange={() =>
                    setField(
                      'property_types',
                      toggleInList(draft.property_types, type, BUY_BOX_PROPERTY_TYPES),
                    )
                  }
                />
                <span class="label-text text-sm">{buyBoxPropertyTypeLabel(type)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Renovation severity */}
        <fieldset class="space-y-1">
          <legend class="label-text font-semibold">Acceptable renovation severity</legend>
          <p class="text-xs text-base-content/60">
            Leave all unchecked for unspecified (any renovation level).
          </p>
          <div
            class="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1"
            data-testid="buy-box-renovation-severities"
          >
            {BUY_BOX_RENOVATION_SEVERITIES.map((severity: BuyBoxRenovationSeverity) => (
              <label class="label cursor-pointer justify-start gap-2 py-0.5" key={severity}>
                <input
                  type="checkbox"
                  class="checkbox checkbox-sm checkbox-primary"
                  checked={draft.renovation_severities.includes(severity)}
                  disabled={disabled}
                  onChange={() =>
                    setField(
                      'renovation_severities',
                      toggleInList(
                        draft.renovation_severities,
                        severity,
                        BUY_BOX_RENOVATION_SEVERITIES,
                      ),
                    )
                  }
                />
                <span class="label-text text-sm">
                  {buyBoxRenovationSeverityLabel(severity)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      {/* ── Optional details (progressive disclosure) ───────────────────── */}
      <details
        class="collapse collapse-arrow border border-base-300 rounded-box"
        data-testid={compact ? 'buy-box-compact-details' : 'buy-box-more-details'}
      >
        <summary class="collapse-title text-sm font-semibold py-2 min-h-0">
          {compact
            ? 'Add more details (optional)'
            : 'More details (optional - add later)'}
        </summary>
        <div class="collapse-content space-y-4 pt-2">
          <div class="grid grid-cols-2 gap-3">
            <FormField label="Min ARV ($)">{numberInput('min_arv', '250000', '1000')}</FormField>
            <FormField label="Max ARV ($)">{numberInput('max_arv', '450000', '1000')}</FormField>
            <FormField label="Max renovation budget ($)">
              {numberInput('max_renovation_budget', '75000', '1000')}
            </FormField>
            <FormField
              label="Max % of ARV"
              hint="Optional, greater than 0 and at most 100"
            >
              {numberInput('max_percent_of_arv', '75', '0.5')}
            </FormField>
          </div>
          {!compact && (
            <div class="grid grid-cols-2 gap-3">
              <FormField label="Min projected profit ($)">
                {numberInput('min_projected_profit', '35000', '1000')}
              </FormField>
            </div>
          )}
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <FormField label="Min bedrooms">{numberInput('min_bedrooms', '2')}</FormField>
            <FormField label="Max bedrooms">{numberInput('max_bedrooms', '5')}</FormField>
            <FormField label="Min bathrooms">{numberInput('min_bathrooms', '1.5', '0.5')}</FormField>
            <FormField label="Max bathrooms">{numberInput('max_bathrooms', '3.5', '0.5')}</FormField>
          </div>
          {!compact && (
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <FormField label="Min square feet">
                {numberInput('min_square_feet', '900', '50')}
              </FormField>
              <FormField label="Max square feet">
                {numberInput('max_square_feet', '2800', '50')}
              </FormField>
              <FormField label="Min year built">{numberInput('min_year_built', '1950')}</FormField>
              <FormField label="Max year built">{numberInput('max_year_built', '2010')}</FormField>
              <FormField label="Min lot size (sq ft)">
                {numberInput('min_lot_size_sqft', '4000', '100')}
              </FormField>
              <FormField label="Max lot size (sq ft)">
                {numberInput('max_lot_size_sqft', '20000', '100')}
              </FormField>
            </div>
          )}
          {!compact && (
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <fieldset class="space-y-1">
                <legend class="label-text font-semibold">Occupancy preferences</legend>
                <div class="flex flex-wrap gap-x-4 gap-y-1">
                  {BUY_BOX_OCCUPANCY_PREFERENCES.map(
                    (pref: BuyBoxOccupancyPreference) => (
                      <label class="label cursor-pointer justify-start gap-2 py-0.5" key={pref}>
                        <input
                          type="checkbox"
                          class="checkbox checkbox-sm checkbox-primary"
                          checked={draft.occupancy_preferences.includes(pref)}
                          disabled={disabled}
                          onChange={() =>
                            setField(
                              'occupancy_preferences',
                              toggleInList(
                                draft.occupancy_preferences,
                                pref,
                                BUY_BOX_OCCUPANCY_PREFERENCES,
                              ),
                            )
                          }
                        />
                        <span class="label-text text-sm">
                          {buyBoxOccupancyPreferenceLabel(pref)}
                        </span>
                      </label>
                    ),
                  )}
                </div>
              </fieldset>
              <fieldset class="space-y-1">
                <legend class="label-text font-semibold">Funding preferences</legend>
                <div class="flex flex-wrap gap-x-4 gap-y-1">
                  {BUYER_FUNDING_METHODS.map((method: BuyerFundingMethod) => (
                    <label class="label cursor-pointer justify-start gap-2 py-0.5" key={method}>
                      <input
                        type="checkbox"
                        class="checkbox checkbox-sm checkbox-primary"
                        checked={draft.funding_preferences.includes(method)}
                        disabled={disabled}
                        onChange={() =>
                          setField(
                            'funding_preferences',
                            toggleInList(
                              draft.funding_preferences,
                              method,
                              BUYER_FUNDING_METHODS,
                            ),
                          )
                        }
                      />
                      <span class="label-text text-sm">{buyerFundingMethodLabel(method)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Last confirmed date">
              <TextInput
                id={`${idPrefix}-last-confirmed`}
                type="date"
                value={draft.last_confirmed_date}
                disabled={disabled}
                onInput={(e) =>
                  setField(
                    'last_confirmed_date',
                    (e.currentTarget as HTMLInputElement).value,
                  )
                }
              />
            </FormField>
            <FormField label="Additional notes" className={compact ? 'sm:col-span-1' : 'sm:col-span-2'}>
              <TextArea
                id={`${idPrefix}-notes`}
                rows={2}
                placeholder="Anything else the investor wants noted about this buy box"
                value={draft.additional_notes}
                disabled={disabled}
                onInput={(e) =>
                  setField(
                    'additional_notes',
                    (e.currentTarget as HTMLTextAreaElement).value,
                  )
                }
              />
            </FormField>
          </div>
        </div>
      </details>

      {/* ── Advanced: ZIPs, counties, hard requirements, active flag ────── */}
      {!compact && (
        <details
          class="collapse collapse-arrow border border-base-300 rounded-box"
          data-testid="buy-box-advanced-details"
        >
          <summary class="collapse-title text-sm font-semibold py-2 min-h-0">
            Advanced: ZIPs, counties, hard requirements &amp; status
          </summary>
          <div class="collapse-content space-y-4 pt-2">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                label="Preferred ZIP codes"
                hint="Comma or space separated, 5 digits"
              >
                <TextInput
                  id={`${idPrefix}-preferred-zips`}
                  type="text"
                  placeholder="37201, 37203"
                  value={draft.preferred_zip_codes}
                  disabled={disabled}
                  onInput={(e) =>
                    setField(
                      'preferred_zip_codes',
                      (e.currentTarget as HTMLInputElement).value,
                    )
                  }
                />
              </FormField>
              <FormField
                label="Excluded ZIP codes"
                hint="Explicit exclusions are always hard requirements"
              >
                <TextInput
                  id={`${idPrefix}-excluded-zips`}
                  type="text"
                  placeholder="37299"
                  value={draft.excluded_zip_codes}
                  disabled={disabled}
                  onInput={(e) =>
                    setField(
                      'excluded_zip_codes',
                      (e.currentTarget as HTMLInputElement).value,
                    )
                  }
                />
              </FormField>
            </div>
            <FormField
              label="Counties"
              hint='One per line as "County, ST" (e.g. Davidson County, TN)'
            >
              <TextArea
                id={`${idPrefix}-counties`}
                rows={2}
                placeholder="Davidson County, TN"
                value={draft.counties}
                disabled={disabled}
                onInput={(e) =>
                  setField('counties', (e.currentTarget as HTMLTextAreaElement).value)
                }
              />
            </FormField>

            <fieldset class="space-y-1">
              <legend class="label-text font-semibold">Hard requirements vs. preferences</legend>
              <p class="text-xs text-base-content/60">
                Checked criteria cause automatic exclusion on mismatch. Any other
                specified criterion is a lower-priority preference. Excluded ZIPs are
                always hard exclusions.
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                {BUY_BOX_CRITERIA.map((criterion: BuyBoxCriterion) => (
                  <label
                    class="label cursor-pointer justify-start gap-2 py-0.5"
                    key={criterion}
                  >
                    <input
                      type="checkbox"
                      class="checkbox checkbox-sm checkbox-primary"
                      checked={draft.hard_requirements.includes(criterion)}
                      disabled={disabled}
                      onChange={() =>
                        setField(
                          'hard_requirements',
                          toggleInList(
                            draft.hard_requirements,
                            criterion,
                            BUY_BOX_CRITERIA,
                          ),
                        )
                      }
                    />
                    <span class="label-text text-sm">{buyBoxCriterionLabel(criterion)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <Toggle
              label="Active (included in active matching)"
              checked={draft.is_active}
              disabled={disabled}
              onChange={(checked) => setField('is_active', checked)}
              hint="Inactive boxes are kept but never matched. Archived boxes exclude themselves."
              size="sm"
              testId={`${idPrefix}-active-toggle`}
            />
          </div>
        </details>
      )}

      {compact && (
        <p class="text-xs text-base-content/60">
          ZIP codes, counties, occupancy/funding preferences and hard requirements can be
          completed later in the investor profile.
        </p>
      )}
    </div>
  );
}
