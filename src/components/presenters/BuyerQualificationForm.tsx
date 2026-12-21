/**
 * frontend/src/components/presenters/BuyerQualificationForm.tsx
 *
 * Shared structured qualification form (Task 1.1). Used in two places:
 * - `compact` inside the buyer power dialer so an operator can qualify the
 *   investor during a call without losing call or queue state.
 * - `full` inside the buyer profile edit modal for all qualification fields.
 *
 * Verification is deliberately NOT selectable here: `verified` options are
 * disabled — establishing verified status requires the explicit authorized
 * Verify action (POST /api/buyers/{id}/verify).
 */

import {
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';
import {
  BUYER_CLOSING_TIMEFRAMES,
  BUYER_FUNDING_METHODS,
  BUYER_INVESTMENT_STRATEGIES,
  BUYER_PROOF_OF_FUNDS_STATUSES,
  BUYER_PURCHASE_FREQUENCIES,
  BUYER_PURCHASING_AVAILABILITIES,
  BUYER_QUALIFICATION_STATUSES,
  buyerClosingTimeframeLabel,
  buyerFundingMethodLabel,
  buyerInvestmentStrategyLabel,
  buyerProofOfFundsLabel,
  buyerPurchaseFrequencyLabel,
  buyerPurchasingAvailabilityLabel,
  buyerQualificationStatusLabel,
  buyerPurchasingAvailability,
  buyerQualificationStatus,
} from '../../hooks/useBuyers';
import type {
  Buyer,
  BuyerClosingTimeframe,
  BuyerFundingMethod,
  BuyerInvestmentStrategy,
  BuyerPayload,
  BuyerProofOfFundsStatus,
  BuyerPurchaseFrequency,
  BuyerPurchasingAvailability,
  BuyerQualificationStatus,
} from '../../lib/types';

export interface BuyerQualificationDraft {
  qualification_status: BuyerQualificationStatus;
  purchasing_availability: BuyerPurchasingAvailability;
  investment_strategies: BuyerInvestmentStrategy[];
  funding_methods: BuyerFundingMethod[];
  typical_closing_timeframe: BuyerClosingTimeframe | '';
  purchase_frequency: BuyerPurchaseFrequency | '';
  proof_of_funds_status: BuyerProofOfFundsStatus;
  last_confirmed_acquisition_date: string;
  last_qualification_date: string;
  expected_capital_availability_date: string;
  qualification_notes: string;
  status_reason: string;
}

export function buyerQualificationDraftFromBuyer(
  buyer: Buyer | null | undefined,
): BuyerQualificationDraft {
  return {
    qualification_status: buyerQualificationStatus(buyer),
    purchasing_availability: buyerPurchasingAvailability(buyer),
    investment_strategies: [...(buyer?.investment_strategies ?? [])],
    funding_methods: [...(buyer?.funding_methods ?? [])],
    typical_closing_timeframe: buyer?.typical_closing_timeframe ?? '',
    purchase_frequency: buyer?.purchase_frequency ?? '',
    proof_of_funds_status: buyer?.proof_of_funds_status ?? 'unknown',
    last_confirmed_acquisition_date: buyer?.last_confirmed_acquisition_date ?? '',
    last_qualification_date: buyer?.last_qualification_date ?? '',
    expected_capital_availability_date: buyer?.expected_capital_availability_date ?? '',
    qualification_notes: buyer?.qualification_notes ?? '',
    status_reason: buyer?.status_reason ?? '',
  };
}

/**
 * Convert the qualification draft to a PATCH payload.
 * `includeDetailFields` is false for the compact dialer form so it only sends
 * the qualification fields and leaves detailed profile fields untouched.
 * Never sends `verified` — that status is only set by the explicit action.
 */
export function buyerQualificationDraftToPayload(
  draft: BuyerQualificationDraft,
  includeDetailFields = true,
): Partial<BuyerPayload> {
  const payload: Partial<BuyerPayload> = {
    purchasing_availability: draft.purchasing_availability,
    investment_strategies: draft.investment_strategies,
    qualification_notes: draft.qualification_notes.trim() || null,
    status_reason: draft.status_reason.trim() || null,
  };
  if (draft.qualification_status !== 'verified') {
    payload.qualification_status = draft.qualification_status;
  }
  if (includeDetailFields) {
    payload.funding_methods = draft.funding_methods;
    payload.typical_closing_timeframe = draft.typical_closing_timeframe || null;
    payload.purchase_frequency = draft.purchase_frequency || null;
    payload.last_confirmed_acquisition_date =
      draft.last_confirmed_acquisition_date.trim() || null;
    payload.last_qualification_date = draft.last_qualification_date.trim() || null;
    payload.expected_capital_availability_date =
      draft.expected_capital_availability_date.trim() || null;
    if (draft.proof_of_funds_status !== 'verified') {
      payload.proof_of_funds_status = draft.proof_of_funds_status;
    }
  }
  return payload;
}

interface BuyerQualificationFormProps {
  draft: BuyerQualificationDraft;
  onChange: (patch: Partial<BuyerQualificationDraft>) => void;
  /** Compact mode for the dialer; full mode adds the detailed investment criteria. */
  compact?: boolean;
  disabled?: boolean;
  /** Prefix for data-testids so multiple forms can coexist on a page. */
  idPrefix?: string;
}

export function BuyerQualificationForm({
  draft,
  onChange,
  compact = false,
  disabled = false,
  idPrefix = 'buyer-qualification',
}: BuyerQualificationFormProps) {
  const toggleStrategy = (strategy: BuyerInvestmentStrategy, checked: boolean) => {
    onChange({
      investment_strategies: checked
        ? [...new Set([...draft.investment_strategies, strategy])]
        : draft.investment_strategies.filter((s) => s !== strategy),
    });
  };

  const toggleFunding = (method: BuyerFundingMethod, checked: boolean) => {
    onChange({
      funding_methods: checked
        ? [...new Set([...draft.funding_methods, method])]
        : draft.funding_methods.filter((m) => m !== method),
    });
  };

  return (
    <div
      class={compact ? 'space-y-2.5' : 'space-y-3'}
      data-testid={`${idPrefix}-form`}
    >
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <FormField label="Qualification status">
          <SelectInput
            value={draft.qualification_status}
            disabled={disabled}
            onChange={(e: any) =>
              onChange({
                qualification_status: e.currentTarget.value as BuyerQualificationStatus,
              })
            }
            data-testid={`${idPrefix}-status`}
          >
            {BUYER_QUALIFICATION_STATUSES.map((status) => (
              <option key={status} value={status} disabled={status === 'verified'}>
                {buyerQualificationStatusLabel(status)}
                {status === 'verified' ? ' (use Verify action)' : ''}
              </option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Purchasing availability">
          <SelectInput
            value={draft.purchasing_availability}
            disabled={disabled}
            onChange={(e: any) =>
              onChange({
                purchasing_availability: e.currentTarget.value as BuyerPurchasingAvailability,
              })
            }
            data-testid={`${idPrefix}-availability`}
          >
            {BUYER_PURCHASING_AVAILABILITIES.map((availability) => (
              <option key={availability} value={availability}>
                {buyerPurchasingAvailabilityLabel(availability)}
              </option>
            ))}
          </SelectInput>
        </FormField>
      </div>

      <FormField label="Investment strategies" hint="Select all that apply — e.g. flipper and landlord at once.">
        <div class="flex flex-wrap gap-1.5" data-testid={`${idPrefix}-strategies`}>
          {BUYER_INVESTMENT_STRATEGIES.map((strategy) => {
            const checked = draft.investment_strategies.includes(strategy);
            return (
              <label
                key={strategy}
                class={`badge badge-outline gap-1.5 py-3 cursor-pointer ${
                  checked ? 'badge-primary' : 'badge-ghost'
                }`}
              >
                <input
                  type="checkbox"
                  class="checkbox checkbox-xs"
                  checked={checked}
                  disabled={disabled}
                  onChange={(e: any) => toggleStrategy(strategy, e.currentTarget.checked)}
                  data-testid={`${idPrefix}-strategy-${strategy}`}
                />
                {buyerInvestmentStrategyLabel(strategy)}
              </label>
            );
          })}
        </div>
      </FormField>

      {!compact && (
        <>
          <FormField label="Funding methods">
            <div class="flex flex-wrap gap-1.5" data-testid={`${idPrefix}-funding`}>
              {BUYER_FUNDING_METHODS.map((method) => {
                const checked = draft.funding_methods.includes(method);
                return (
                  <label
                    key={method}
                    class={`badge badge-outline gap-1.5 py-3 cursor-pointer ${
                      checked ? 'badge-info' : 'badge-ghost'
                    }`}
                  >
                    <input
                      type="checkbox"
                      class="checkbox checkbox-xs"
                      checked={checked}
                      disabled={disabled}
                      onChange={(e: any) => toggleFunding(method, e.currentTarget.checked)}
                      data-testid={`${idPrefix}-funding-${method}`}
                    />
                    {buyerFundingMethodLabel(method)}
                  </label>
                );
              })}
            </div>
          </FormField>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <FormField label="Typical closing timeframe">
              <SelectInput
                value={draft.typical_closing_timeframe}
                disabled={disabled}
                onChange={(e: any) =>
                  onChange({ typical_closing_timeframe: e.currentTarget.value })
                }
                data-testid={`${idPrefix}-closing-timeframe`}
              >
                <option value="">Unknown</option>
                {BUYER_CLOSING_TIMEFRAMES.map((timeframe) => (
                  <option key={timeframe} value={timeframe}>
                    {buyerClosingTimeframeLabel(timeframe)}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Purchase frequency">
              <SelectInput
                value={draft.purchase_frequency}
                disabled={disabled}
                onChange={(e: any) => onChange({ purchase_frequency: e.currentTarget.value })}
                data-testid={`${idPrefix}-purchase-frequency`}
              >
                <option value="">Unknown</option>
                {BUYER_PURCHASE_FREQUENCIES.map((frequency) => (
                  <option key={frequency} value={frequency}>
                    {buyerPurchaseFrequencyLabel(frequency)}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Proof of funds" hint="Verification requires the explicit Verify action.">
              <SelectInput
                value={draft.proof_of_funds_status}
                disabled={disabled}
                onChange={(e: any) =>
                  onChange({
                    proof_of_funds_status: e.currentTarget.value as BuyerProofOfFundsStatus,
                  })
                }
                data-testid={`${idPrefix}-proof-of-funds`}
              >
                {BUYER_PROOF_OF_FUNDS_STATUSES.map((status) => (
                  <option key={status} value={status} disabled={status === 'verified'}>
                    {buyerProofOfFundsLabel(status)}
                    {status === 'verified' ? ' (use Verify action)' : ''}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <FormField label="Last confirmed acquisition">
              <TextInput
                type="date"
                value={draft.last_confirmed_acquisition_date}
                disabled={disabled}
                onInput={(e: any) =>
                  onChange({ last_confirmed_acquisition_date: e.currentTarget.value })
                }
                data-testid={`${idPrefix}-last-acquisition-date`}
              />
            </FormField>
            <FormField label="Last qualification date">
              <TextInput
                type="date"
                value={draft.last_qualification_date}
                disabled={disabled}
                onInput={(e: any) =>
                  onChange({ last_qualification_date: e.currentTarget.value })
                }
                data-testid={`${idPrefix}-last-qualification-date`}
              />
            </FormField>
            <FormField label="Expected capital availability">
              <TextInput
                type="date"
                value={draft.expected_capital_availability_date}
                disabled={disabled}
                onInput={(e: any) =>
                  onChange({ expected_capital_availability_date: e.currentTarget.value })
                }
                data-testid={`${idPrefix}-capital-availability-date`}
              />
            </FormField>
          </div>
        </>
      )}

      <FormField label="Disqualification or pause reason">
        <TextInput
          type="text"
          value={draft.status_reason}
          disabled={disabled}
          placeholder="e.g. Funds tied up until Q2"
          onInput={(e: any) => onChange({ status_reason: e.currentTarget.value })}
          data-testid={`${idPrefix}-status-reason`}
        />
      </FormField>
      <FormField label="Qualification notes">
        <TextArea
          rows={compact ? 2 : 3}
          value={draft.qualification_notes}
          disabled={disabled}
          placeholder="What the investor told you about their criteria, capacity and timing."
          onInput={(e: any) => onChange({ qualification_notes: e.currentTarget.value })}
          data-testid={`${idPrefix}-notes`}
        />
      </FormField>
    </div>
  );
}
