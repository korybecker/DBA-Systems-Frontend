import { useEffect, useState } from 'preact/hooks';
import { getToken } from '../lib/auth';
import type { Agent } from '../lib/types';
import { AgentCard } from '../components/presenters/AgentCard';
import { CallHistory } from '../components/common/CallHistory';

interface LeadDetailProps {
  params: { id: string };
}

interface Lead {
  id: string;
  address: string;
  listed_price: number;
  beds: number;
  baths: number;
  sqft: number;
  arv_override: number | null;
  kanban_stage: string;
  agent_id: string | null;
}

interface UnderwritingResponse {
  lead_id: string;
  as_is_value: number;
  arv: number;
  repair_costs: number;
  wholesale_fee: number;
  mao: number;
  is_manual_override: boolean;
}

interface EmailLink {
  template_key: string;
  label: string;
  href: string;
}

interface SmsLink {
  template_key: string;
  label: string;
  href: string;
}

interface CommunicationsResponse {
  lead_id: string;
  email_links: EmailLink[];
  sms_links: SmsLink[];
}

interface DripAction {
  id: string;
  action_type: string;
  template_key: string;
  scheduled_at: string;
  executed_at: string | null;
  is_past_due: boolean;
}

interface DripResponse {
  lead_id: string;
  timeline: DripAction[];
}

