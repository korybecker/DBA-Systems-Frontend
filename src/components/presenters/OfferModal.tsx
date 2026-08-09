import { useState, useEffect } from 'preact/hooks';

export interface OfferModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  defaultSellerName?: string;
  defaultAgentName?: string;
  defaultAgentEmail?: string;
  prospectOrLeadId?: string;
  dialerSource?: 'prospects' | 'agents';
  onClose: () => void;
  onSuccess?: (message?: string) => void;
  isGenerating?: boolean;
}

type FieldErrors = Partial<Record<'price' | 'sellerName' | 'sellerEmail' | 'agentName' | 'agentEmail', string>>;

export function OfferModal({
  isOpen,
  defaultEmail = '',
  defaultSellerName = '',
  defaultAgentName = '',
  defaultAgentEmail = '',
  prospectOrLeadId,
  dialerSource = 'prospects',
  onClose,
  onSuccess,
  isGenerating: externalIsGenerating = false,
}: OfferModalProps) {
  const [price, setPrice] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [requireAgentSignature, setRequireAgentSignature] = useState(false);

  // Independent per-action pending states; the modal stays single-transaction
  // (both buttons + all inputs disable while either action is in flight).
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const isBusy = externalIsGenerating || isDrafting || isSending;

  useEffect(() => {
    if (isOpen) {
      // Prefill from the lead/agent record, but every field stays editable —
      // manual operator input is the authoritative source at send time.
      setSellerEmail(defaultEmail);
      setSellerName(defaultSellerName);
      setAgentName(defaultAgentName);
      setAgentEmail(defaultAgentEmail);
      setPrice('');
      setRequireAgentSignature(false);
      setFieldErrors({});
      setActionError(null);
    }
  }, [isOpen, defaultEmail, defaultSellerName, defaultAgentName, defaultAgentEmail]);

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const extractErrorMessage = async (res: Response, fallback: string): Promise<string> => {
    try {
      const data = await res.json();
      const detail = data?.detail;
      if (typeof detail === 'string') return detail;
      if (detail?.detail) return detail.detail;
      if (Array.isArray(data?.errors) && data.errors.length > 0) {
        return data.errors.map((e: any) => e.message || e).join(', ');
      }
    } catch {
      // Non-JSON error body — fall through to the generic message.
    }
    return `${fallback} (HTTP ${res.status})`;
  };

  // ── Action A: Email Draft PDF to Agent (Resend draft path) ──────────────
  const handleEmailDraft = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!agentEmail.trim()) errors.agentEmail = 'Agent email is required — the draft is delivered there.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !prospectOrLeadId) return;

    setIsDrafting(true);
    setActionError(null);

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
          dialer_source: dialerSource,
          purchase_price: parseFloat(price),
          seller_name: sellerName.trim() || undefined,
          seller_email: sellerEmail.trim() || undefined,
          agent_name: agentName.trim() || undefined,
          agent_email: agentEmail.trim(),
        }),
      });

      if (!res.ok) throw new Error(await extractErrorMessage(res, 'Failed to email draft'));
      const data = await res.json();

      if (onSuccess) {
        onSuccess(
          data.mock
            ? '⚠️ Mock mode: no Resend API key is configured on the server — the draft was logged but NOT actually emailed.'
            : `Draft PDF emailed to ${data.draft_sent_to || agentEmail}`
        );
      }
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to email draft PDF.');
    } finally {
      setIsDrafting(false);
    }
  };

  // ── Action B: Send Official Documenso Envelope (signature path) ─────────
  const handleSendEnvelope = async () => {
    const errors: FieldErrors = {};
    if (!price || parseFloat(price) <= 0) errors.price = 'Enter a valid purchase price.';
    if (!sellerName.trim()) errors.sellerName = 'Seller name is required.';
    if (!sellerEmail.trim()) errors.sellerEmail = 'Seller email is required.';
    if (requireAgentSignature) {
      if (!agentName.trim()) errors.agentName = 'Required when the agent signature toggle is on.';
      if (!agentEmail.trim()) errors.agentEmail = 'Required when the agent signature toggle is on.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !prospectOrLeadId) return;

    setIsSending(true);
    setActionError(null);

    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/api/documenso/send-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          prospect_or_lead_id: prospectOrLeadId,
          dialer_source: dialerSource,
          purchase_price: parseFloat(price),
          seller_name: sellerName.trim(),
          seller_email: sellerEmail.trim(),
          agent_name: agentName.trim() || undefined,
          agent_email: agentEmail.trim() || undefined,
          require_agent_signature: requireAgentSignature,
        }),
      });

      if (!res.ok) throw new Error(await extractErrorMessage(res, 'Failed to send envelope'));
      const data = await res.json();

      if (onSuccess) {
        onSuccess(
          data.mock
            ? '⚠️ Mock mode: no real Documenso API key is configured on the server — the envelope was logged but NOT actually sent.'
            : `Official envelope sent via Documenso (Document ID: ${data.document_id})`
        );
      }
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to send Documenso envelope.');
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div class="modal modal-open" role="dialog">
      <div class="modal-box">
        <button class="btn btn-sm btn-circle btn-ghost absolute right-2 top-2" onClick={onClose} disabled={isBusy}>✕</button>
        <h3 class="font-bold text-lg mb-4">
          ⚡ Send {dialerSource === 'agents' ? 'On-Market Agent' : 'Direct Cash'} Offer
        </h3>

        <div class="space-y-4">
          <div class="form-control">
            <label class="label"><span class="label-text font-semibold">Purchase Price ($)</span></label>
            <input
              type="number"
              class={`input input-bordered w-full ${fieldErrors.price ? 'input-error' : ''}`}
              placeholder="e.g. 150000"
              value={price}
              onInput={(e: any) => { setPrice(e.target.value); clearFieldError('price'); }}
              disabled={isBusy}
            />
            {fieldErrors.price && <span class="text-error text-xs mt-1">{fieldErrors.price}</span>}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="form-control">
              <label class="label"><span class="label-text font-semibold">Seller Name</span></label>
              <input
                type="text"
                class={`input input-bordered w-full ${fieldErrors.sellerName ? 'input-error' : ''}`}
                placeholder="John & Jane Smith"
                value={sellerName}
                onInput={(e: any) => { setSellerName(e.target.value); clearFieldError('sellerName'); }}
                disabled={isBusy}
              />
              {fieldErrors.sellerName && <span class="text-error text-xs mt-1">{fieldErrors.sellerName}</span>}
            </div>

            <div class="form-control">
              <label class="label"><span class="label-text font-semibold">Seller Email</span></label>
              <input
                type="email"
                class={`input input-bordered w-full ${fieldErrors.sellerEmail ? 'input-error' : ''}`}
                placeholder="seller@example.com"
                value={sellerEmail}
                onInput={(e: any) => { setSellerEmail(e.target.value); clearFieldError('sellerEmail'); }}
                disabled={isBusy}
              />
              {fieldErrors.sellerEmail && <span class="text-error text-xs mt-1">{fieldErrors.sellerEmail}</span>}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="form-control">
              <label class="label"><span class="label-text font-semibold">Agent Name</span></label>
              <input
                type="text"
                class={`input input-bordered w-full ${fieldErrors.agentName ? 'input-error' : ''}`}
                placeholder="Listing agent name"
                value={agentName}
                onInput={(e: any) => { setAgentName(e.target.value); clearFieldError('agentName'); }}
                disabled={isBusy}
              />
              {fieldErrors.agentName && <span class="text-error text-xs mt-1">{fieldErrors.agentName}</span>}
            </div>

            <div class="form-control">
              <label class="label"><span class="label-text font-semibold">Agent Email</span></label>
              <input
                type="email"
                class={`input input-bordered w-full ${fieldErrors.agentEmail ? 'input-error' : ''}`}
                placeholder="agent@brokerage.com"
                value={agentEmail}
                onInput={(e: any) => { setAgentEmail(e.target.value); clearFieldError('agentEmail'); }}
                disabled={isBusy}
              />
              {fieldErrors.agentEmail && <span class="text-error text-xs mt-1">{fieldErrors.agentEmail}</span>}
            </div>
          </div>

          <div class="form-control">
            <label class="label cursor-pointer justify-start gap-3">
              <input
                type="checkbox"
                class="toggle toggle-primary"
                checked={requireAgentSignature}
                onChange={(e: any) => setRequireAgentSignature(e.target.checked)}
                disabled={isBusy}
              />
              <span class="label-text font-semibold">Require listing agent signature on the official envelope</span>
            </label>
            {!requireAgentSignature && (
              <span class="text-xs text-base-content/60 pl-1">
                Off — the agent receives an acknowledgement-free envelope (Buyer + Seller only).
              </span>
            )}
          </div>

          {actionError && (
            <div class="alert alert-error text-sm py-2">
              <span>{actionError}</span>
            </div>
          )}
        </div>

        <div class="modal-action flex-wrap">
          <button class="btn btn-ghost" onClick={onClose} disabled={isBusy}>Cancel</button>
          <button
            class="btn btn-outline btn-info whitespace-normal h-auto min-h-12 py-2 leading-tight"
            onClick={handleEmailDraft}
            disabled={isBusy || !prospectOrLeadId}
            title="Email a flat, token-free draft PDF to the agent for review (Resend)"
          >
            {isDrafting ? <span class="loading loading-spinner loading-sm"></span> : '📧 Email Draft to Agent'}
          </button>
          <button
            class="btn btn-success whitespace-normal h-auto min-h-12 py-2 leading-tight"
            onClick={handleSendEnvelope}
            disabled={isBusy || !prospectOrLeadId}
            title="Dispatch the official e-signature envelope via Documenso"
          >
            {isSending ? <span class="loading loading-spinner loading-sm"></span> : '✍️ Send Official Envelope'}
          </button>
        </div>
      </div>
      <div class="modal-backdrop" onClick={!isBusy ? onClose : undefined}></div>
    </div>
  );
}
