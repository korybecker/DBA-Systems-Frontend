/**
 * frontend/src/lib/marketSearch.test.ts
 *
 * Unit coverage for the Market Search platform URL builders and the
 * per-market saved-URL override merge. These strings are the contract the
 * modal hands to window.open; they should stay stable and platform-correct.
 */

import { describe, expect, it } from 'vitest';
import type { Market } from './types';
import {
  buildDefaultPlatformSearchUrl,
  buildHomesDirectoryUrl,
  buildHomesUrl,
  buildPlatformSearchUrl,
  buildRealtorUrl,
  buildTruliaUrl,
  buildZillowUrl,
  parseRedfinRegionId,
  withPlatformOverride,
} from './marketSearch';

const market: Market = {
  id: 'm1',
  city: 'Saint Louis',
  state: 'MO',
  median_price: 50_000_000,
  is_active: true,
  platform_config: null,
};

describe('market search URL builders', () => {
  it('builds the Zillow search with max price and agent-listed filters', () => {
    const url = buildZillowUrl(market);
    expect(url.startsWith('https://www.zillow.com/saint-louis-mo/')).toBe(true);
    expect(url).toContain('searchQueryState=');
    const state = JSON.parse(decodeURIComponent(url.split('searchQueryState=')[1]));
    expect(state.filterState.price.max).toBe(500000);
    expect(state.filterState.fsba.value).toBe(true);
    expect(state.filterState.fsbo.value).toBe(false);
    expect(state.filterState.nc.value).toBe(false);
  });

  it('builds the Realtor.com single-family/no-pending/no-HOA/max-price search', () => {
    expect(buildRealtorUrl(market)).toBe(
      'https://www.realtor.com/realestateandhomes-search/Saint-Louis_MO/type-single-family-home/pnd-ctg-hide/hoa-no,known/price-na-500000',
    );
  });

  it('builds the Homes.com single-family/under-price/newest search', () => {
    expect(buildHomesUrl(market)).toBe(
      'https://www.homes.com/saint-louis-mo/houses-for-sale/under-500k/?so=4',
    );
  });

  it('builds the Homes.com directory search with the requested filters and median price', () => {
    expect(buildHomesDirectoryUrl(market)).toBe(
      'https://www.homes.com/real-estate-agents/saint-louis-mo/?spe=2&asp=1&hty=1&pma=500000',
    );
  });

  it('builds the Trulia single-family/under-price/newest search', () => {
    expect(buildTruliaUrl(market)).toBe(
      'https://www.trulia.com/for_sale/Saint_Louis,MO/0-500000_price/SINGLE-FAMILY_HOME_type/new-listings/',
    );
  });

  it('requires a Redfin region id/override', () => {
    expect(buildDefaultPlatformSearchUrl('redfin', market)).toBeNull();
    const configured = {
      ...market,
      platform_config: { redfin: { region_id: '16661' } },
    };
    expect(buildDefaultPlatformSearchUrl('redfin', configured)).toBe(
      'https://www.redfin.com/city/16661/MO/St-Louis/filter/property-type=house,max-price=500k,include=forsale',
    );
  });

  it('prefers a saved override over the generated URL', () => {
    const configured = {
      ...market,
      platform_config: {
        realtor: {
          search_url:
            'https://www.realtor.com/realestateandhomes-search/Saint-Louis_MO/type-single-family-home/pnd-ctg-hide/hoa-no,known/price-na-250000',
        },
      },
    };
    expect(buildPlatformSearchUrl('realtor', configured)).toContain('price-na-250000');
  });
});

describe('platform override helpers', () => {
  it('parses a Redfin region id from a pasted URL', () => {
    expect(parseRedfinRegionId('https://www.redfin.com/city/16661/MO/St-Louis')).toBe('16661');
    expect(parseRedfinRegionId('https://www.redfin.com/MO/St-Louis')).toBeNull();
  });

  it('merges an override without dropping sibling platforms', () => {
    const merged = withPlatformOverride(
      { homes: { search_url: 'https://www.homes.com/x' } },
      'redfin',
      'https://www.redfin.com/city/16661/MO/St-Louis/filter/include=forsale',
    );
    expect(merged.homes?.search_url).toBe('https://www.homes.com/x');
    expect(merged.redfin?.search_url).toContain('/city/16661/');
    expect(merged.redfin?.region_id).toBe('16661');
  });

  it('clears only the selected platform when passed null', () => {
    const merged = withPlatformOverride(
      {
        homes: { search_url: 'https://www.homes.com/x' },
        trulia: { search_url: 'https://www.trulia.com/x' },
      },
      'homes',
      null,
    );
    expect(merged.homes).toBeUndefined();
    expect(merged.trulia?.search_url).toBe('https://www.trulia.com/x');
  });
});
