/**
 * frontend/src/components/presenters/MarketSearchModal.tsx
 *
 * DaisyUI modal for the Market Search Engine.
 * Displays active markets as quick-select badges, a combobox for filtering,
 * and a Launch button that opens Zillow with the selected market's filters.
 */

import { useState, useEffect } from 'preact/hooks';
import type { Market } from '../../lib/types';

export interface MarketSearchModalProps {
  isOpen: boolean;
  markets: Market[];
  onClose: () => void;
}

export function MarketSearchModal(props: MarketSearchModalProps) {
  const { isOpen, markets, onClose } = props;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMarketId, setSelectedMarketId] = useState<string | null>(null);

  // Sticky state: read dba_active_market from localStorage on mount
  useEffect(() => {
    if (isOpen) {
      const stored = localStorage.getItem('dba_active_market');
      if (stored) {
        setSelectedMarketId(stored);
      }
    }
  }, [isOpen]);

  // When a market is selected, persist to localStorage
  const handleSelectMarket = (marketId: string) => {
    setSelectedMarketId(marketId);
    localStorage.setItem('dba_active_market', marketId);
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
        price: { max: Math.floor(selectedMarket.median_price / 100) },
        doz: { value: "90" },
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
        apco: { value: false }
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

  if (!isOpen) {
    return null;
  }

  return (
    <div class="modal modal-open" role="dialog" aria-modal="true">
      <div class="modal-box max-w-2xl">
        <h3 class="font-bold text-lg mb-4">Market Search</h3>

        {/* Quick-Select Zone: active market badges */}
        {activeMarkets.length > 0 && (
          <div class="mb-4">
            <p class="text-sm text-gray-500 mb-2">Quick-Select Markets</p>
            <div class="flex flex-wrap gap-2">
              {activeMarkets.map((market) => {
                const cityName = market.city;
                return (
                  <span
                    key={market.id}
                    class={`badge badge-lg cursor-pointer ${
                      selectedMarketId === market.id
                        ? 'badge-primary'
                        : 'badge-outline'
                    }`}
                    onClick={() => handleSelectMarket(market.id)}
                  >
                    {cityName}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Combobox Zone: search + filter list */}
        <div class="form-control mb-4">
          <label class="label">
            <span class="label-text">Search Markets</span>
          </label>
          <input
            type="text"
            class="input input-bordered w-full"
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
                      <span class="badge badge-ghost badge-sm ml-2">Inactive</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searchQuery && filteredMarkets.length === 0 && (
            <p class="text-sm text-gray-400 mt-1">No markets match your search.</p>
          )}
        </div>

        {/* Selected market indicator */}
        {selectedMarket && (
          <div class="mb-4 p-3 bg-base-200 rounded-box">
            <p class="text-sm font-semibold">
              Selected Market: {`${selectedMarket.city}, ${selectedMarket.state}`}
            </p>
            <p class="text-xs text-gray-500">
              Max Price: ${(selectedMarket.median_price / 100).toLocaleString()}
            </p>
          </div>
        )}

        <div class="modal-action">
          <button type="button" class="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            class="btn btn-primary"
            disabled={!selectedMarket}
            onClick={handleLaunch}
          >
            Launch Zillow Search
          </button>
        </div>
      </div>
      <div class="modal-backdrop" onClick={onClose}></div>
    </div>
  );
}
