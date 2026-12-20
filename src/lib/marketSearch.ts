/**
 * frontend/src/lib/marketSearch.ts
 *
 * Platform registry and URL builders for the Market Search modal.
 *
 * The Zillow launcher owns a rich searchQueryState payload; the other portals
 * have different filter grammars. We generate best-effort defaults for the
 * common targeting (for-sale, single-family, max price, newest where the portal
 * supports it) and let an admin save a per-market URL override for anything the
 * builder cannot express (Realtor.com's filter set, Redfin region IDs, portal
 * URL changes). The override is the maintenance escape hatch: set the search up
 * on the site, copy the URL, paste + save it here.
 */

import type { Market, MarketPlatformConfig } from './types';

export type SearchPlatformId = 'zillow' | 'realtor' | 'homes' | 'homes_directory' | 'trulia' | 'redfin';

export interface SearchPlatform {
  id: SearchPlatformId;
  label: string;
  /** Does the bookmarklet support capturing this source? */
  supportsCapture: boolean;
  /** Short capability note shown under the platform picker. */
  contactNote: string;
}

export const SEARCH_PLATFORMS: readonly SearchPlatform[] = [
  {
    id: 'zillow',
    label: 'Zillow',
    supportsCapture: true,
    contactNote: 'Agent phone: sometimes. Existing bookmarklet source.',
  },
  {
    id: 'realtor',
    label: 'Realtor.com',
    supportsCapture: true,
    contactNote: 'Agent name + broker phone (agent phone when exposed).',
  },
  {
    id: 'homes',
    label: 'Homes.com',
    supportsCapture: true,
    contactNote: 'Agent direct phone + email on many listings.',
  },
  {
    id: 'homes_directory',
    label: 'Homes.com Directory',
    supportsCapture: true,
    contactNote: 'Directory agents: phone only, no listing and not confirmed active.',
  },
  {
    id: 'trulia',
    label: 'Trulia',
    supportsCapture: true,
    contactNote: 'Agent direct phone on most listings.',
  },
  {
    id: 'redfin',
    label: 'Redfin',
    supportsCapture: false,
    contactNote: 'Name + brokerage only; no listing-agent phone. Launch-only.',
  },
] as const;

export function getSearchPlatform(id: string): SearchPlatform | undefined {
  return SEARCH_PLATFORMS.find((platform) => platform.id === id);
}

