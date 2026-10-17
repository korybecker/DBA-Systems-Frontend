/**
 * frontend/src/components/presenters/EditMarketsModal.tsx
 *
 * DaisyUI modal for full market CRUD (create / update / activate / soft-delete).
 * Reached from the Market Search modal on the Agents page, and links back to it.
 * Pure props-only UI: all persistence and data loading live in hooks/useAgents.ts.
 * Built on the unified ui/ design-system primitives (theme-safe colors only).
 */

import { useEffect, useState } from 'preact/hooks';
import type { Market, MarketPayload } from '../../lib/types';
import { centsToDollars } from '../../lib/format';
import { Alert, Button, EmptyState, FormField, Modal, SelectInput, TextInput, Toggle } from '../ui';

export interface EditMarketsModalProps {
  isOpen: boolean;
  markets: Market[];
  onClose: () => void;
  onBackToSearch: () => void;
  onCreate: (data: MarketPayload) => Promise<void>;
  onUpdate: (marketId: string, data: MarketPayload) => Promise<void>;
  onDelete: (marketId: string) => Promise<void>;
}

/** US state options for the market picker (backend requires 2 uppercase letters). */
const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL',
  'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT',
  'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI',
  'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

/**
 * Cents (storage/wire) → dollars for the form input. The shared centsToDollars
 * returns a number; the input needs a string, and prices are whole dollars.
 */
function formatPriceInput(cents: number): string {
  return String(Math.round(centsToDollars(cents)));
}

/**
 * Dollars (form input) → cents (storage/wire). This is the inverse parser used
 * only by this form; it has no shared lib/format.ts counterpart (the lib module
 * owns display formatting, not input parsing).
 */
function dollarsToCents(dollars: string): number {
  const parsed = Number(dollars);
  if (!Number.isFinite(parsed) || parsed < 0) return NaN;
  return Math.round(parsed * 100);
}

interface MarketRowEditorProps {
  market: Market;
  busy: boolean;
  onSave: (data: MarketPayload) => Promise<void>;
  onDelete: () => Promise<void>;
}

