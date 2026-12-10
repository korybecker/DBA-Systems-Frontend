/**
 * frontend/src/components/presenters/BuyerDetailsModal.tsx
 *
 * Read-only buyer profile modal for the Buyers dialer page (/buyers).
 * Shows every buyer field (contact, type, reach, markets, source, Facebook
 * profile link, dialer queue, attempt/contact timestamps) and embeds the
 * shared CallHistory widget so an operator can play recordings. The Edit
 * affordance is admin-only; dialer operators get the read-only profile.
 * Pure props-only UI built on the ui/ design-system primitives.
 */

import { Badge, Button, Modal, type BadgeVariant } from '../ui';
import { CallHistory } from '../common/CallHistory';
import { FacebookIcon } from '../common/FacebookIcon';
import { formatBuyerMarket, formatDateTime } from '../../lib/format';
import { buyerSourceLabel } from '../../hooks/useBuyers';
import type { Buyer } from '../../lib/types';
import type { CallLog } from '../../api/client';

interface BuyerDetailsModalProps {
  isOpen: boolean;
  buyer: Buyer | null;
  onClose: () => void;
  /** Human-readable queue name for the buyer's current list. */
  listName?: string;
  /** Opens the shared editor form for the buyer shown here (admin only). */
  onEdit: () => void;
  canEdit: boolean;
  loadCallLogs: (params: {
    leadId?: string | null;
    agentId?: string | null;
    buyerId?: string | null;
  }) => Promise<CallLog[]>;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
}

const SOURCE_BADGE_VARIANT: Record<Buyer['source'], BadgeVariant> = {
  manual: 'neutral',
  public_form: 'success',
  dialer: 'primary',
  facebook: 'info',
  import: 'neutral',
};

// Defensive XSS guard: only render http(s) profile links, never arbitrary
// stored text as an href.
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

export function BuyerDetailsModal({
  isOpen,
  buyer,
  onClose,
  onEdit,
  canEdit,
  listName,
  loadCallLogs,
  createRecordingAudioUrl,
}: BuyerDetailsModalProps) {
  if (!isOpen || !buyer) return null;

  const sourceVariant = SOURCE_BADGE_VARIANT[buyer.source] ?? 'neutral';
  const facebookUrl = buyer.facebook_url && isHttpUrl(buyer.facebook_url) ? buyer.facebook_url : null;

  return (
    <Modal open={isOpen} onClose={onClose} maxWidth="3xl" testId="buyer-details-modal">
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
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Buyer list</span>
            <p class="font-medium">{listName || buyer.list_id || '—'}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">No Answer count</span>
            <p class="font-medium">{buyer.no_answer_count}</p>
          </div>
          <div>
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Last contacted</span>
            <p class="font-medium">
              {buyer.last_contacted_at ? formatDateTime(buyer.last_contacted_at) : '—'}
            </p>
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

      <div class="border-t border-base-300 pt-4">
        <h3 class="font-semibold mb-2">Call History</h3>
        <p class="text-xs text-base-content/50 mb-2">
          Recordings load on demand and are played through your authenticated session.
        </p>
        <CallHistory
          buyerId={buyer.id}
          loadCallLogs={loadCallLogs}
          createRecordingAudioUrl={createRecordingAudioUrl}
        />
      </div>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        {canEdit && (
          <Button variant="primary" onClick={onEdit} data-testid="buyer-details-edit-button">
            Edit Buyer
          </Button>
        )}
      </div>
    </Modal>
  );
}