/** Lowercase, strip periods, collapse non-alphanumerics to hyphens. */
function slugHyphen(value: string): string {
  return value
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Trulia uses underscores for spaces and keeps the city's `Saint` spelling. */
function slugUnderscore(value: string): string {
  return value.trim().replace(/\s+/g, '_');
}

/** Redfin city path. With a region id the slug is cosmetic, but keep it sane. */
function redfinCitySlug(city: string): string {
  return city
    .trim()
    .replace(/^Saint\s+/i, 'St-')
    .replace(/\./g, '')
    .replace(/\s+/g, '-');
}

function maxPriceDollars(market: Market): number {
  return Math.max(0, Math.round(market.median_price / 100));
}

function maxPriceThousands(market: Market): number {
  return Math.max(1, Math.round(maxPriceDollars(market) / 1000));
}

export function buildZillowUrl(market: Market): string {
  const citySlug = slugHyphen(market.city);
  const state = market.state.toLowerCase();
  const maxPrice = maxPriceDollars(market);
  const searchQueryState = {
    usersSearchTerm: `${market.city}, ${market.state}`,
    filterState: {
      sort: { value: 'days' },
      price: { min: null, max: maxPrice },
      fsba: { value: true },
      fsbo: { value: false },
      nc: { value: false },
      cmsn: { value: false },
      auc: { value: false },
      fore: { value: false },
      tow: { value: false },
      con: { value: false },
      land: { value: false },
      apa: { value: false },
      manu: { value: false },
      apco: { value: false },
      mf: { value: false },
      lscmsn: { value: false },
      lszp: { value: false },
      '55plus': { value: 'e' },
    },
  };
  return `https://www.zillow.com/${citySlug}-${state}/?searchQueryState=${encodeURIComponent(
    JSON.stringify(searchQueryState),
  )}`;
}

export function buildRealtorUrl(market: Market): string {
  const city = market.city.trim().replace(/\s+/g, '-');
  const maxPrice = maxPriceDollars(market);
  return `https://www.realtor.com/realestateandhomes-search/${city}_${market.state}/type-single-family-home/pnd-ctg-hide/hoa-no,known/price-na-${maxPrice}`;
}

export function buildHomesUrl(market: Market): string {
  const slug = slugHyphen(market.city);
  const state = market.state.toLowerCase();
  const maxK = maxPriceThousands(market);
  return `https://www.homes.com/${slug}-${state}/houses-for-sale/under-${maxK}k/?so=4`;
}

/**
 * Homes.com Directory search with the operator's requested filters:
 *   hty=1   Home Type: House
 *   spe=2   Specialization: Seller's Agent
 *   asp=1   Additional Specializations: Distressed Properties
 *   pma=... Price maximum (the stored market median, in dollars)
 */
export function buildHomesDirectoryUrl(market: Market): string {
  const slug = slugHyphen(market.city);
  const state = market.state.toLowerCase();
  const maxPrice = maxPriceDollars(market);
  return `https://www.homes.com/real-estate-agents/${slug}-${state}/?spe=2&asp=1&hty=1&pma=${maxPrice}`;
}

export function buildTruliaUrl(market: Market): string {
  const city = slugUnderscore(market.city);
  const maxPrice = maxPriceDollars(market);
  return `https://www.trulia.com/for_sale/${city},${market.state}/0-${maxPrice}_price/SINGLE-FAMILY_HOME_type/new-listings/`;
}

export function buildRedfinUrl(market: Market): string | null {
  const override = market.platform_config?.redfin;
  const regionId = override?.region_id?.trim();
  if (!regionId) return null;
  const maxK = maxPriceThousands(market);
  return `https://www.redfin.com/city/${encodeURIComponent(regionId)}/${market.state}/${redfinCitySlug(
    market.city,
  )}/filter/property-type=house,max-price=${maxK}k,include=forsale`;
}

/**
 * Default URL for a platform, ignoring any saved override. Used by the modal
 * to show "what the builder would produce" and to reset an override.
 */
export function buildDefaultPlatformSearchUrl(
  platformId: SearchPlatformId,
  market: Market,
): string | null {
  switch (platformId) {
    case 'zillow':
      return buildZillowUrl(market);
    case 'realtor':
      return buildRealtorUrl(market);
    case 'homes':
      return buildHomesUrl(market);
    case 'homes_directory':
      return buildHomesDirectoryUrl(market);
    case 'trulia':
      return buildTruliaUrl(market);
    case 'redfin':
      return buildRedfinUrl(market);
    default:
      return null;
  }
}

/**
 * Effective URL for a platform: a saved per-market override wins, otherwise
 * the default builder runs. Redfin returns null until a region id/override is
 * saved (it cannot be derived from city/state).
 */
export function buildPlatformSearchUrl(
  platformId: SearchPlatformId,
  market: Market,
): string | null {
  const override = market.platform_config?.[platformId]?.search_url?.trim();
  if (override) return override;
  return buildDefaultPlatformSearchUrl(platformId, market);
}

/** Basic host validation so a pasted override cannot silently target another site. */
export function isPlatformUrl(platformId: SearchPlatformId, url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    switch (platformId) {
      case 'zillow':
        return host === 'zillow.com' || host.endsWith('.zillow.com');
      case 'realtor':
        return host === 'realtor.com' || host.endsWith('.realtor.com');
      case 'homes':
      case 'homes_directory':
        return host === 'homes.com' || host.endsWith('.homes.com');
      case 'trulia':
        return host === 'trulia.com' || host.endsWith('.trulia.com');
      case 'redfin':
        return host === 'redfin.com' || host.endsWith('.redfin.com');
      default:
        return false;
    }
  } catch {
    return false;
  }
}

/** Parse a Redfin `/city/<id>/` region id from a pasted search URL. */
export function parseRedfinRegionId(url: string): string | null {
  const match = url.match(/\/city\/(\d+)(?:\/|$)/i);
  return match ? match[1] : null;
}

/** Merge a saved URL into the market's platform_config without dropping siblings. */
export function withPlatformOverride(
  current: MarketPlatformConfig | null | undefined,
  platformId: SearchPlatformId,
  searchUrl: string | null,
): MarketPlatformConfig {
  const next: MarketPlatformConfig = { ...(current ?? {}) };
  const existing = next[platformId] ?? {};
  if (searchUrl && searchUrl.trim()) {
    const cleaned = searchUrl.trim();
    next[platformId] = {
      ...existing,
      search_url: cleaned,
      ...(platformId === 'redfin'
        ? { region_id: parseRedfinRegionId(cleaned) ?? existing.region_id }
        : {}),
    };
  } else {
    delete next[platformId];
  }
  return next;
}
