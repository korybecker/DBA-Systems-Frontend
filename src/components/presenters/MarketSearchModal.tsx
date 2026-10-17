/**
 * frontend/src/components/presenters/MarketSearchModal.tsx
 *
 * DaisyUI modal for the Market Search Engine.
 * Displays active markets as quick-select badges, a combobox for filtering,
 * and a Launch button that opens Zillow with the selected market's filters.
 * Built on the unified ui/ design-system primitives (theme-safe colors only).
 */

import { useState } from 'preact/hooks';
import type { Market } from '../../lib/types';
import { useLocalStorageState } from '../../hooks/useLocalStorageState';
import { centsToDollars, formatPrice } from '../../lib/format';
import { Badge, Button, FormField, Modal, TextInput } from '../ui';

export interface MarketSearchModalProps {
  isOpen: boolean;
  markets: Market[];
  onClose: () => void;
  /** Switch to the Edit Markets modal (admin CRUD). */
  onEditMarkets: () => void;
  /** Only admins may mutate markets; hides the Edit button for everyone else. */
  canEditMarkets: boolean;
}

export function MarketSearchModal(props: MarketSearchModalProps) {
  const { isOpen, markets, onClose, onEditMarkets, canEditMarkets } = props;

  const [searchQuery, setSearchQuery] = useState('');
  // Sticky state: dba_active_market persists across sessions via localStorage
  const [selectedMarketId, setSelectedMarketId] = useLocalStorageState<string | null>(
    'dba_active_market',
    null,
  );

  // When a market is selected, persist to localStorage
  const handleSelectMarket = (marketId: string) => {
    setSelectedMarketId(marketId);
    setSearchQuery('');
  };

  const selectedMarket = markets.find((m) => m.id === selectedMarketId);

  // Filter markets by search query (match against "City, State")
  const filteredMarkets = searchQuery
    ? markets.filter((m) =>
        `${m.city}, ${m.state}`.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : [];

  const activeMarkets = markets.filter((m) => m.is_active);

  const handleLaunch = () => {
    if (!selectedMarket) return;

    const queryObject = {
      usersSearchTerm: `${selectedMarket.city}, ${selectedMarket.state}`,
      filterState: {
        sort: { value: "globalrelevanceex" },
        price: { min: null, max: Math.floor(centsToDollars(selectedMarket.median_price)) },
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
        mf: { value: false },          // Uncheck Multi-Family
        lscmsn: { value: false },      // Uncheck Listing Status: Coming Soon
        lszp: { value: false },        // Uncheck Listing Status: Zillow Preview
        '55plus': { value: 'e' }       // Exclude 55+ Communities
      }
    };

    // Format the city and state for Zillow's strict URL slug requirements
    // e.g., "San Antonio", "TX" -> "san-antonio-tx"
    const citySlug = selectedMarket.city.toLowerCase().replace(/\s+/g, '-');
    const stateSlug = selectedMarket.state.toLowerCase();

    // Construct the direct region URL to bypass Zillow's cookie cache
    const url = `https://www.zillow.com/${citySlug}-${stateSlug}/?searchQueryState=${encodeURIComponent(JSON.stringify(queryObject))}`;

    window.open(url, '_blank');
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Market Search"
      maxWidth="2xl"
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {canEditMarkets && (
            <Button
              variant="neutral"
              outline
              onClick={onEditMarkets}
              data-testid="edit-markets-button"
            >
              Edit Markets
            </Button>
          )}
          <Button
            disabled={!selectedMarket}
            onClick={handleLaunch}
          >
            Launch Zillow Search
          </Button>
        </>
      }
    >
      {/* Quick-Select Zone: active market badges */}
      {activeMarkets.length > 0 && (
        <div class="mb-4">
          <p class="text-sm text-base-content/60 mb-2">Quick-Select Markets</p>
          <div class="flex flex-wrap gap-2">
            {activeMarkets.map((market) => {
              const cityName = market.city;
              return (
                <Badge
                  key={market.id}
                  size="lg"
                  variant={selectedMarketId === market.id ? 'primary' : 'outline'}
                  className="cursor-pointer"
                  onClick={() => handleSelectMarket(market.id)}
                >
                  {cityName}
                </Badge>
              );
            })}
          </div>
        </div>
      )}

      {/* Combobox Zone: search + filter list */}
      <FormField label="Search Markets" className="mb-4">
        <TextInput
          type="text"
          placeholder="Type to search markets..."
          value={searchQuery}
          onInput={(e: any) => setSearchQuery(e.currentTarget.value)}
        />
        {searchQuery && filteredMarkets.length > 0 && (
          <ul class="menu bg-base-200 rounded-box mt-2 max-h-40 overflow-y-auto">
            {filteredMarkets.map((market) => (
              <li key={market.id}>
                <button
                  type="button"
                  class={selectedMarketId === market.id ? 'active' : ''}
                  onClick={() => handleSelectMarket(market.id)}
                >
                  {`${market.city}, ${market.state}`}
                  {!market.is_active && (
                    <Badge variant="ghost" size="sm" className="ml-2">Inactive</Badge>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        {searchQuery && filteredMarkets.length === 0 && (
          <p class="text-sm text-base-content/40 mt-1">No markets match your search.</p>
        )}
      </FormField>

      {/* Selected market indicator */}
      {selectedMarket && (
        <div class="mb-4 p-3 bg-base-200 rounded-box">
          <p class="text-sm font-semibold">
            Selected Market: {`${selectedMarket.city}, ${selectedMarket.state}`}
          </p>
          <p class="text-xs text-base-content/60">
            Max Price: {formatPrice(centsToDollars(selectedMarket.median_price))}
          </p>
        </div>
      )}
    </Modal>
  );
}
