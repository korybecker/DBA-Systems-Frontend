/**
 * frontend/src/components/presenters/MarketSearchModal.tsx
 *
 * DaisyUI modal for the Market Search Engine.
 *
 * Displays active markets as quick-select badges, a platform picker, and a
 * Launch button. Each platform gets a default search URL built from the
 * market's city/state/median price. Admins can paste and save a working search
 * URL per market (the escape hatch for Realtor.com's filter grammar and
 * Redfin's numeric region IDs); the saved URL is used until replaced.
 *
 * Built on the unified ui/ design-system primitives (theme-safe colors only).
 */

import { useEffect, useState } from 'preact/hooks';
import type { Market, MarketPayload } from '../../lib/types';
import { useLocalStorageState } from '../../hooks/useLocalStorageState';
import { centsToDollars, formatPrice } from '../../lib/format';
import {
  SEARCH_PLATFORMS,
  buildDefaultPlatformSearchUrl,
  getSearchPlatform,
  isPlatformUrl,
  withPlatformOverride,
  type SearchPlatformId,
} from '../../lib/marketSearch';
import { Alert, Badge, Button, FormField, Modal, SelectInput, TextInput } from '../ui';

export interface MarketSearchModalProps {
  isOpen: boolean;
  markets: Market[];
  onClose: () => void;
  /** Switch to the Edit Markets modal (admin CRUD). */
  onEditMarkets: () => void;
  /** Only admins may mutate markets; hides the Edit button for everyone else. */
  canEditMarkets: boolean;
  /** Persist a platform URL override on the selected market. */
  onUpdateMarket?: (marketId: string, data: MarketPayload) => Promise<void>;
}

