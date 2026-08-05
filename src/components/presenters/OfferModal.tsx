import { useState, useEffect } from 'preact/hooks';

interface OfferModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  onClose: () => void;
  onSend: (price: string, email: string) => void;
  isGenerating: boolean;
}

export function OfferModal({ isOpen, defaultEmail = '', onClose, onSend, isGenerating }: OfferModalProps) {
  const [price, setPrice] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (isOpen) {
      setEmail(defaultEmail);
      setPrice('');
    }
  }, [isOpen, defaultEmail]);

  if (!isOpen) return null;

  return (
    <div class="modal modal-open" role="dialog">
      <div class="modal-box">
        <button 
          class="btn btn-sm btn-circle btn-ghost absolute right-2 top-2" 
          onClick={onClose}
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
          <button class="btn btn-ghost" onClick={onClose} disabled={isGenerating}>
            Cancel
          </button>
          <button 
            class="btn btn-success" 
            onClick={() => onSend(price, email)}
            disabled={!price || !email || isGenerating}
          >
            {isGenerating ? <span class="loading loading-spinner loading-sm"></span> : 'Generate & Send'}
          </button>
        </div>
      </div>
      <div class="modal-backdrop" onClick={!isGenerating ? onClose : undefined}></div>
    </div>
  );
}