/** One editable market row (local draft state, commit on Save). */
function MarketRowEditor({ market, busy, onSave, onDelete }: MarketRowEditorProps) {
  const [city, setCity] = useState(market.city);
  const [state, setState] = useState(market.state);
  const [price, setPrice] = useState(formatPriceInput(market.median_price));
  const [isActive, setIsActive] = useState(market.is_active);

  // Re-sync the draft when the underlying market changes (refetch after save).
  useEffect(() => {
    setCity(market.city);
    setState(market.state);
    setPrice(formatPriceInput(market.median_price));
    setIsActive(market.is_active);
  }, [market.id, market.city, market.state, market.median_price, market.is_active]);

  const cents = dollarsToCents(price);
  const dirty =
    city.trim() !== market.city ||
    state !== market.state ||
    cents !== market.median_price ||
    isActive !== market.is_active;
  const valid = city.trim().length > 0 && state.length === 2 && Number.isFinite(cents);

  return (
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-3 bg-base-200 rounded-box">
      <div class="sm:col-span-4">
        <FormField label="City">
          <TextInput
            type="text"
            value={city}
            onInput={(e: any) => setCity(e.currentTarget.value)}
            data-testid={`market-city-${market.id}`}
          />
        </FormField>
      </div>
      <div class="sm:col-span-2">
        <FormField label="State">
          <SelectInput
            value={state}
            onChange={(e: any) => setState(e.currentTarget.value)}
            data-testid={`market-state-${market.id}`}
          >
            {!US_STATES.includes(state) && <option value={state}>{state}</option>}
            {US_STATES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </SelectInput>
        </FormField>
      </div>
      <div class="sm:col-span-3">
        <FormField label="Median Price ($)">
          <TextInput
            type="number"
            min="0"
            step="1000"
            value={price}
            onInput={(e: any) => setPrice(e.currentTarget.value)}
            data-testid={`market-price-${market.id}`}
          />
        </FormField>
      </div>
      <div class="sm:col-span-2">
        <Toggle
          label="Active"
          checked={isActive}
          onChange={setIsActive}
          size="sm"
          testId={`market-active-${market.id}`}
        />
      </div>
      <div class="sm:col-span-1 flex gap-1">
        <Button
          size="sm"
          loading={busy}
          disabled={!dirty || !valid}
          onClick={() =>
            onSave({
              city: city.trim(),
              state,
              median_price: cents,
              is_active: isActive,
            })
          }
          data-testid={`market-save-${market.id}`}
        >
          Save
        </Button>
        <Button
          size="sm"
          variant="error"
          outline
          disabled={busy}
          onClick={onDelete}
          data-testid={`market-delete-${market.id}`}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

export function EditMarketsModal(props: EditMarketsModalProps) {
  const { isOpen, markets, onClose, onBackToSearch, onCreate, onUpdate, onDelete } = props;

  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // New-market draft
  const [newCity, setNewCity] = useState('');
  const [newState, setNewState] = useState('TN');
  const [newPrice, setNewPrice] = useState('');
  const [newActive, setNewActive] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setBusyId(null);
    setNewCity('');
    setNewState('TN');
    setNewPrice('');
    setNewActive(false);
  }, [isOpen]);

  const newCents = dollarsToCents(newPrice);
  const newValid = newCity.trim().length > 0 && newPrice !== '' && Number.isFinite(newCents);

  const handleCreate = async () => {
    if (!newValid) return;
    setBusyId('new');
    setError(null);
    try {
      await onCreate({
        city: newCity.trim(),
        state: newState,
        median_price: newCents,
        is_active: newActive,
      });
      setNewCity('');
      setNewPrice('');
      setNewActive(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create market');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdate = async (marketId: string, data: MarketPayload) => {
    setBusyId(marketId);
    setError(null);
    try {
      await onUpdate(marketId, data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update market');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (marketId: string, label: string) => {
    if (!confirm(`Delete the market "${label}"? It will be removed from Market Search.`)) return;
    setBusyId(marketId);
    setError(null);
    try {
      await onDelete(marketId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete market');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Edit Markets"
      maxWidth="3xl"
      testId="edit-markets-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="neutral" outline onClick={onBackToSearch} data-testid="back-to-market-search">
            Back to Market Search
          </Button>
        </>
      }
    >
      {error && (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      )}

      {/* Add market */}
      <section class="mb-5">
        <h4 class="font-semibold mb-2">Add a Market</h4>
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div class="sm:col-span-4">
            <FormField label="City">
              <TextInput
                type="text"
                placeholder="Nashville"
                value={newCity}
                onInput={(e: any) => setNewCity(e.currentTarget.value)}
                data-testid="new-market-city"
              />
            </FormField>
          </div>
          <div class="sm:col-span-2">
            <FormField label="State">
              <SelectInput
                value={newState}
                onChange={(e: any) => setNewState(e.currentTarget.value)}
                data-testid="new-market-state"
              >
                {US_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </SelectInput>
            </FormField>
          </div>
          <div class="sm:col-span-3">
            <FormField label="Median Price ($)">
              <TextInput
                type="number"
                min="0"
                step="1000"
                placeholder="250000"
                value={newPrice}
                onInput={(e: any) => setNewPrice(e.currentTarget.value)}
                data-testid="new-market-price"
              />
            </FormField>
          </div>
          <div class="sm:col-span-2">
            <Toggle
              label="Active"
              checked={newActive}
              onChange={setNewActive}
              size="sm"
              testId="new-market-active"
            />
          </div>
          <div class="sm:col-span-1">
            <Button
              size="sm"
              loading={busyId === 'new'}
              disabled={!newValid}
              onClick={handleCreate}
              data-testid="new-market-add"
            >
              Add
            </Button>
          </div>
        </div>
      </section>

      {/* Existing markets */}
      <section>
        <h4 class="font-semibold mb-2">Markets ({markets.length})</h4>
        {markets.length === 0 ? (
          <EmptyState testId="edit-markets-empty">
            No markets yet. Add one above.
          </EmptyState>
        ) : (
          <div class="flex flex-col gap-2 max-h-96 overflow-y-auto pr-1">
            {markets.map((market) => (
              <MarketRowEditor
                key={market.id}
                market={market}
                busy={busyId === market.id}
                onSave={(data) => handleUpdate(market.id, data)}
                onDelete={() => handleDelete(market.id, `${market.city}, ${market.state}`)}
              />
            ))}
          </div>
        )}
      </section>
    </Modal>
  );
}
