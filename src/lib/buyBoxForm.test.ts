/**
 * frontend/src/lib/buyBoxForm.test.ts
 *
 * Pure draft/payload helpers for structured investment buy boxes (Task 1.2):
 * unspecified vs explicit mapping, number/ZIP/county parsing, min/max and
 * monetary client validation, progressive payload construction and round-trip.
 */
import { describe, expect, it } from 'vitest';
import {
  buyBoxDraftFromBox,
  buyBoxPayloadFromDraft,
  emptyBuyBoxDraft,
  parseCountyInput,
  parseDraftNumber,
  parseZipInput,
  validateBuyBoxDraft,
  type BuyBoxFormDraft,
} from './buyBoxForm';
import type { BuyerBuyBox } from './types';

function makeBox(overrides: Partial<BuyerBuyBox> = {}): BuyerBuyBox {
  return {
    id: 'bb-1',
    organization_id: 'org-1',
    buyer_id: 'b-1',
    name: 'Nashville Fix & Flip',
    is_active: true,
    is_archived: false,
    archived_at: null,
    investment_strategy: 'fix_and_flip',
    coverage_scope: 'local',
    preferred_markets: [{ id: 'bbm-1', city: 'Nashville', state: 'TN' }],
    preferred_zip_codes: ['37201', '37203'],
    excluded_zip_codes: ['37299'],
    counties: [{ id: 'bbc-1', county: 'Davidson County', state: 'TN' }],
    min_acquisition_price: 150000,
    max_acquisition_price: 300000,
    min_arv: 250000,
    max_arv: 450000,
    max_renovation_budget: 75000,
    max_percent_of_arv: 72.5,
    min_projected_profit: 35000,
    min_bedrooms: 2,
    max_bedrooms: 5,
    min_bathrooms: 1.5,
    max_bathrooms: 3.5,
    min_square_feet: 900,
    max_square_feet: 2800,
    min_year_built: 1950,
    max_year_built: 2010,
    min_lot_size_sqft: 4000,
    max_lot_size_sqft: 20000,
    property_types: ['single_family', 'duplex'],
    renovation_severities: ['moderate', 'heavy'],
    occupancy_preferences: ['vacant'],
    funding_preferences: ['cash', 'hard_money'],
    additional_notes: 'Prefers off-market sellers.',
    last_confirmed_date: '2026-12-20',
    hard_requirements: ['geography', 'investment_strategy', 'acquisition_price'],
    preference_criteria: ['property_types', 'bedrooms', 'bathrooms'],
    specified_criteria: [
      'geography', 'investment_strategy', 'acquisition_price', 'arv',
      'property_types', 'bedrooms', 'bathrooms', 'square_feet', 'year_built',
      'lot_size', 'renovation_budget', 'renovation_severity', 'occupancy',
      'funding', 'max_percent_of_arv', 'min_projected_profit',
    ],
    created_at: '2026-12-20T12:00:00+00:00',
    updated_at: '2026-12-20T12:00:00+00:00',
    created_by_operator_id: 'op-1',
    created_by_username: 'rep@example.com',
    updated_by_operator_id: 'op-1',
    updated_by_username: 'rep@example.com',
    ...overrides,
  };
}

