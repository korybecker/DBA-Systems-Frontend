/**
 * frontend/src/pages/LeadDetail.tsx
 *
 * Lead detail page (property info, deal strategy, communications).
 * Pure presentation — all state, side effects, and API calls live in
 * hooks/useLeadDetail.ts.
 */

import { formatPrice, formatDateTime } from '../lib/format';
import { useLeadDetail, type OfferType } from '../hooks/useLeadDetail';
import { useLeadDocuments } from '../hooks/useLeadDocuments';
import { AgentCard } from '../components/presenters/AgentCard';
import { DocumentHistory } from '../components/presenters/DocumentHistory';
import { CallHistory } from '../components/common/CallHistory';
import {
  Alert,
  Button,
  Card,
  CardActions,
  CardBody,
  CardTitle,
  FormField,
  LoadingBlock,
  SelectInput,
  TextInput,
} from '../components/ui';

interface LeadDetailProps {
  params: { id: string };
}

export function LeadDetail({ params }: LeadDetailProps) {
  const {
    lead,
    communications,
    agent,
    error,
    isLoading,
    isSaving,
    isGenerating,
    arvOverride,
    setArvOverride,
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
    handleSaveArv,
    handleGenerateLoi,
    handleRecordVerbalOffer,
    isRecordingVerbalOffer,
  } = useLeadDetail(params.id);

  const documentHistory = useLeadDocuments(params.id);

  if (isLoading) {
    return <LoadingBlock />;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  if (!lead) {
    return <Alert variant="error">Lead not found</Alert>;
  }

  return (
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left Column - Property Details & Deal Strategy */}
      <div class="space-y-6">
        <Card>
          <CardBody>
            <CardTitle size="2xl" className="mb-4">{lead.address}</CardTitle>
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
                  {formatPrice(lead.listed_price ?? 0)}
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
          </CardBody>
        </Card>

        {/* Deal Strategy & Offer Card */}
        <Card>
          <CardBody>
            <CardTitle>Deal Strategy & Offer</CardTitle>

            {/* Deal Type Selector */}
            <FormField label="Deal Type" className="mb-4">
              <SelectInput
                value={offerType}
                onChange={(e) => setOfferType((e.target as HTMLSelectElement).value as OfferType)}
              >
                <option value="Cash">Cash</option>
                <option value="Subject-To">Subject-To</option>
                <option value="Seller Finance">Seller Finance</option>
              </SelectInput>
            </FormField>

            {/* Cash Offer Form */}
            {offerType === 'Cash' && (
              <div class="space-y-3">
                <FormField label="ARV Override">
                  <div class="join w-full">
                    <TextInput
                      type="number"
                      className="join-item"
                      value={arvOverride}
                      onInput={(e) => setArvOverride((e.target as HTMLInputElement).value)}
                      onBlur={handleSaveArv}
                      placeholder="Enter ARV in dollars"
                    />
                    <Button
                      className="join-item"
                      onClick={handleSaveArv}
                      loading={isSaving}
                    >
                      Save
                    </Button>
                  </div>
                </FormField>
                <FormField label="Purchase Price">
                  <TextInput
                    type="number"
                    value={purchasePrice}
                    onInput={(e) => setPurchasePrice((e.target as HTMLInputElement).value)}
                    placeholder="Cash purchase price"
                  />
                </FormField>
                <FormField label="Earnest Money Deposit">
                  <TextInput
                    type="number"
                    value={earnestMoney}
                    onInput={(e) => setEarnestMoney((e.target as HTMLInputElement).value)}
                    placeholder="Earnest money amount"
                  />
                </FormField>
                <FormField label="Closing Date">
                  <TextInput
                    type="date"
                    value={closingDate}
                    onInput={(e) => setClosingDate((e.target as HTMLInputElement).value)}
                  />
                </FormField>
                <FormField label="Due Diligence Days">
                  <TextInput
                    type="number"
                    value={dueDiligenceDays}
                    onInput={(e) => setDueDiligenceDays((e.target as HTMLInputElement).value)}
                    min="1"
                    max="90"
                  />
                </FormField>
              </div>
            )}

            {/* Subject-To Offer Form */}
            {offerType === 'Subject-To' && (
              <div class="space-y-3">
                <FormField label="Cash to Seller">
                  <TextInput
                    type="number"
                    value={cashToSeller}
                    onInput={(e) => setCashToSeller((e.target as HTMLInputElement).value)}
                    placeholder="Cash to seller at closing"
                  />
                </FormField>
                <FormField label="Arrears to be Paid">
                  <TextInput
                    type="number"
                    value={arrearsToBePaid}
                    onInput={(e) => setArrearsToBePaid((e.target as HTMLInputElement).value)}
                    placeholder="Back payments to cover"
                  />
                </FormField>
                <FormField label="Existing Monthly Payment">
                  <TextInput
                    type="number"
                    value={existingMonthlyPayment}
                    onInput={(e) => setExistingMonthlyPayment((e.target as HTMLInputElement).value)}
                    placeholder="Current mortgage payment"
                  />
                </FormField>
                <FormField label="Estimated Principal Balance">
                  <TextInput
                    type="number"
                    value={estimatedPrincipalBalance}
                    onInput={(e) => setEstimatedPrincipalBalance((e.target as HTMLInputElement).value)}
                    placeholder="Outstanding loan balance"
                  />
                </FormField>
                <FormField label="Closing Date">
                  <TextInput
                    type="date"
                    value={closingDate}
                    onInput={(e) => setClosingDate((e.target as HTMLInputElement).value)}
                  />
                </FormField>
              </div>
            )}

            {/* Seller Finance Offer Form */}
            {offerType === 'Seller Finance' && (
              <div class="space-y-3">
                <FormField label="Total Purchase Price">
                  <TextInput
                    type="number"
                    value={totalPurchasePrice}
                    onInput={(e) => setTotalPurchasePrice((e.target as HTMLInputElement).value)}
                    placeholder="Total price"
                  />
                </FormField>
                <FormField label="Down Payment">
                  <TextInput
                    type="number"
                    value={downPayment}
                    onInput={(e) => setDownPayment((e.target as HTMLInputElement).value)}
                    placeholder="Down payment amount"
                  />
                </FormField>
                <FormField label="Financed Amount">
                  <TextInput
                    type="number"
                    value={financedAmount}
                    onInput={(e) => setFinancedAmount((e.target as HTMLInputElement).value)}
                    placeholder="Amount to finance"
                  />
                </FormField>
                <FormField label="Interest Rate (%)">
                  <TextInput
                    type="number"
                    step="0.1"
                    value={interestRate}
                    onInput={(e) => setInterestRate((e.target as HTMLInputElement).value)}
                  />
                </FormField>
                <FormField label="Amortization Months">
                  <TextInput
                    type="number"
                    value={amortizationMonths}
                    onInput={(e) => setAmortizationMonths((e.target as HTMLInputElement).value)}
                  />
                </FormField>
                <FormField label="Balloon Months">
                  <TextInput
                    type="number"
                    value={balloonMonths}
                    onInput={(e) => setBalloonMonths((e.target as HTMLInputElement).value)}
                  />
                </FormField>
              </div>
            )}

            <CardActions class="mt-4">
              <Button
                variant="secondary"
                block
                onClick={handleGenerateLoi}
                loading={isGenerating}
              >
                {`Generate ${offerType} LOI`}
              </Button>
              <Button
                variant="success"
                outline
                block
                onClick={handleRecordVerbalOffer}
                loading={isRecordingVerbalOffer}
                disabled={!!lead.verbal_offer_given_at}
              >
                {lead.verbal_offer_given_at
                  ? `✓ Verbal Offer Given · ${formatDateTime(lead.verbal_offer_given_at)}`
                  : 'Verbal Offer Given'}
              </Button>
            </CardActions>
          </CardBody>
        </Card>
      </div>

      {/* Right Column - Actions */}
      <div class="space-y-6">
        {/* Agent / Broker Card */}
        <AgentCard agent={agent} />

        <DocumentHistory {...documentHistory} />

        <Card>
          <CardBody>
            <CardTitle>Call History</CardTitle>
            <CallHistory leadId={lead.id} />
          </CardBody>
        </Card>

        {/* Direct Contact Card */}
        {communications && (
          <Card>
            <CardBody>
              <CardTitle>Direct Contact</CardTitle>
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
            </CardBody>
          </Card>
        )}

      </div>
    </div>
  );
}
