/**
 * frontend/src/components/presenters/BuyerDetailsModal.tsx
 *
 * Read-only buyer profile modal for the admin Buyers page (/admin/buyers).
 * Shows every buyer field (contact, type, reach, markets, source, Facebook
 * profile link, timestamps) and offers an Edit affordance that hands control
 * back to the shared create/edit form. Pure props-only UI built on the ui/
 * design-system primitives (theme-safe colors only).
 */

import { Badge, Button, Modal, type BadgeVariant } from '../ui';
import { FacebookIcon } from '../common/FacebookIcon';
import { formatBuyerMarket, formatDateTime } from '../../lib/format';
import { buyerSourceLabel } from '../../hooks/useBuyers';
import type { Buyer } from '../../lib/types';

interface BuyerDetailsModalProps {
  isOpen: boolean;
  buyer: Buyer | null;
  onClose: () => void;
  /** Opens the shared editor form for the buyer shown here. */
  onEdit: () => void;
}

const SOURCE_BADGE_VARIANT: Record<Buyer['source'], BadgeVariant> = {
  manual: 'neutral',
  public_form: 'success',
  dialer: 'primary',
  facebook: 'info',
};

// Defensive XSS guard: only render http(s) profile links, never arbitrary
// stored text as an href.
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

export function BuyerDetailsModal({ isOpen, buyer, onClose, onEdit }: BuyerDetailsModalProps) {
  if (!isOpen || !buyer) return null;

  const sourceVariant = SOURCE_BADGE_VARIANT[buyer.source] ?? 'neutral';
  const facebookUrl = buyer.facebook_url && isHttpUrl(buyer.facebook_url) ? buyer.facebook_url : null;

  return (
    <Modal open={isOpen} onClose={onClose} maxWidth="2xl" testId="buyer-details-modal">
      <div class="mb-6">
        <h2 class="font-bold text-xl mb-1 flex items-center justify-between gap-3">
          <span class="truncate" title={buyer.full_name}>{buyer.full_name}</span>
          <Badge variant={sourceVariant} className="shrink-0">
            {buyer.source === 'facebook' && <FacebookIcon size={12} class="mr-1" />}
            {buyerSourceLabel(buyer.source)}
          </Badge>
        </h2>
        <p class="text-xs text-base-content/60 uppercase tracking-wider mb-4">Buyer Profile</p>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Phone</span>
            <p class="font-medium">{buyer.phone || '—'}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Email</span>
            <p class="font-medium break-words">{buyer.email || '—'}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Type</span>
            <p class="font-medium">{buyer.buyer_type === 'developer' ? 'Developer' : 'Buyer'}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Reach</span>
            <p class="font-medium">{buyer.is_nationwide ? 'Nationwide' : 'Selected markets'}</p>
          </div>
          <div class="sm:col-span-2">
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Markets</span>
            <div class="mt-1">
              {buyer.is_nationwide ? (
                <Badge variant="warning" size="sm">Nationwide</Badge>
              ) : buyer.markets.length === 0 ? (
                <span class="text-base-content/50 italic">No markets</span>
              ) : (
                <div class="flex flex-wrap gap-1">
                  {buyer.markets.map((market) => (
                    <Badge key={market.id} variant="info" size="sm">
                      {formatBuyerMarket(market)}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Source</span>
            <p class="font-medium">{buyerSourceLabel(buyer.source)}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Facebook</span>
            {facebookUrl ? (
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open Facebook profile in a new tab"
                class="font-medium text-info inline-flex items-center gap-1 hover:underline"
              >
                <FacebookIcon size={14} />
                View profile ↗
              </a>
            ) : (
              <p class="font-medium">—</p>
            )}
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Added</span>
            <p class="font-medium">{formatDateTime(buyer.created_at)}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Updated</span>
            <p class="font-medium">{formatDateTime(buyer.updated_at)}</p>
          </div>
        </div>
      </div>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button variant="primary" onClick={onEdit} data-testid="buyer-details-edit-button">
          Edit Buyer
        </Button>
      </div>
    </Modal>
  );
}