describe('buyBoxForm helpers', () => {
  it('empty draft maps to unspecified payload criteria, never defaults', () => {
    const draft = emptyBuyBoxDraft();
    expect(draft.is_active).toBe(true);
    expect(draft.coverage_scope).toBe('local');
    expect(draft.min_acquisition_price).toBe('');
    expect(draft.property_types).toEqual([]);
    expect(draft.hard_requirements).toEqual([
      'geography', 'investment_strategy', 'acquisition_price', 'property_types',
    ]);

    draft.name = '  Quick Capture  ';
    const payload = buyBoxPayloadFromDraft(draft);
    expect(payload.name).toBe('Quick Capture');
    expect(payload.min_acquisition_price).toBeNull();
    expect(payload.max_acquisition_price).toBeNull();
    expect(payload.min_arv).toBeNull();
    expect(payload.max_arv).toBeNull();
    expect(payload.max_renovation_budget).toBeNull();
    expect(payload.max_percent_of_arv).toBeNull();
    expect(payload.min_projected_profit).toBeNull();
    expect(payload.min_bedrooms).toBeNull();
    expect(payload.max_bathrooms).toBeNull();
    expect(payload.min_square_feet).toBeNull();
    expect(payload.min_year_built).toBeNull();
    expect(payload.min_lot_size_sqft).toBeNull();
    expect(payload.preferred_markets).toEqual([]);
    expect(payload.preferred_zip_codes).toEqual([]);
    expect(payload.excluded_zip_codes).toEqual([]);
    expect(payload.counties).toEqual([]);
    expect(payload.property_types).toEqual([]);
    expect(payload.renovation_severities).toEqual([]);
    expect(payload.occupancy_preferences).toEqual([]);
    expect(payload.funding_preferences).toEqual([]);
    expect(payload.additional_notes).toBeNull();
    expect(payload.last_confirmed_date).toBeNull();
    expect(payload.investment_strategy).toBeNull();
    expect(payload.hard_requirements).toEqual([
      'geography', 'investment_strategy', 'acquisition_price', 'property_types',
    ]);
  });

  it('parses numbers preserving empty vs zero', () => {
    expect(parseDraftNumber('')).toEqual({ ok: true, value: null });
    expect(parseDraftNumber('  ')).toEqual({ ok: true, value: null });
    expect(parseDraftNumber('0')).toEqual({ ok: true, value: 0 });
    expect(parseDraftNumber('150000')).toEqual({ ok: true, value: 150000 });
    expect(parseDraftNumber('1.5')).toEqual({ ok: true, value: 1.5 });
    expect(parseDraftNumber('abc').ok).toBe(false);
    expect(parseDraftNumber('NaN').ok).toBe(false);
  });

  it('parses ZIP and county text inputs (deduped, trimmed)', () => {
    expect(parseZipInput('37201, 37203  37201')).toEqual(['37201', '37203']);
    expect(parseZipInput('')).toEqual([]);
    expect(parseCountyInput('Davidson County, TN\nBibb County, ga')).toEqual([
      { county: 'Davidson County', state: 'TN' },
      { county: 'Bibb County', state: 'GA' },
    ]);
    expect(parseCountyInput('')).toEqual([]);
  });

  it('round-trips an existing box through draft and payload', () => {
    const box = makeBox();
    const draft = buyBoxDraftFromBox(box);
    expect(draft.name).toBe('Nashville Fix & Flip');
    expect(draft.preferred_markets).toEqual([{ city: 'Nashville', state: 'TN' }]);
    expect(draft.preferred_zip_codes).toBe('37201, 37203');
    expect(draft.excluded_zip_codes).toBe('37299');
    expect(draft.counties).toBe('Davidson County, TN');
    expect(draft.max_percent_of_arv).toBe('72.5');
    expect(validateBuyBoxDraft(draft)).toBeNull();

    const payload = buyBoxPayloadFromDraft(draft);
    expect(payload).toMatchObject({
      name: 'Nashville Fix & Flip',
      is_active: true,
      investment_strategy: 'fix_and_flip',
      coverage_scope: 'local',
      preferred_markets: [{ city: 'Nashville', state: 'TN' }],
      preferred_zip_codes: ['37201', '37203'],
      excluded_zip_codes: ['37299'],
      counties: [{ county: 'Davidson County', state: 'TN' }],
      min_acquisition_price: 150000,
      max_acquisition_price: 300000,
      min_arv: 250000,
      max_arv: 450000,
      max_renovation_budget: 75000,
      max_percent_of_arv: 72.5,
      min_projected_profit: 35000,
      min_bedrooms: 2,
      max_bedrooms: 5,
      min_bathrooms: 1.5,
      max_bathrooms: 3.5,
      min_square_feet: 900,
      max_square_feet: 2800,
      min_year_built: 1950,
      max_year_built: 2010,
      min_lot_size_sqft: 4000,
      max_lot_size_sqft: 20000,
      property_types: ['single_family', 'duplex'],
      renovation_severities: ['moderate', 'heavy'],
      occupancy_preferences: ['vacant'],
      funding_preferences: ['cash', 'hard_money'],
      additional_notes: 'Prefers off-market sellers.',
      last_confirmed_date: '2026-12-20',
      hard_requirements: ['geography', 'investment_strategy', 'acquisition_price'],
    });
  });

  it('clearing fields sends explicit null / empty lists', () => {
    const draft = buyBoxDraftFromBox(makeBox());
    draft.min_acquisition_price = '';
    draft.max_acquisition_price = '';
    draft.property_types = [];
    draft.renovation_severities = [];
    draft.preferred_markets = [{ city: '', state: '' }];
    draft.additional_notes = '';
    const payload = buyBoxPayloadFromDraft(draft);
    expect(payload.min_acquisition_price).toBeNull();
    expect(payload.max_acquisition_price).toBeNull();
    expect(payload.property_types).toEqual([]);
    expect(payload.renovation_severities).toEqual([]);
    expect(payload.preferred_markets).toEqual([]);
    expect(payload.additional_notes).toBeNull();
  });

  it('validates required name, numeric values, ranges and percentage', () => {
    const draft = emptyBuyBoxDraft();
    expect(validateBuyBoxDraft(draft)).toMatch(/name is required/i);

    draft.name = 'Valid';
    expect(validateBuyBoxDraft(draft)).toBeNull();

    draft.min_acquisition_price = 'abc';
    expect(validateBuyBoxDraft(draft)).toMatch(/must be a number/i);

    draft.min_acquisition_price = '-5';
    expect(validateBuyBoxDraft(draft)).toMatch(/cannot be negative/i);

    draft.min_acquisition_price = '300000';
    draft.max_acquisition_price = '150000';
    expect(validateBuyBoxDraft(draft)).toMatch(
      /Minimum acquisition price cannot exceed maximum acquisition price/,
    );

    const rangeCases: Array<[keyof BuyBoxFormDraft, keyof BuyBoxFormDraft]> = [
      ['min_arv', 'max_arv'],
      ['min_bedrooms', 'max_bedrooms'],
      ['min_bathrooms', 'max_bathrooms'],
      ['min_square_feet', 'max_square_feet'],
      ['min_year_built', 'max_year_built'],
      ['min_lot_size_sqft', 'max_lot_size_sqft'],
    ];
    for (const [minField, maxField] of rangeCases) {
      const rangeDraft = { ...emptyBuyBoxDraft(), name: 'Ranges' };
      (rangeDraft[minField] as string) = '10';
      (rangeDraft[maxField] as string) = '5';
      expect(validateBuyBoxDraft(rangeDraft)).toMatch(/cannot exceed maximum/i);
    }

    const pctDraft = { ...emptyBuyBoxDraft(), name: 'Pct' };
    pctDraft.max_percent_of_arv = '0';
    expect(validateBuyBoxDraft(pctDraft)).toMatch(/greater than 0/);
    pctDraft.max_percent_of_arv = '101';
    expect(validateBuyBoxDraft(pctDraft)).toMatch(/at most 100/);
    pctDraft.max_percent_of_arv = '75';
    expect(validateBuyBoxDraft(pctDraft)).toBeNull();
  });

  it('validates ZIP format/overlap and county format', () => {
    const draft = { ...emptyBuyBoxDraft(), name: 'Zips' };
    draft.preferred_zip_codes = '1234';
    expect(validateBuyBoxDraft(draft)).toMatch(/5 digits/);

    draft.preferred_zip_codes = '37201, 37203';
    draft.excluded_zip_codes = '37203';
    expect(validateBuyBoxDraft(draft)).toMatch(/both preferred and excluded/);

    draft.excluded_zip_codes = '37299';
    expect(validateBuyBoxDraft(draft)).toBeNull();

    draft.preferred_zip_codes = '37201-1234';
    expect(validateBuyBoxDraft(draft)).toBeNull();

    const countyDraft = { ...emptyBuyBoxDraft(), name: 'Counties' };
    countyDraft.counties = 'Davidson County';
    expect(validateBuyBoxDraft(countyDraft)).toMatch(/County, ST/);
    countyDraft.counties = 'Davidson County, TN';
    expect(validateBuyBoxDraft(countyDraft)).toBeNull();
  });

  it('requires a state for statewide coverage and validates market abbreviations', () => {
    const draft = { ...emptyBuyBoxDraft(), name: 'Statewide' };
    draft.coverage_scope = 'statewide';
    expect(validateBuyBoxDraft(draft)).toMatch(/Statewide coverage requires/);

    draft.preferred_markets = [{ city: '', state: 'TN' }];
    expect(validateBuyBoxDraft(draft)).toBeNull();

    draft.coverage_scope = 'local';
    draft.preferred_markets = [{ city: 'Nashville', state: 'TEN' }];
    expect(validateBuyBoxDraft(draft)).toMatch(/2-letter state/);
  });
});
