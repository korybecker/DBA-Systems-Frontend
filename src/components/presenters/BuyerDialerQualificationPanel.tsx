/**
 * frontend/src/components/presenters/BuyerDialerQualificationPanel.tsx
 *
 * Compact investor qualification form for the buyer power dialer (Task 1.1,
 * requirement 10). Saves through PATCH /api/buyers/{id} without disturbing the
 * active call, queue index, notes draft or navigation history; the buyer
 * profile link opens in a new tab so queue state survives.
 */

import { useEffect, useState } from 'preact/hooks';
import { Alert, Badge, Button } from '../ui';
import {
  BuyerQualificationForm,
  buyerQualificationDraftToPayload,
  type BuyerQualificationDraft,
} from './BuyerQualificationForm';
import {
  buyerAvailabilityBadgeVariant,
  buyerPurchasingAvailabilityLabel,
  buyerQualificationStatusBadgeVariant,
  buyerQualificationStatusLabel,
} from '../../hooks/useBuyers';
import type { BuyerPayload } from '../../lib/types';

export interface BuyerDialerQualificationPanelProps {
  buyerId: string;
  /** Saved qualification snapshot for the current buyer (from the queue entity). */
  profile: BuyerQualificationDraft;
  /** Persist compact qualification changes; must not advance the queue. */
  onSave: (updates: Partial<BuyerPayload>) => Promise<void>;
  /** Explicit authorized verification action. */
  onVerify: (note?: string) => Promise<void>;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — fall through to the raw message.
  }
  return err.message;
}

export function BuyerDialerQualificationPanel({
  buyerId,
  profile,
  onSave,
  onVerify,
}: BuyerDialerQualificationPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [draft, setDraft] = useState<BuyerQualificationDraft>(profile);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Re-sync only when the buyer changes or the saved snapshot actually changes
  // (parent re-renders during a call must never clobber unsaved typing).
  const profileSignature = JSON.stringify(profile);
  useEffect(() => {
    setDraft(profile);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buyerId, profileSignature]);

  useEffect(() => {
    setNotice(null);
    setError(null);
  }, [buyerId]);

  const savedStatus = profile.qualification_status ?? 'unqualified';
  const savedAvailability = profile.purchasing_availability ?? 'unknown';
  const isVerified = savedStatus === 'verified';

  const handleSave = async () => {
    if (saving || verifying) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await onSave(buyerQualificationDraftToPayload(draft, false));
      setNotice('Qualification saved for this investor.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save qualification.'));
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    if (saving || verifying) return;
    if (
      !confirm(
        'Verify this investor? This records proof-of-funds verification with your operator identity in the audit history. Vendor-imported data never counts as verification.',
      )
    ) {
      return;
    }
    setVerifying(true);
    setError(null);
    setNotice(null);
    try {
      await onVerify();
      setNotice('Investor verified — proof of funds recorded.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to verify investor.'));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section
      class="rounded-box border border-base-300 bg-base-200/30 p-3 text-left"
      data-testid="dialer-buyer-qualification"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <h3 class="text-sm font-semibold text-base-content/80">Investor qualification</h3>
          <Badge
            variant={buyerQualificationStatusBadgeVariant(savedStatus)}
            size="sm"
            testId="dialer-buyer-saved-status"
          >
            {buyerQualificationStatusLabel(savedStatus)}
          </Badge>
          <Badge
            variant={buyerAvailabilityBadgeVariant(savedAvailability)}
            size="sm"
            testId="dialer-buyer-saved-availability"
          >
            {buyerPurchasingAvailabilityLabel(savedAvailability)}
          </Badge>
        </div>
        <div class="flex items-center gap-2">
          <a
            href={`/buyers/${encodeURIComponent(buyerId)}`}
            target="_blank"
            rel="noopener noreferrer"
            class="link link-info text-xs"
            data-testid="dialer-buyer-profile-link"
          >
            Open profile ↗
          </a>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            data-testid="dialer-buyer-qualification-toggle"
          >
            {expanded ? 'Hide' : 'Qualify'}
          </Button>
        </div>
      </div>

      {expanded && (
        <div class="mt-2.5 space-y-2.5">
          <BuyerQualificationForm
            draft={draft}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            compact
            disabled={saving || verifying}
            idPrefix="dialer-qualification"
          />
          {error && (
            <Alert variant="error" className="text-sm py-1.5" testId="dialer-qualification-error">
              {error}
            </Alert>
          )}
          {notice && (
            <Alert variant="success" className="text-sm py-1.5" testId="dialer-qualification-notice">
              {notice}
            </Alert>
          )}
          <div class="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleSave}
              loading={saving}
              disabled={verifying}
              data-testid="dialer-qualification-save"
            >
              Save qualification
            </Button>
            <Button
              variant={isVerified ? 'neutral' : 'success'}
              size="sm"
              outline
              onClick={handleVerify}
              loading={verifying}
              disabled={saving}
              data-testid="dialer-qualification-verify"
            >
              {isVerified ? 'Re-verify investor' : 'Verify investor'}
            </Button>
            <span class="text-xs text-base-content/50">
              Saving does not change the dialing queue or call.
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
