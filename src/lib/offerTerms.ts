/**
 * frontend/src/lib/offerTerms.ts
 *
 * Pure, framework-free offer deal-term helpers shared by the OfferModal
 * presenter and the useOfferSubmit hook (PR 4 §8.5). Extracted verbatim from
 * components/presenters/OfferModal.tsx so the validation + request-body rules
 * for the three mutually-exclusive deal modes (creative seller-financing,
 * novation, subject-to) have one home and can be unit-tested without the modal.
 */

/** Inline per-field validation errors rendered under each form control. */
export type OfferFieldErrors = Partial<
  Record<
    | 'price'
    | 'sellerName'
    | 'sellerEmail'
    | 'agentName'
    | 'agentEmail'
    | 'downPayment'
    | 'amortizationPeriod'
    | 'sellerNet'
    | 'entity'
    | 'propertyAddress'
    | 'cashToSeller'
    | 'loanBalance'
    | 'existingInterestRate'
    | 'monthlyPayment'
    | 'sellerBelongingsDays',
    string
  >
>;

/**
 * Raw deal-mode form values. The three deal modes are mutually exclusive; the
 * toggle handlers clear the others, so each validator/builder only reads the
 * fields for the mode that is on. `creative`/`novation` terms only apply to the
 * agent (`effectiveSource === 'agents'`) flow.
 */
export interface OfferDealTerms {
  effectiveSource: 'prospects' | 'agents';
  // Creative (seller-financing) terms.
  creativeDeal: boolean;
  downPayment: string;
  amortizationPeriod: string;
  interestRate: string;
  balloon: string;
  // Novation (renovate/flip) terms.
  novationDeal: boolean;
  sellerNet: string;
  flipDays: string;
  // Subject-To (existing-financing) terms.
  subtoDeal: boolean;
  cashToSeller: string;
  loanBalance: string;
  existingInterestRate: string;
  monthlyPayment: string;
  arrearsAmount: string;
  loanServicer: string;
  loanNumber: string;
}

/**
 * Creative terms ride on the agent agreement only. When the toggle is on, the
 * core pair (down payment + amortization period) is required; interest rate and
 * balloon are individually optional.
 */
export function validateCreativeTerms(errors: OfferFieldErrors, terms: OfferDealTerms): void {
  if (!terms.creativeDeal || terms.effectiveSource !== 'agents') return;
  if (!terms.downPayment || parseFloat(terms.downPayment) <= 0) {
    errors.downPayment = 'Enter a down payment amount.';
  }
  if (!terms.amortizationPeriod || parseInt(terms.amortizationPeriod, 10) <= 0) {
    errors.amortizationPeriod = 'Enter an amortization period (years).';
  }
}

/**
 * Novation (flip) terms ride on the agent agreement. The fixed seller net payout
 * is required when the toggle is on; flip days is optional.
 */
export function validateNovationTerms(errors: OfferFieldErrors, terms: OfferDealTerms): void {
  if (!terms.novationDeal || terms.effectiveSource !== 'agents') return;
  if (!terms.sellerNet || parseFloat(terms.sellerNet) <= 0) {
    errors.sellerNet = 'Enter the seller net payout amount.';
  }
}

/**
 * Subject-To (existing-financing) terms. The core existing-mortgage economics
 * are required when the toggle is on; arrears/servicer/loan number are optional.
 */
export function validateSubtoTerms(errors: OfferFieldErrors, terms: OfferDealTerms): void {
  if (!terms.subtoDeal) return;
  if (terms.cashToSeller === '' || parseFloat(terms.cashToSeller) < 0) {
    errors.cashToSeller = 'Enter the cash paid to the seller (0 is allowed).';
  }
  if (!terms.loanBalance || parseFloat(terms.loanBalance) <= 0) {
    errors.loanBalance = 'Enter the existing mortgage balance.';
  }
  if (
    terms.existingInterestRate === '' ||
    Number.isNaN(parseFloat(terms.existingInterestRate)) ||
    parseFloat(terms.existingInterestRate) < 0
  ) {
    errors.existingInterestRate = 'Enter the existing interest rate.';
  }
  if (!terms.monthlyPayment || parseFloat(terms.monthlyPayment) <= 0) {
    errors.monthlyPayment = 'Enter the monthly PITI payment.';
  }
}

