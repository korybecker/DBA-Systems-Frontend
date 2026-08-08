import { useState, useEffect } from 'preact/hooks';

export interface OfferModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  prospectOrLeadId?: string;
  dialerSource?: 'prospects' | 'agents';
  onClose: () => void;
  onSuccess?: () => void;
  isGenerating?: boolean;
}

export function OfferModal({
  isOpen,
  defaultEmail = '',
  prospectOrLeadId,
  dialerSource = 'prospects',
  onClose,
  onSuccess,
  isGenerating: externalIsGenerating = false,
}: OfferModalProps) {
  const [price, setPrice] = useState('');
  const [email, setEmail] = useState('');
  const [internalIsGenerating, setInternalIsGenerating] = useState(false);

  const isGenerating = externalIsGenerating || internalIsGenerating;

  useEffect(() => {
    if (isOpen) {
      setEmail(defaultEmail);
      setPrice('');
    }
  }, [isOpen, defaultEmail]);

  const handleSendOffer = async () => {
    if (!prospectOrLeadId || !price || !email) return;
    setInternalIsGenerating(true);

    try {
      const token = localStorage.getItem('access_token');
      
      // Step 1: Draft contract
      const draftRes = await fetch('/api/documenso/draft-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          prospect_or_lead_id: prospectOrLeadId,
          dialer_source: dialerSource,
          purchase_price: parseFloat(price),
          recipient_email: email,
        }),
      });

      if (!draftRes.ok) throw new Error('Failed to draft contract');
      const draftData = await draftRes.json();

      // Step 2: Send via Documenso immediately while caller is on the line
      const sendRes = await fetch('/api/documenso/send-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          lead_id: draftData.lead_id,
          recipient_email: email,
        }),
      });

      if (!sendRes.ok) throw new Error('Failed to dispatch Documenso offer');

      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      console.error('Send offer failed:', err);
    } finally {
      setInternalIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div class="modal modal-open" role="dialog">
      <div class="modal-box">
        <button class="btn btn-sm btn-circle btn-ghost absolute right-2 top-2" onClick={onClose} disabled={isGenerating}>✕</button>
        <h3 class="font-bold text-lg mb-4">
          ⚡ Send {dialerSource === 'agents' ? 'On-Market Agent' : 'Direct Cash'} Offer
        </h3>

        <div class="space-y-4">
          <div class="form-control">
            <label class="label"><span class="label-text font-semibold">Purchase Price ($)</span></label>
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
            <label class="label"><span class="label-text font-semibold">Recipient Email</span></label>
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
          <button class="btn btn-ghost" onClick={onClose} disabled={isGenerating}>Cancel</button>
          <button class="btn btn-success" onClick={handleSendOffer} disabled={!price || !email || isGenerating}>
            {isGenerating ? <span class="loading loading-spinner loading-sm"></span> : 'Send Offer Now'}
          </button>
        </div>
      </div>
      <div class="modal-backdrop" onClick={!isGenerating ? onClose : undefined}></div>
    </div>
  );
}