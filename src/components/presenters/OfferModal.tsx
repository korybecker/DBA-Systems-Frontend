import { useState, useEffect } from 'preact/hooks';

export interface OfferModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  prospectOrLeadId?: string;
  isProspect?: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onSend?: (price: string, email: string) => void;
  isGenerating?: boolean;
}

export function OfferModal({
  isOpen,
  defaultEmail = '',
  prospectOrLeadId,
  isProspect = false,
  onClose,
  onSuccess,
  onSend,
  isGenerating: externalIsGenerating = false,
}: OfferModalProps) {
  const [price, setPrice] = useState('');
  const [email, setEmail] = useState('');
  const [internalIsGenerating, setInternalIsGenerating] = useState(false);
  const [draftLeadId, setDraftLeadId] = useState<string | null>(null);

  const isGenerating = externalIsGenerating || internalIsGenerating;

  useEffect(() => {
    if (isOpen) {
      setEmail(defaultEmail);
      setPrice('');
      setDraftLeadId(null);
    }
  }, [isOpen, defaultEmail]);

  // Phase 1: Draft contract locally (upgrades Prospect -> Lead in 'Offer Generated')
  const handleGenerateDraft = async () => {
    if (!prospectOrLeadId || !price) return null;
    setInternalIsGenerating(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/api/documenso/draft-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          prospect_or_lead_id: prospectOrLeadId,
          is_prospect: isProspect,
          purchase_price: parseFloat(price),
          recipient_email: email,
        }),
      });

      if (!res.ok) throw new Error('Failed to create draft contract');
      const data = await res.json();
      setDraftLeadId(data.lead_id);
      return data.lead_id;
    } catch (err) {
      console.error('Draft generation failed:', err);
      return null;
    } finally {
      setInternalIsGenerating(false);
    }
  };

  // Phase 2: Send offer email to seller (upgrades Lead -> 'Offer Submitted')
  const handleSendOffer = async () => {
    // If parent passed explicit onSend handler (PowerDialerContainer LOI generator), execute it
    if (onSend) {
      onSend(price, email);
      return;
    }

    setInternalIsGenerating(true);
    try {
      const activeLeadId = draftLeadId || (await handleGenerateDraft());
      if (!activeLeadId) throw new Error('No lead ID available for sending offer');

      const token = localStorage.getItem('access_token');
      const res = await fetch('/api/documenso/send-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          lead_id: activeLeadId,
          recipient_email: email,
        }),
      });

      if (!res.ok) throw new Error('Failed to send offer');

      if (onSuccess) {
        onSuccess();
      } else {
        onClose();
      }
    } catch (err) {
      console.error('Send offer failed:', err);
    } finally {
      setInternalIsGenerating(false);
    }
  };

  // If user exits modal after entering a price, ensure draft contract is created and saved
  const handleClose = () => {
    if (price && !draftLeadId && prospectOrLeadId) {
      handleGenerateDraft();
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div class="modal modal-open" role="dialog">
      <div class="modal-box">
        <button
          class="btn btn-sm btn-circle btn-ghost absolute right-2 top-2"
          onClick={handleClose}
          disabled={isGenerating}
        >
          ✕
        </button>
        <h3 class="font-bold text-lg mb-4">⚡ Send Cash Offer</h3>

        <div class="space-y-4">
          <div class="form-control">
            <label class="label">
              <span class="label-text font-semibold">Purchase Price (Cash)</span>
            </label>
            <input
              type="number"
              class="input input-bordered w-full"
              placeholder="e.g. 150000"
              value={price}
              onInput={(e: any) => setPrice(e.target.value)}
              disabled={isGenerating}
            />
          </div>

          <div class="form-control">
            <label class="label">
              <span class="label-text font-semibold">Recipient Email</span>
            </label>
            <input
              type="email"
              class="input input-bordered w-full"
              placeholder="seller@example.com"
              value={email}
              onInput={(e: any) => setEmail(e.target.value)}
              disabled={isGenerating}
            />
          </div>
        </div>

        <div class="modal-action">
          <button class="btn btn-ghost" onClick={handleClose} disabled={isGenerating}>
            Cancel
          </button>
          <button
            class="btn btn-success"
            onClick={handleSendOffer}
            disabled={!price || !email || isGenerating}
          >
            {isGenerating ? <span class="loading loading-spinner loading-sm"></span> : 'Send Offer'}
          </button>
        </div>
      </div>
      <div
        class="modal-backdrop"
        onClick={!isGenerating ? handleClose : undefined}
      ></div>
    </div>
  );
}