export function MarketSearchModal(props: MarketSearchModalProps) {
  const { isOpen, markets, onClose, onEditMarkets, canEditMarkets, onUpdateMarket } = props;

  const [searchQuery, setSearchQuery] = useState('');
  // Sticky state: dba_active_market persists across sessions via localStorage
  const [selectedMarketId, setSelectedMarketId] = useLocalStorageState<string | null>(
    'dba_active_market',
    null,
  );
  const [platformId, setPlatformId] = useLocalStorageState<string>(
    'dba_market_search_platform',
    'zillow',
  );
  const [overrideUrl, setOverrideUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedMarket = markets.find((m) => m.id === selectedMarketId);
  const selectedPlatform =
    getSearchPlatform(platformId) ?? SEARCH_PLATFORMS[0];
  const savedUrl =
    selectedMarket?.platform_config?.[selectedPlatform.id]?.search_url?.trim() || '';
  const defaultUrl = selectedMarket
    ? buildDefaultPlatformSearchUrl(selectedPlatform.id, selectedMarket)
    : null;
  const effectiveUrl = savedUrl || defaultUrl;

  // Keep the editable field in sync with the selected market/platform and with
  // the persisted override after a save round-trip.
  useEffect(() => {
    setOverrideUrl(savedUrl);
    setError('');
  }, [selectedMarket?.id, selectedPlatform.id, savedUrl]);

  const handleSelectMarket = (marketId: string) => {
    setSelectedMarketId(marketId);
    setSearchQuery('');
  };

  // Filter markets by search query (match against "City, State")
  const filteredMarkets = searchQuery
    ? markets.filter((m) =>
        `${m.city}, ${m.state}`.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : [];

  const activeMarkets = markets.filter((m) => m.is_active);

  const handleLaunch = () => {
    if (!selectedMarket) return;
    if (!effectiveUrl) {
      setError(
        selectedPlatform.id === 'redfin'
          ? 'Redfin needs a saved search URL or region ID for this market. Search Redfin manually, copy the URL, paste it below, and save.'
          : 'No search URL is available for this market/platform yet.',
      );
      return;
    }
    setError('');
    window.open(effectiveUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSaveOverride = async (urlOverride?: string) => {
    if (!selectedMarket || !onUpdateMarket) return;
    const nextUrl = (urlOverride ?? overrideUrl).trim();
    if (nextUrl && !isPlatformUrl(selectedPlatform.id, nextUrl)) {
      setError(`That URL is not a ${selectedPlatform.label} address.`);
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const platformConfig = withPlatformOverride(
        selectedMarket.platform_config,
        selectedPlatform.id as SearchPlatformId,
        nextUrl || null,
      );
      await onUpdateMarket(selectedMarket.id, {
        city: selectedMarket.city,
        state: selectedMarket.state,
        median_price: selectedMarket.median_price,
        is_active: selectedMarket.is_active,
        platform_config: platformConfig,
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save the search URL.');
    } finally {
      setIsSaving(false);
    }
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
          <Button disabled={!selectedMarket || !effectiveUrl} onClick={handleLaunch}>
            Launch {selectedPlatform.label} Search
          </Button>
        </>
      }
    >
      {/* Quick-Select Zone: active market badges */}
      {activeMarkets.length > 0 && (
        <div class="mb-4">
          <p class="text-sm text-base-content/60 mb-2">Quick-Select Markets</p>
          <div class="flex flex-wrap gap-2">
            {activeMarkets.map((market) => (
              <Badge
                key={market.id}
                size="lg"
                variant={selectedMarketId === market.id ? 'primary' : 'outline'}
                className="cursor-pointer"
                onClick={() => handleSelectMarket(market.id)}
              >
                {market.city}
              </Badge>
            ))}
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
                    <Badge variant="ghost" size="sm" className="ml-2">
                      Inactive
                    </Badge>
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

      <FormField label="Listing Platform" className="mb-2">
        <SelectInput
          value={selectedPlatform.id}
          onChange={(e: any) => setPlatformId(e.currentTarget.value)}
        >
          {SEARCH_PLATFORMS.map((platform) => (
            <option key={platform.id} value={platform.id}>
              {platform.label}
            </option>
          ))}
        </SelectInput>
      </FormField>
      <p class="text-xs text-base-content/60 mb-4">{selectedPlatform.contactNote}</p>

      {!selectedPlatform.supportsCapture && (
        <Alert variant="warning" className="mb-4">
          Redfin is launch-only: its listing pages expose the agent name and brokerage, not a
          listing-agent phone. The bookmarklet intentionally skips Redfin captures.
        </Alert>
      )}

      {selectedMarket && (
        <FormField
          label={canEditMarkets ? 'Search URL (saved override)' : 'Search URL'}
          className="mb-3"
        >
          {canEditMarkets ? (
            <TextInput
              type="text"
              value={overrideUrl}
              placeholder={defaultUrl || 'Paste a working search URL from this platform'}
              onInput={(e: any) => setOverrideUrl(e.currentTarget.value)}
              data-testid="market-platform-url"
            />
          ) : (
            <p class="text-xs break-all bg-base-200 rounded-box p-2">
              {effectiveUrl || 'No search URL configured.'}
            </p>
          )}
          <p class="text-xs text-base-content/50 mt-1">
            {savedUrl
              ? 'Custom URL saved for this market. Clear the field and save to return to the generated default.'
              : defaultUrl
                ? 'Generated from this market. Paste a working URL to override it permanently.'
                : 'No generated URL for this platform; paste a working URL.'}
          </p>
        </FormField>
      )}

      {canEditMarkets && selectedMarket && onUpdateMarket && (
        <div class="flex flex-wrap gap-2 mb-2">
          <Button
            variant="neutral"
            outline
            size="sm"
            disabled={isSaving}
            onClick={() => void handleSaveOverride()}
            data-testid="save-market-platform-url"
          >
            {isSaving ? 'Saving…' : 'Save URL for this market'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={isSaving || !savedUrl}
            onClick={() => {
              setOverrideUrl('');
              void handleSaveOverride('');
            }}
          >
            Reset to default
          </Button>
        </div>
      )}

      {error && (
        <Alert variant="error" className="mt-2">
          {error}
        </Alert>
      )}
    </Modal>
  );
}
