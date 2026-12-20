/**
 * frontend/src/components/presenters/MarketingWizard.tsx
 *
 * Multi-step create/edit form for a marketing entry, shared by both kinds:
 *
 *   Buyer broadcast: Property & Market → Flier Details → Attach Flier
 *   Agent offer:     Agent & Property → Attach Offer
 *
 * Replaces the old free-form JSON params textarea with typed, anticipated
 * inputs (lib/marketingParams.ts). Local form state lives here (the
 * BuyersPresenter form pattern); the parent supplies isSaving/saveError/onSave.
 */

import { useEffect, useState } from 'preact/hooks';
import {
  Alert,
  Button,
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';
import type {
  MarketingEntry,
  MarketingEntryKind,
  MarketingEntryPayload,
  MarketingOfferType,
} from '../../lib/types';
import {
  initialParamValues,
  paramGroupsFor,
  serializeParams,
  validateParams,
  type ParamField,
} from '../../lib/marketingParams';
import { agentEmailDisplay } from '../../lib/email';
import { useAgentSearch } from '../../hooks/useAgentSearch';
import { useLeadSearch } from '../../hooks/useLeadSearch';
import { MARKETING_KINDS } from '../../hooks/useMarketing';

const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

const KIND_LABEL: Record<MarketingEntryKind, string> = {
  buyer_broadcast: 'Buyer broadcast',
  agent_offer: 'Agent offer',
};

const OFFER_TYPES: MarketingOfferType[] = ['Cash', 'Subject-To', 'Seller Finance'];

interface MarketingWizardProps {
  entry: MarketingEntry | null;
  defaultKind: MarketingEntryKind;
  isSaving: boolean;
  saveError: string | null;
  onSave: (
    payload: MarketingEntryPayload,
    editingId: string | null,
    file: File | null,
  ) => Promise<void>;
  onClose: () => void;
}

export function MarketingWizard({
  entry,
  defaultKind,
  isSaving,
  saveError,
  onSave,
  onClose,
}: MarketingWizardProps) {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<MarketingEntryKind>(entry?.kind ?? defaultKind);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [marketCity, setMarketCity] = useState(entry?.market_city ?? '');
  const [marketState, setMarketState] = useState(entry?.market_state ?? '');
  const [offerType, setOfferType] = useState<MarketingOfferType | ''>(
    (entry?.offer_type as MarketingOfferType) ?? '',
  );
  const [status, setStatus] = useState(entry?.status ?? 'active');
  const [leadId, setLeadId] = useState(entry?.lead_id ?? '');
  const [leadLabel, setLeadLabel] = useState(entry?.lead_address ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, string>>(() =>
    initialParamValues(
      paramGroupsFor(entry?.kind ?? defaultKind, (entry?.offer_type as MarketingOfferType) ?? ''),
      entry?.params,
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const leadSearch = useLeadSearch();
  const agentSearch = useAgentSearch();
  // Local selection state for the agent picker, mirroring the lead picker:
  // clearing it on edit and setting it on pick. (The search hooks' own
  // text/selection state re-searches on select, so the pickers use select().)
  const [agentId, setAgentId] = useState(entry?.agent_id ?? '');
  const [agentLabel, setAgentLabel] = useState(entry?.agent_name ?? '');

  const groups = paramGroupsFor(kind, offerType);
  const isOffer = kind === 'agent_offer';
  const steps = isOffer
    ? ['Agent & Property', 'Attach Offer']
    : ['Property & Market', 'Flier Details', 'Attach Flier'];

  // Re-seed params for the newly chosen offer type, keeping any values whose
  // keys still exist (Cash ↔ Seller Finance share none, so this mostly resets).
  useEffect(() => {
    if (!isOffer) return;
    setParamValues((prev) => {
      const next = initialParamValues(groups, null);
      for (const key of Object.keys(next)) {
        if (prev[key]) next[key] = prev[key];
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerType]);

  const setParam = (key: string, value: string) => {
    setParamValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validateStepOne = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (isOffer) {
      if (!agentId) next._agent = 'Choose an agent.';
      if (!offerType) next._offerType = 'Choose an offer type.';
    }
    return next;
  };

  const validateCurrentStep = (): boolean => {
    let stepErrors: Record<string, string> = {};
    if (step === 0) {
      stepErrors = validateStepOne();
    } else if (!isOffer && step === 1) {
      stepErrors = validateParams(groups, paramValues);
    }
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) {
      setFormError('Please fix the highlighted fields.');
      return false;
    }
    setFormError(null);
    return true;
  };

  const next = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(s + 1, steps.length - 1));
  };

  const back = () => {
    setFormError(null);
    setErrors({});
    setStep((s) => Math.max(s - 1, 0));
  };

  const submit = async () => {
    // Validate the final step, then re-check the earlier steps so nothing
    // regressed after navigating back.
    if (!validateCurrentStep()) return;
    if (step !== 0) {
      const stepOne = validateStepOne();
      if (Object.keys(stepOne).length > 0) {
        setErrors(stepOne);
        setFormError('Please fix the highlighted fields.');
        setStep(0);
        return;
      }
    }
    // Agent offers no longer collect terms in the wizard: preserve whatever an
    // older entry stored and never fabricate a default EMD/closing/DD bag.
    const broadcastParams = groups.length > 0 ? serializeParams(groups, paramValues) : {};
    const params = isOffer
      ? (entry?.params ?? null)
      : (Object.keys(broadcastParams).length > 0 ? broadcastParams : null);
    await onSave(
      {
        kind,
        title: title.trim() || null,
        lead_id: leadId || null,
        agent_id: isOffer ? agentId : null,
        market_city: marketCity.trim() || null,
        market_state: marketState || null,
        offer_type: isOffer ? (offerType || null) : null,
        params,
        status,
      },
      entry?.id ?? null,
      file,
    );
  };

  const renderField = (field: ParamField) => {
    const error = errors[field.key];
    const value = paramValues[field.key] ?? '';
    const common = {
      value,
      error: !!error,
      'data-testid': `marketing-param-${field.key}`,
    };
    return (
      <FormField
        key={field.key}
        label={`${field.label}${field.type === 'currency' ? ' ($)' : ''}`}
        error={error}
        hint={field.hint}
      >
        {field.type === 'textarea' ? (
          <TextArea
            rows={3}
            placeholder={field.placeholder}
            onInput={(e: any) => setParam(field.key, e.target.value)}
            {...common}
          />
        ) : (
          <TextInput
            type={
              field.type === 'currency' || field.type === 'percent' || field.type === 'number'
                ? 'number'
                : field.type === 'date'
                  ? 'date'
                  : 'text'
            }
            step="any"
            placeholder={field.placeholder}
            onInput={(e: any) => setParam(field.key, e.target.value)}
            {...common}
          />
        )}
      </FormField>
    );
  };

  return (
    <div class="space-y-4">
      {/* Step indicator */}
      <ul class="steps steps-horizontal w-full text-xs">
        {steps.map((label, idx) => (
          <li
            key={label}
            class={`step ${idx <= step ? 'step-primary' : ''}`}
            data-testid={`marketing-step-${idx}`}
          >
            {label}
          </li>
        ))}
      </ul>

      {saveError && <Alert variant="error">{saveError}</Alert>}
      {formError && <Alert variant="error">{formError}</Alert>}

      {/* ── Step 1: parties / property ─────────────────────────────── */}
      {step === 0 && (
        <div class="space-y-3">
          {!entry && (
            <FormField label="Type">
              <SelectInput
                value={kind}
                onChange={(e: any) => setKind(e.target.value as MarketingEntryKind)}
                data-testid="marketing-kind-select"
              >
                {MARKETING_KINDS.map((k) => (
                  <option key={k} value={k}>{KIND_LABEL[k]}</option>
                ))}
              </SelectInput>
            </FormField>
          )}

          {isOffer && (
            <>
              <FormField
                label="Agent"
                error={errors._agent}
                hint={agentLabel ? `Selected: ${agentLabel}` : 'Required.'}
              >
                <div class="relative">
                  <TextInput
                    value={agentSearch.agentSearch}
                    onInput={(e: any) => {
                      agentSearch.setAgentSearch(e.target.value);
                      setAgentId('');
                      setAgentLabel('');
                    }}
                    onFocus={() => agentSearch.setShowAgentDropdown(agentSearch.agentResults.length > 0)}
                    placeholder="Search agents by name..."
                    error={!!errors._agent}
                    data-testid="marketing-agent-search"
                  />
                  {agentSearch.showAgentDropdown && (
                    <ul class="absolute z-20 mt-1 w-full max-h-56 overflow-auto rounded-box border border-base-300 bg-base-100 shadow-lg">
                      {agentSearch.agentResults.map((a) => (
                        <li key={a.id}>
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-sm hover:bg-base-200"
                            onClick={() => {
                              setAgentId(a.id);
                              setAgentLabel(a.full_name);
                              agentSearch.select(a.full_name);
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next._agent;
                                return next;
                              });
                            }}
                          >
                            <span class="font-semibold">{a.full_name}</span>
                            <span class="text-base-content/60"> · {agentEmailDisplay(a.email)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </FormField>

              <FormField label="Offer type" error={errors._offerType}>
                <SelectInput
                  value={offerType}
                  error={!!errors._offerType}
                  onChange={(e: any) => {
                    setOfferType(e.target.value as MarketingOfferType | '');
                    setErrors((prev) => {
                      const next = { ...prev };
                      delete next._offerType;
                      return next;
                    });
                  }}
                  data-testid="marketing-offer-type"
                >
                  <option value="">— select —</option>
                  {OFFER_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </SelectInput>
              </FormField>
            </>
          )}

          <FormField label="Property (lead)" hint={leadLabel ? `Selected: ${leadLabel}` : 'Optional — links the flier/offer to a listing.'}>
            <div class="relative">
              <TextInput
                value={leadSearch.leadSearch}
                onInput={(e: any) => {
                  leadSearch.setLeadSearch(e.target.value);
                  setLeadId('');
                }}
                onFocus={() => leadSearch.setShowLeadDropdown(leadSearch.leadResults.length > 0)}
                placeholder="Search leads by address or owner..."
                data-testid="marketing-lead-search"
              />
              {leadSearch.showLeadDropdown && (
                <ul class="absolute z-20 mt-1 w-full max-h-56 overflow-auto rounded-box border border-base-300 bg-base-100 shadow-lg">
                  {leadSearch.leadResults.map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        class="block w-full px-3 py-2 text-left text-sm hover:bg-base-200"
                        onClick={() => {
                          setLeadId(l.id);
                          setLeadLabel(l.address);
                          leadSearch.select(l.address);
                        }}
                      >
                        <span class="font-semibold">{l.address}</span>
                        {l.owner_name && <span class="text-base-content/60"> · {l.owner_name}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </FormField>

          <FormField label="Title" hint="Optional — defaults to the property address or agent name.">
            <TextInput value={title} onInput={(e: any) => setTitle(e.target.value)} placeholder="e.g. 2106 Courtney Ave" />
          </FormField>

          {!isOffer && (
            <div class="grid grid-cols-2 gap-3">
              <FormField label="Market city" hint="Free-form — need not be in the catalog.">
                <TextInput value={marketCity} onInput={(e: any) => setMarketCity(e.target.value)} placeholder="Nashville" />
              </FormField>
              <FormField label="Market state" hint="Blank = state-wide market.">
                <SelectInput value={marketState} onChange={(e: any) => setMarketState(e.target.value)}>
                  <option value="">— none —</option>
                  {US_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </SelectInput>
              </FormField>
            </div>
          )}

          {entry && (
            <FormField label="Status">
              <SelectInput value={status} onChange={(e: any) => setStatus(e.target.value)}>
                <option value="active">active</option>
                <option value="paused">paused</option>
                <option value="closed">closed</option>
              </SelectInput>
            </FormField>
          )}
        </div>
      )}

      {/* ── Step 2: parameters (buyer broadcast only) ─────────────── */}
      {!isOffer && step === 1 && (
        <div class="space-y-4">
          {groups.map((group) => (
            <div key={group.title} class="rounded-box border border-base-300 p-3">
              <h4 class="font-semibold mb-1">{group.title}</h4>
              {group.description && (
                <p class="text-xs text-base-content/60 mb-2">{group.description}</p>
              )}
              <div class="grid gap-3 sm:grid-cols-2">
                {group.fields.map(renderField)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Attach document (final step for both flows) ───────────── */}
      {step === (isOffer ? 1 : 2) && (
        <div class="space-y-3">
          <p class="text-sm text-base-content/70">
            {isOffer
              ? 'Attach the offer / contract PDF (optional). You can also generate contracts from the Contracts button after saving.'
              : `Attach the flier PDF. ${entry ? 'Uploading replaces the current document.' : 'You can also attach it later from the Marketing table.'}`}
          </p>
          <input
            type="file"
            accept="application/pdf,.pdf"
            class="file-input file-input-bordered w-full"
            data-testid="marketing-wizard-file"
            onChange={(e: any) => setFile(e.currentTarget.files?.[0] ?? null)}
          />
          {file && <p class="text-xs text-base-content/60">Selected: {file.name}</p>}
          {(entry?.has_document ?? false) && !file && (
            <p class="text-xs text-base-content/60">Current file: {entry?.document_filename ?? 'document.pdf'}</p>
          )}
        </div>
      )}

      {/* ── Footer nav ─────────────────────────────────────────────── */}
      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        {step > 0 && (
          <Button variant="secondary" outline onClick={back} disabled={isSaving}>
            Back
          </Button>
        )}
        {step < steps.length - 1 ? (
          <Button onClick={next} disabled={isSaving} data-testid="marketing-wizard-next">
            Next
          </Button>
        ) : (
          <Button
            onClick={submit}
            loading={isSaving}
            data-testid="marketing-wizard-submit"
          >
            {entry ? 'Save Changes' : 'Create Entry'}
          </Button>
        )}
      </div>
    </div>
  );
}
