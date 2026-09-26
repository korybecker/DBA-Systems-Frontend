/**
 * frontend/src/components/presenters/OwnerCard.tsx
 *
 * Owner card for the Lead Detail page.
 *
 * Off-market leads — Meta/Facebook ad leads and prospects (campaign-list
 * sellers) — have no listing agent. For those, the Agent / Broker card is
 * replaced by this card so the operator sees the seller's direct contact
 * details (name + click-to-call phone + in-app Text link) instead of an empty
 * "Direct to Seller" placeholder. Owner name/phone are populated by the Meta
 * leadgen ingest, the website cash-offer signup, and the unknown-caller
 * fallback in the Twilio voice webhook.
 *
 * Pure presenter: props only, no state or side effects.
 */

import type { Lead } from '../../lib/types';
import { Link } from 'wouter-preact';
import { CallButton } from '../common/CallButton';
import { Card, CardBody, CardTitle } from '../ui';

export interface OwnerCardProps {
  lead: Lead;
}

export function OwnerCard({ lead }: OwnerCardProps) {
  const hasContact = Boolean(lead.owner_name || lead.owner_phone);

  return (
    <Card testId="owner-card">
      <CardBody>
        <CardTitle>Owner</CardTitle>
        {hasContact ? (
          <>
            <p class="font-semibold text-xl" data-testid="owner-name">
              {lead.owner_name || 'Unknown owner'}
            </p>
            {lead.owner_phone ? (
              <div class="mt-3 flex flex-col gap-2">
                <CallButton
                  phoneNumber={lead.owner_phone}
                  label={lead.owner_phone}
                  className="btn-outline w-full"
                  metadata={{ leadId: lead.id }}
                />
                {/* In-app text thread for the seller (mirrors AgentCard). The
                    deep link opens /messages on the prospect's conversation;
                    the SMS entity kind is 'prospect'. */}
                <Link
                  href={`/messages?contact=prospect:${encodeURIComponent(lead.id)}&name=${encodeURIComponent(lead.owner_name || lead.owner_phone)}&phone=${encodeURIComponent(lead.owner_phone)}`}
                  class="btn btn-sm btn-outline w-full"
                  data-testid="owner-text-btn"
                >
                  💬 Text
                </Link>
              </div>
            ) : (
              <p class="text-base-content/60 mt-2">No phone number on file</p>
            )}
          </>
        ) : (
          <p class="text-base-content/60 italic" data-testid="owner-empty">
            No owner contact information
          </p>
        )}
      </CardBody>
    </Card>
  );
}
