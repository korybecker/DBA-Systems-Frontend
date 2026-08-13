/**
 * frontend/src/hooks/useLeadDetail.ts
 *
 * All state, side effects, and API interactions for the Lead Detail page:
 * lead/communications/agent loading, ARV override, and LOI generation.
 */

import { useState, useEffect, useCallback } from 'preact/hooks';
import {
  apiGetLead,
  apiGetCommunications,
  apiGetAgent,
  apiUpdateLead,
  apiGenerateLoi,
  apiRecordVerbalOffer,
  type CommunicationsResponse,
} from '../api/client';
import type { Agent, Lead } from '../lib/types';

export type OfferType = 'Cash' | 'Subject-To' | 'Seller Finance';

export function useLeadDetail(leadId: string) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [communications, setCommunications] = useState<CommunicationsResponse | null>(null);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [arvOverride, setArvOverride] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRecordingVerbalOffer, setIsRecordingVerbalOffer] = useState(false);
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
    let cancelled = false;

    const fetchData = async () => {
      try {
        const leadData = await apiGetLead(leadId);
        if (cancelled) return;
        setLead(leadData);
        if (leadData.arv_override !== null) {
          setArvOverride((leadData.arv_override / 100).toString());
        }

        // Optional sub-resources degrade gracefully and never block the page.
        apiGetCommunications(leadId)
          .then((data) => !cancelled && setCommunications(data))
          .catch(() => {});

        // Fetch agent details if lead has a referring agent
        if (leadData.agent_id) {
          apiGetAgent(leadData.agent_id)
            .then((data) => !cancelled && setAgent(data))
            .catch(() => {
              // Gracefully degrade — agent stays null
            });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'An error occurred');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [leadId]);

  const handleSaveArv = useCallback(async () => {
    if (!lead) return;
    setIsSaving(true);
    try {
      const arvCents = Math.round(parseFloat(arvOverride) * 100);
      const updated = await apiUpdateLead(leadId, { arv_override: arvCents });
      setLead(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save ARV');
    } finally {
      setIsSaving(false);
    }
  }, [lead, leadId, arvOverride]);

  const handleGenerateLoi = useCallback(async () => {
    setIsGenerating(true);
    try {
      const body: Record<string, unknown> = {
        lead_id: leadId,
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

      const data = await apiGenerateLoi(body);
      window.open(data.pdf_url, '_blank');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate LOI');
    } finally {
      setIsGenerating(false);
    }
  }, [
    leadId,
    offerType,
    purchasePrice,
    earnestMoney,
    closingDate,
    dueDiligenceDays,
    cashToSeller,
    arrearsToBePaid,
    existingMonthlyPayment,
    estimatedPrincipalBalance,
    totalPurchasePrice,
    downPayment,
    financedAmount,
    interestRate,
    amortizationMonths,
    balloonMonths,
  ]);

  const handleRecordVerbalOffer = useCallback(async () => {
    if (!lead || lead.verbal_offer_given_at) return;
    setIsRecordingVerbalOffer(true);
    try {
      const updated = await apiRecordVerbalOffer(leadId);
      setLead(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record verbal offer');
    } finally {
      setIsRecordingVerbalOffer(false);
    }
  }, [lead, leadId]);

  return {
    // Data
    lead,
    communications,
    agent,
    // Status
    error,
    isLoading,
    isSaving,
    isGenerating,
    isRecordingVerbalOffer,
    // ARV
    arvOverride,
    setArvOverride,
    // Offer form
    offerType,
    setOfferType,
    purchasePrice,
    setPurchasePrice,
    earnestMoney,
    setEarnestMoney,
    closingDate,
    setClosingDate,
    dueDiligenceDays,
    setDueDiligenceDays,
    cashToSeller,
    setCashToSeller,
    arrearsToBePaid,
    setArrearsToBePaid,
    existingMonthlyPayment,
    setExistingMonthlyPayment,
    estimatedPrincipalBalance,
    setEstimatedPrincipalBalance,
    totalPurchasePrice,
    setTotalPurchasePrice,
    downPayment,
    setDownPayment,
    financedAmount,
    setFinancedAmount,
    interestRate,
    setInterestRate,
    amortizationMonths,
    setAmortizationMonths,
    balloonMonths,
    setBalloonMonths,
    // Actions
    handleSaveArv,
    handleGenerateLoi,
    handleRecordVerbalOffer,
  };
}