/** Creative-mode terms for the request body; blank/invalid values are omitted. */
export function creativeBody(terms: OfferDealTerms) {
  const on = terms.creativeDeal && terms.effectiveSource === 'agents';
  return {
    creative_deal: on,
    down_payment:
      on && terms.downPayment !== '' && parseFloat(terms.downPayment) > 0
        ? parseFloat(terms.downPayment)
        : undefined,
    amortization_period:
      on && terms.amortizationPeriod !== '' && parseInt(terms.amortizationPeriod, 10) > 0
        ? parseInt(terms.amortizationPeriod, 10)
        : undefined,
    interest_rate:
      on && terms.interestRate !== '' && !Number.isNaN(parseFloat(terms.interestRate))
        ? parseFloat(terms.interestRate)
        : undefined,
    balloon:
      on && terms.balloon !== '' && parseFloat(terms.balloon) > 0
        ? parseFloat(terms.balloon)
        : undefined,
  };
}

/** Novation-mode terms for the request body; flip days is optional. */
export function novationBody(terms: OfferDealTerms) {
  const on = terms.novationDeal && terms.effectiveSource === 'agents';
  return {
    novation_deal: on,
    seller_net:
      on && terms.sellerNet !== '' && parseFloat(terms.sellerNet) > 0
        ? parseFloat(terms.sellerNet)
        : undefined,
    flip_days:
      on && terms.flipDays !== '' && parseInt(terms.flipDays, 10) > 0
        ? parseInt(terms.flipDays, 10)
        : undefined,
  };
}

/** Subject-To-mode terms for the request body; arrears/servicer/number optional. */
export function subtoBody(terms: OfferDealTerms) {
  const on = terms.subtoDeal;
  return {
    subto_deal: on,
    cash_to_seller:
      on && terms.cashToSeller !== '' && !Number.isNaN(parseFloat(terms.cashToSeller))
        ? parseFloat(terms.cashToSeller)
        : undefined,
    loan_balance:
      on && terms.loanBalance !== '' && parseFloat(terms.loanBalance) > 0
        ? parseFloat(terms.loanBalance)
        : undefined,
    existing_interest_rate:
      on && terms.existingInterestRate !== '' && !Number.isNaN(parseFloat(terms.existingInterestRate))
        ? parseFloat(terms.existingInterestRate)
        : undefined,
    monthly_payment:
      on && terms.monthlyPayment !== '' && parseFloat(terms.monthlyPayment) > 0
        ? parseFloat(terms.monthlyPayment)
        : undefined,
    arrears_amount:
      on && terms.arrearsAmount !== '' && parseFloat(terms.arrearsAmount) >= 0
        ? parseFloat(terms.arrearsAmount)
        : undefined,
    loan_servicer: on && terms.loanServicer.trim() ? terms.loanServicer.trim() : undefined,
    loan_number: on && terms.loanNumber.trim() ? terms.loanNumber.trim() : undefined,
  };
}

// ── Contract-language modifiers (shared with the Marketing contracts modal) ──
// These mirror backend ContractTermsOptionsMixin. They are independent of the
// deal mode, so every offer path (draft / envelope / preview) carries them.

/** Raw contract-language form values (Edit Offer modal). */
export interface ContractLanguageOptions {
  includeEmd: boolean;
  buyerPaysAgentFees: boolean;
  includeIncludedItems: boolean;
  /** Seller belongings removal window in days, as typed ('' -> server 30). */
  sellerBelongingsDays: string;
}

export function validateContractLanguage(
  errors: OfferFieldErrors,
  options: ContractLanguageOptions,
): void {
  if (!options.includeIncludedItems) return;
  const raw = options.sellerBelongingsDays.trim();
  if (raw === '') return;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    errors.sellerBelongingsDays = 'Enter a whole number of days between 1 and 365.';
  }
}

/** Contract-language modifiers for the request body. */
export function contractLanguageBody(options: ContractLanguageOptions) {
  const raw = options.sellerBelongingsDays.trim();
  const days = raw === '' ? undefined : Number(raw);
  return {
    include_emd: options.includeEmd,
    buyer_pays_agent_fees: options.buyerPaysAgentFees,
    include_included_items: options.includeIncludedItems,
    seller_belongings_days:
      options.includeIncludedItems &&
      days !== undefined &&
      Number.isInteger(days) &&
      days >= 1 &&
      days <= 365
        ? days
        : undefined,
  };
}