type OfferType = 'Cash' | 'Subject-To' | 'Seller Finance';

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(cents);
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LeadDetail({ params }: LeadDetailProps) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [underwriting, setUnderwriting] = useState<UnderwritingResponse | null>(null);
  const [communications, setCommunications] = useState<CommunicationsResponse | null>(null);
  const [drip, setDrip] = useState<DripResponse | null>(null);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [arvOverride, setArvOverride] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSchedulingDrip, setIsSchedulingDrip] = useState(false);
  const [isUnderwriting, setIsUnderwriting] = useState(false);
  const [offerType, setOfferType] = useState<OfferType>('Cash');

  const [purchasePrice, setPurchasePrice] = useState<string>('');
  const [earnestMoney, setEarnestMoney] = useState<string>('');
  const [closingDate, setClosingDate] = useState<string>('');
  const [dueDiligenceDays, setDueDiligenceDays] = useState<string>('30');

  const [cashToSeller, setCashToSeller] = useState<string>('');
  const [arrearsToBePaid, setArrearsToBePaid] = useState<string>('');
  const [existingMonthlyPayment, setExistingMonthlyPayment] = useState<string>('');
  const [estimatedPrincipalBalance, setEstimatedPrincipalBalance] = useState<string>('');

  const [totalPurchasePrice, setTotalPurchasePrice] = useState<string>('');
  const [downPayment, setDownPayment] = useState<string>('');
  const [financedAmount, setFinancedAmount] = useState<string>('');
  const [interestRate, setInterestRate] = useState<string>('4.0');
  const [amortizationMonths, setAmortizationMonths] = useState<string>('360');
  const [balloonMonths, setBalloonMonths] = useState<string>('60');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = getToken();

        const leadResponse = await fetch(`/api/leads/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!leadResponse.ok) {
          throw new Error('Failed to fetch lead');
        }
        const leadData: Lead = await leadResponse.json();
        setLead(leadData);
        if (leadData.arv_override !== null) {
          setArvOverride((leadData.arv_override / 100).toString());
        }

        try {
          const underwritingResponse = await fetch(`/api/underwriting/${params.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (underwritingResponse.ok) {
            const underwritingData: UnderwritingResponse = await underwritingResponse.json();
            setUnderwriting(underwritingData);
          }
        } catch {
        }

        try {
          const communicationsResponse = await fetch(`/api/leads/${params.id}/communications`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (communicationsResponse.ok) {
            const communicationsData: CommunicationsResponse = await communicationsResponse.json();
            setCommunications(communicationsData);
          }
        } catch {
        }

        try {
          const dripResponse = await fetch(`/api/drip/${params.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (dripResponse.ok) {
            const dripData: DripResponse = await dripResponse.json();
            setDrip(dripData);
          }
        } catch {
        }

        // Fetch agent details if lead has a referring agent
        if (leadData.agent_id) {
          try {
            const agentResponse = await fetch(`/api/agents/${leadData.agent_id}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (agentResponse.ok) {
              const agentData: Agent = await agentResponse.json();
              setAgent(agentData);
            }
          } catch {
            // Gracefully degrade — agent stays null
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [params.id]);

  useEffect(() => {
    if (underwriting?.mao) {
      setPurchasePrice(underwriting.mao.toString());
    }
  }, [underwriting?.mao]);

  const handleSaveArv = async () => {
    if (!lead) return;
    setIsSaving(true);
    try {
      const token = getToken();
      const arvCents = Math.round(parseFloat(arvOverride) * 100);
      const response = await fetch(`/api/leads/${params.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ arv_override: arvCents }),
      });

      if (!response.ok) {
        throw new Error('Failed to update ARV');
      }

      const updated: Lead = await response.json();
      setLead(updated);

      const underwritingResponse = await fetch(`/api/underwriting/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (underwritingResponse.ok) {
        const underwritingData: UnderwritingResponse = await underwritingResponse.json();
        setUnderwriting(underwritingData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save ARV');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunUnderwriting = async () => {
    setIsUnderwriting(true);
    try {
      const token = getToken();
      await fetch(`/api/leads/${params.id}/underwrite`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const underwritingResponse = await fetch(`/api/underwriting/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (underwritingResponse.ok) {
        const underwritingData: UnderwritingResponse = await underwritingResponse.json();
        setUnderwriting(underwritingData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run underwriting');
    } finally {
      setIsUnderwriting(false);
    }
  };

  const handleGenerateLoi = async () => {
    setIsGenerating(true);
    try {
      const token = getToken();
      let body: Record<string, unknown> = {
        lead_id: params.id,
        offer_type: offerType,
      };

      if (offerType === 'Cash') {
        body.purchase_price = parseFloat(purchasePrice);
        body.earnest_money_deposit = parseFloat(earnestMoney);
        body.closing_date = closingDate;
        body.due_diligence_days = parseInt(dueDiligenceDays, 10);
      } else if (offerType === 'Subject-To') {
        body.cash_to_seller = parseFloat(cashToSeller);
        body.arrears_to_be_paid = parseFloat(arrearsToBePaid);
        body.existing_monthly_payment = parseFloat(existingMonthlyPayment);
        body.estimated_principal_balance = parseFloat(estimatedPrincipalBalance);
      } else if (offerType === 'Seller Finance') {
        body.total_purchase_price = parseFloat(totalPurchasePrice);
        body.down_payment = parseFloat(downPayment);
        body.financed_amount = parseFloat(financedAmount);
        body.interest_rate = parseFloat(interestRate);
        body.amortization_months = parseInt(amortizationMonths, 10);
        body.balloon_months = parseInt(balloonMonths, 10);
      }

      const response = await fetch('/api/loi/generate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error('Failed to generate LOI');
      }

      const data = await response.json();
      window.open(data.pdf_url, '_blank');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate LOI');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleScheduleDrip = async () => {
    setIsSchedulingDrip(true);
    try {
      const token = getToken();
      const response = await fetch(`/api/leads/${params.id}/drip`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          actions: [
            { type: 'email', template_key: 'follow_up_1', scheduled_at: '2026-05-05T12:00:00Z' },
          ],
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to schedule drip');
      }

      const dripData: DripResponse = await response.json();
      setDrip(dripData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule drip');
    } finally {
      setIsSchedulingDrip(false);
    }
  };

  if (isLoading) {
    return (
      <div class="flex justify-center items-center h-64">
        <span class="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (error) {
    return (
      <div class="alert alert-error">
        <span>{error}</span>
      </div>
    );
  }

  if (!lead) {
    return (
      <div class="alert alert-error">
        <span>Lead not found</span>
      </div>
    );
  }

  return (
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left Column - Property Details & Deal Strategy */}
      <div class="space-y-6">
        <div class="card bg-base-100 shadow">
          <div class="card-body">
            <h2 class="card-title text-2xl mb-4">{lead.address}</h2>
            <div class="space-y-2">
              <div class="flex justify-between">
                <span class="text-base-content/60">Beds:</span>
                <span class="font-semibold">{lead.beds ?? 'N/A'}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-base-content/60">Baths:</span>
                <span class="font-semibold">{lead.baths ?? 'N/A'}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-base-content/60">Sq Ft:</span>
                <span class="font-semibold">{lead.sqft?.toLocaleString() ?? 'N/A'}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-base-content/60">Listed Price:</span>
                <span class="font-semibold text-primary">
                  {formatPrice(lead.listed_price)}
                </span>
              </div>
              {lead.arv_override !== null && (
                <div class="flex justify-between">
                  <span class="text-base-content/60">ARV Override:</span>
                  <span class="font-semibold text-secondary">
                    {formatPrice(lead.arv_override)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Deal Strategy & Offer Card (merged Underwriting + LOI) */}
        <div class="card bg-base-100 shadow">
          <div class="card-body">
            <h3 class="card-title text-lg">Deal Strategy & Offer</h3>

            {underwriting && (
              <div class="space-y-2 mb-4">
                <div class="flex justify-between">
                  <span class="text-base-content/60">As-Is Value:</span>
                  <span class="font-semibold">
                    {formatPrice(underwriting.as_is_value)}
                  </span>
                </div>
                <div class="flex justify-between">
                  <span class="text-base-content/60">ARV:</span>
                  <span class="font-semibold">
                    {formatPrice(underwriting.arv)}
                  </span>
                </div>
                <div class="flex justify-between">
                  <span class="text-base-content/60">Estimated Repairs:</span>
                  <span class="font-semibold">
                    {formatPrice(underwriting.repair_costs)}
                  </span>
                </div>
                <div class="flex justify-between">
                  <span class="text-base-content/60">Target Wholesale Fee:</span>
                  <span class="font-semibold">
                    {formatPrice(underwriting.wholesale_fee)}
                  </span>
                </div>
                <div class="flex justify-between border-t border-base-300 pt-2 mt-2">
                  <span class="text-base-content/60 font-semibold">MAO:</span>
                  <span class="font-bold text-lg text-accent">
                    {formatPrice(underwriting.mao)}
                  </span>
                </div>
              </div>
            )}

            {/* Run AI Underwriting Button */}
            <div class="card-actions mb-4">
              <button
                class="btn btn-outline btn-info w-full"
                onClick={handleRunUnderwriting}
                disabled={isUnderwriting}
              >
                {isUnderwriting ? (
                  <span class="loading loading-spinner loading-sm"></span>
                ) : (
                  'Run AI Underwriting'
                )}
              </button>
            </div>

            {/* Deal Type Selector */}
            <div class="form-control mb-4">
              <label class="label">
                <span class="label-text">Deal Type</span>
              </label>
              <select
                class="select select-bordered w-full"
                value={offerType}
                onChange={(e) => setOfferType((e.target as HTMLSelectElement).value as OfferType)}
              >
                <option value="Cash">Cash</option>
                <option value="Subject-To">Subject-To</option>
                <option value="Seller Finance">Seller Finance</option>
              </select>
            </div>

            {/* Cash Offer Form */}
            {offerType === 'Cash' && (
              <div class="space-y-3">
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">ARV Override</span>
                  </label>
                  <div class="join w-full">
                    <input
                      type="number"
                      class="input input-bordered join-item w-full"
                      value={arvOverride}
                      onInput={(e) => setArvOverride((e.target as HTMLInputElement).value)}
                      onBlur={handleSaveArv}
                      placeholder="Enter ARV in dollars"
                    />
                    <button
                      class="btn btn-primary join-item"
                      onClick={handleSaveArv}
                      disabled={isSaving}
                    >
                      {isSaving ? (
                        <span class="loading loading-spinner loading-sm"></span>
                      ) : (
                        'Save'
                      )}
                    </button>
                  </div>
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Purchase Price</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={purchasePrice}
                    onInput={(e) => setPurchasePrice((e.target as HTMLInputElement).value)}
                    placeholder="Auto-populated from MAO"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Earnest Money Deposit</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={earnestMoney}
                    onInput={(e) => setEarnestMoney((e.target as HTMLInputElement).value)}
                    placeholder="Earnest money amount"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Closing Date</span>
                  </label>
                  <input
                    type="date"
                    class="input input-bordered"
                    value={closingDate}
                    onInput={(e) => setClosingDate((e.target as HTMLInputElement).value)}
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Due Diligence Days</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={dueDiligenceDays}
                    onInput={(e) => setDueDiligenceDays((e.target as HTMLInputElement).value)}
                    min="1"
                    max="90"
                  />
                </div>
              </div>
            )}

            {/* Subject-To Offer Form */}
            {offerType === 'Subject-To' && (
              <div class="space-y-3">
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Cash to Seller</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={cashToSeller}
                    onInput={(e) => setCashToSeller((e.target as HTMLInputElement).value)}
                    placeholder="Cash to seller at closing"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Arrears to be Paid</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={arrearsToBePaid}
                    onInput={(e) => setArrearsToBePaid((e.target as HTMLInputElement).value)}
                    placeholder="Back payments to cover"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Existing Monthly Payment</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={existingMonthlyPayment}
                    onInput={(e) => setExistingMonthlyPayment((e.target as HTMLInputElement).value)}
                    placeholder="Current mortgage payment"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Estimated Principal Balance</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={estimatedPrincipalBalance}
                    onInput={(e) => setEstimatedPrincipalBalance((e.target as HTMLInputElement).value)}
                    placeholder="Outstanding loan balance"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Closing Date</span>
                  </label>
                  <input
                    type="date"
                    class="input input-bordered"
                    value={closingDate}
                    onInput={(e) => setClosingDate((e.target as HTMLInputElement).value)}
                  />
                </div>
              </div>
            )}

            {/* Seller Finance Offer Form */}
            {offerType === 'Seller Finance' && (
              <div class="space-y-3">
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Total Purchase Price</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={totalPurchasePrice}
                    onInput={(e) => setTotalPurchasePrice((e.target as HTMLInputElement).value)}
                    placeholder="Total price"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Down Payment</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={downPayment}
                    onInput={(e) => setDownPayment((e.target as HTMLInputElement).value)}
                    placeholder="Down payment amount"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Financed Amount</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={financedAmount}
                    onInput={(e) => setFinancedAmount((e.target as HTMLInputElement).value)}
                    placeholder="Amount to finance"
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Interest Rate (%)</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    class="input input-bordered"
                    value={interestRate}
                    onInput={(e) => setInterestRate((e.target as HTMLInputElement).value)}
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Amortization Months</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={amortizationMonths}
                    onInput={(e) => setAmortizationMonths((e.target as HTMLInputElement).value)}
                  />
                </div>
                <div class="form-control">
                  <label class="label">
                    <span class="label-text">Balloon Months</span>
                  </label>
                  <input
                    type="number"
                    class="input input-bordered"
                    value={balloonMonths}
                    onInput={(e) => setBalloonMonths((e.target as HTMLInputElement).value)}
                  />
                </div>
              </div>
            )}

            <div class="card-actions mt-4">
              <button
                class="btn btn-secondary w-full"
                onClick={handleGenerateLoi}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <span class="loading loading-spinner loading-sm"></span>
                ) : (
                  `Generate ${offerType} LOI`
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column - Actions */}
      <div class="space-y-6">
        {/* Agent / Broker Card */}
        <AgentCard agent={agent} />

        <div class="card bg-base-100 shadow">
          <div class="card-body">
            <h3 class="card-title text-lg">Call History</h3>
            <CallHistory leadId={lead.id} />
          </div>
        </div>

        {/* Direct Contact Card */}
        {communications && (
          <div class="card bg-base-100 shadow">
            <div class="card-body">
              <h3 class="card-title text-lg">Direct Contact</h3>
              <div class="space-y-2">
                {communications.email_links.map((link) => (
                  <a
                    key={link.template_key}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-sm btn-outline mb-2 w-full"
                  >
                    {link.label}
                  </a>
                ))}
                {communications.sms_links.map((link) => (
                  <a
                    key={link.template_key}
                    href={link.href}
                    class="btn btn-sm btn-outline mb-2 w-full"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Drip Campaigns Card */}
        <div class="card bg-base-100 shadow">
          <div class="card-body">
            <h3 class="card-title text-lg">Drip Campaigns</h3>
            <div class="card-actions mt-4">
              <button
                class="btn btn-primary"
                onClick={handleScheduleDrip}
                disabled={isSchedulingDrip}
              >
                {isSchedulingDrip ? (
                  <span class="loading loading-spinner loading-sm"></span>
                ) : (
                  'Schedule Default Drip'
                )}
              </button>
            </div>
            {(drip?.timeline?.length ?? 0) > 0 && (
              <div class="mt-4 space-y-2">
                {drip?.timeline?.map((action) => (
                  <div key={action.id} class="border border-base-300 rounded-lg p-3">
                    <div class="flex justify-between items-center">
                      <span class="font-semibold capitalize">{action.action_type}</span>
                      <span class="text-sm text-base-content/60">{action.template_key}</span>
                    </div>
                    <div class="text-sm text-base-content/60 mt-1">
                      {formatDate(action.scheduled_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
