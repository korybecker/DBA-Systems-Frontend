/**
 * frontend/src/lib/marketingParams.test.ts
 *
 * Unit tests for the Marketing multi-step parameter catalog
 * (lib/marketingParams.ts): group selection per kind/offer type, default
 * seeding, string→typed serialization (empty dropped, currency/percent
 * coerced) and required/range validation. These back the wizard form, so the
 * serialization contract is pinned here.
 */
import { describe, expect, it } from 'vitest';
import {
  FLIER_PARAM_GROUPS,
  OFFER_PARAM_GROUPS,
  fieldsFor,
  initialParamValues,
  paramGroupsFor,
  serializeParams,
  validateParams,
} from './marketingParams';

describe('paramGroupsFor', () => {
  it('returns the flier groups for a buyer broadcast', () => {
    expect(paramGroupsFor('buyer_broadcast', null)).toBe(FLIER_PARAM_GROUPS);
  });

  it('returns offer groups only once an offer type is chosen', () => {
    expect(paramGroupsFor('agent_offer', null)).toEqual([]);
    expect(paramGroupsFor('agent_offer', 'Cash')).toBe(OFFER_PARAM_GROUPS.Cash);
    expect(paramGroupsFor('agent_offer', 'Subject-To')).toBe(OFFER_PARAM_GROUPS['Subject-To']);
    expect(paramGroupsFor('agent_offer', 'Seller Finance')).toBe(OFFER_PARAM_GROUPS['Seller Finance']);
  });
});

describe('initialParamValues', () => {
  it('applies field defaults and stringifies stored values', () => {
    const groups = OFFER_PARAM_GROUPS.Cash;
    const values = initialParamValues(groups, { purchase_price: 250000 });
    expect(values.purchase_price).toBe('250000');
    expect(values.due_diligence_days).toBe('30'); // default
    expect(values.earnest_money_deposit).toBe('');
  });
});

describe('serializeParams', () => {
  it('drops empty fields and coerces numeric types', () => {
    const groups = OFFER_PARAM_GROUPS.Cash;
    const params = serializeParams(groups, {
      purchase_price: '$250,000',
      earnest_money_deposit: '',
      closing_date: '2026-11-01',
      due_diligence_days: '21',
    });
    expect(params).toEqual({
      purchase_price: 250000,
      closing_date: '2026-11-01',
      due_diligence_days: 21,
    });
    expect('earnest_money_deposit' in params).toBe(false);
  });

  it('keeps flier text fields as strings and skips non-numeric numbers', () => {
    const params = serializeParams(FLIER_PARAM_GROUPS, {
      asking_price: '525000',
      zoning_code: 'RM15A',
      units_permitted: 'six',
    });
    expect(params.asking_price).toBe(525000);
    expect(params.zoning_code).toBe('RM15A');
    expect('units_permitted' in params).toBe(false);
  });
});

describe('validateParams', () => {
  it('flags missing required fields', () => {
    const errors = validateParams(OFFER_PARAM_GROUPS.Cash, {
      earnest_money_deposit: '5000',
      closing_date: '2026-11-01',
    });
    expect(errors.purchase_price).toMatch(/required/i);
  });

  it('enforces numeric ranges', () => {
    const errors = validateParams(OFFER_PARAM_GROUPS.Cash, {
      purchase_price: '250000',
      earnest_money_deposit: '5000',
      closing_date: '2026-11-01',
      due_diligence_days: '200',
    });
    expect(errors.due_diligence_days).toMatch(/at most 90/i);
  });

  it('passes a complete cash form', () => {
    const errors = validateParams(OFFER_PARAM_GROUPS.Cash, {
      purchase_price: '250000',
      earnest_money_deposit: '5000',
      closing_date: '2026-11-01',
      due_diligence_days: '30',
    });
    expect(Object.keys(errors)).toHaveLength(0);
  });
});

describe('fieldsFor', () => {
  it('flattens every group into its fields', () => {
    const count = FLIER_PARAM_GROUPS.reduce((n, g) => n + g.fields.length, 0);
    expect(fieldsFor(FLIER_PARAM_GROUPS)).toHaveLength(count);
  });
});
