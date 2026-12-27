/**
 * frontend/src/components/presenters/QualifyLeadsModal.tsx
 *
 * Agent power-dialer "Qualify to Lead" listing picker.
 *
 * When the dialed agent has one or more pocket listings (leads in the
 * 'Agent Listing' kanban stage), pressing Qualify to Lead opens this modal so
 * the operator chooses which listings advance onto the Leads pipeline
 * ('Ingested'). Listings left unchecked stay off the pipeline, and the agent
 * itself is always moved to Active Relationships by the container after confirmation.
 *
 * Pure presenter: all state and handlers are owned by PowerDialerContainer.
 */

import type { Lead } from '../../lib/types';
import { formatPrice } from '../../lib/format';
import { Button, Modal } from '../ui';

export interface QualifyLeadsModalProps {
  isOpen: boolean;
  /** Pocket listings available to send (already filtered to 'Agent Listing'). */
  listings: Lead[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onConfirm: () => void;
  onClose: () => void;
  isSubmitting: boolean;
}

export function QualifyLeadsModal({
  isOpen,
  listings,
  selectedIds,
  onToggle,
  onSelectAll,
  onClearAll,
  onConfirm,
  onClose,
  isSubmitting,
}: QualifyLeadsModalProps) {
  const selectedCount = selectedIds.length;
  const allSelected = listings.length > 0 && selectedCount === listings.length;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      lockClose={isSubmitting}
      title="Send Listings to Leads"
      maxWidth="lg"
      testId="qualify-leads-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant="success"
            onClick={onConfirm}
            loading={isSubmitting}
            disabled={isSubmitting}
          >
            {selectedCount > 0
              ? `Send ${selectedCount} to Leads`
              : 'Move Agent to Active Relationships'}
          </Button>
        </>
      }
    >
      <p class="text-sm text-base-content/70 mb-3">
        Choose which of this agent's listings should move onto the Leads pipeline. The agent
        relationship is set to <span class="font-semibold">Active Relationships</span> either way.
      </p>

      {listings.length === 0 ? (
        <p class="text-sm text-base-content/60 italic">No pocket listings to send.</p>
      ) : (
        <>
          <div class="flex items-center gap-2 mb-2">
            <Button size="xs" variant="ghost" outline onClick={allSelected ? onClearAll : onSelectAll} disabled={isSubmitting}>
              {allSelected ? 'Clear all' : 'Select all'}
            </Button>
            <span class="text-xs text-base-content/50">
              {selectedCount} of {listings.length} selected
            </span>
          </div>

          <ul class="menu menu-sm bg-base-100 border border-base-300 rounded-box max-h-72 overflow-auto w-full">
            {listings.map((listing) => (
              <li key={listing.id}>
                <label class="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    class="checkbox checkbox-sm"
                    checked={selectedIds.includes(listing.id)}
                    onChange={() => onToggle(listing.id)}
                    disabled={isSubmitting}
                  />
                  <span class="flex flex-col min-w-0">
                    <span class="truncate font-medium">{listing.address}</span>
                    {listing.listed_price != null && listing.listed_price > 0 && (
                      <span class="text-xs text-base-content/50">{formatPrice(listing.listed_price)}</span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
