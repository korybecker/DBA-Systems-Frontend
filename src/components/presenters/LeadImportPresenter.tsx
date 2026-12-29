/**
 * components/presenters/LeadImportPresenter.tsx
 *
 * Presenter component for the CSV bulk import page.
 * Pure UI — receives all data and callbacks as props.
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  FormField,
  PageHeader,
  SelectInput,
  TextInput,
  Toggle,
} from '../ui';
import type { ImportResult, InvestmentMarketRow } from '../../hooks/useLeadImport';
import { US_STATES } from '../../lib/geography';

interface CsvColumn {
  name: string;
  sample: string;
}

interface LeadImportPresenterProps {
  listName: string;
  isBuyerList: boolean;
  /** Buyer import launched from the Buyers page; buyer flag is locked on. */
  isBuyerMode: boolean;
  targetCampaignId?: string;
  campaignOptions?: { id: string; name: string }[];
  onTargetCampaignChange?: (value: string) => void;
  sourceOptions: readonly string[];
  defaultSource: string;
  fileName: string | null;
  parsedColumns: CsvColumn[];
  parsedRowCount: number;
  /** Optional explicit investment markets for a buyer import (Task 0.4). */
  investmentMarkets?: InvestmentMarketRow[];
  isImporting: boolean;
  importResult: ImportResult | null;
  pendingNotice?: string | null;
  error: string | null;
  backHref: string;
  backLabel: string;
  onListNameChange: (value: string) => void;
  onBuyerListChange: (value: boolean) => void;
  onDefaultSourceChange: (value: string) => void;
  onAddInvestmentMarket?: () => void;
  onUpdateInvestmentMarket?: (index: number, patch: Partial<InvestmentMarketRow>) => void;
  onRemoveInvestmentMarket?: (index: number) => void;
  onFileSelect: (file: File) => void;
  onImport: () => void;
}

export function LeadImportPresenter({
  listName,
  isBuyerList,
  isBuyerMode,
  targetCampaignId = '',
  campaignOptions = [],
  onTargetCampaignChange,
  sourceOptions,
  defaultSource,
  fileName,
  parsedColumns,
  parsedRowCount,
  investmentMarkets = [],
  isImporting,
  importResult,
  pendingNotice,
  error,
  backHref,
  backLabel,
  onListNameChange,
  onBuyerListChange,
  onDefaultSourceChange,
  onAddInvestmentMarket,
  onUpdateInvestmentMarket,
  onRemoveInvestmentMarket,
  onFileSelect,
  onImport,
}: LeadImportPresenterProps) {
  const showBuyerBreakdown = isBuyerList && importResult != null && (
    importResult.created_count !== undefined ||
    importResult.enriched_count !== undefined ||
    importResult.duplicate_count !== undefined ||
    importResult.invalid_count !== undefined
  );
  const createdCount = importResult?.created_count ?? importResult?.imported_count ?? 0;
  const enrichedCount = importResult?.enriched_count ?? 0;
  const duplicateCount = importResult?.duplicate_count ?? 0;
  const invalidCount = importResult?.invalid_count ?? 0;

  const handleFileChange = (e: Event) => {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      onFileSelect(target.files[0]);
    }
  };

  return (
    <form data-testid="import-form" onSubmit={(e) => { e.preventDefault(); onImport(); }}>
      <div class="p-4 max-w-3xl mx-auto space-y-6">
      <PageHeader
        title={isBuyerMode ? 'Bulk Buyer Import' : 'Bulk Lead Import'}
        actions={
          <Link href={backHref} class="btn btn-ghost btn-sm">
            ← {backLabel}
          </Link>
        }
      />

      {isBuyerMode && (
        <Alert variant="info" role="status">
          <strong>Buyer import mode.</strong> These contacts are created directly
          on the Buyers page for the buyer power dialer. Propwire cash-buyer
          exports (Buyer First/Last Name, Mailing Address, Phone 1–3, Email) are
          detected and mapped automatically. Mailing addresses are stored
          separately and never inferred as investment markets.
        </Alert>
      )}

      {/* Campaign List Name */}
      <FormField label={isBuyerMode ? 'Buyer List Name' : 'Campaign List Name'}>
        <TextInput
          type="text"
          name="list_name"
          placeholder={
            isBuyerMode
              ? 'e.g., Propwire Nashville Buyers Feb 2026'
              : 'e.g., Nashville Probate Leads June 2026'
          }
          value={listName}
          onInput={(e: Event) => onListNameChange((e.target as HTMLInputElement).value)}
          onChange={(e: Event) => onListNameChange((e.target as HTMLInputElement).value)}
        />
      </FormField>

      {campaignOptions.length > 0 && onTargetCampaignChange ? (
        <FormField label="Add to existing campaign (optional)">
          <SelectInput
            name="target_campaign_id"
            value={targetCampaignId}
            onChange={(e: Event) => onTargetCampaignChange((e.target as HTMLSelectElement).value)}
          >
            <option value="">Create a new campaign</option>
            {campaignOptions.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>
                {campaign.name}
              </option>
            ))}
          </SelectInput>
          {targetCampaignId ? (
            <div class="text-xs text-base-content/60 mt-1">
              Imports append to the selected campaign after confirmation. Duplicate contacts are matched to their history and never re-enter shared inventory.
            </div>
          ) : null}
        </FormField>
      ) : null}

      {/* Buyer list flag — locked when the Buyers page launched this flow. */}
      <Toggle
        label="These are prospective buyers"
        checked={isBuyerList}
        onChange={onBuyerListChange}
        disabled={isBuyerMode}
        testId="buyer-list-toggle"
        hint={
          isBuyerMode
            ? 'Locked on: this import always creates a buyer list on the Buyers page.'
            : 'Creates a buyer list on the Buyers page and sends these contacts straight into the buyer power dialer.'
        }
      />

      {/* Optional explicit investment markets — never inferred from mailing. */}
      {isBuyerList && (
        <FormField
          label="Investment markets (optional)"
          hint="Choose where these buyers invest. Leave empty to keep buyers unclassified; mailing addresses are stored separately."
        >
          <div class="space-y-2" data-testid="investment-markets-picker">
            {investmentMarkets.length === 0 && (
              <p class="text-sm text-base-content/60" data-testid="investment-markets-empty">
                No investment markets selected — imported buyers will stay unclassified until a market is assigned.
              </p>
            )}
            {investmentMarkets.map((market, index) => (
              <div key={index} class="grid grid-cols-[1fr_6rem_auto] gap-2 items-center">
                <TextInput
                  value={market.city}
                  disabled={market.entireState}
                  onInput={(e: Event) =>
                    onUpdateInvestmentMarket?.(index, {
                      city: (e.target as HTMLInputElement).value,
                    })
                  }
                  placeholder={market.entireState ? 'Entire state' : 'City (e.g. Nashville)'}
                  data-testid={`investment-market-city-${index}`}
                />
                <SelectInput
                  value={market.state}
                  onChange={(e: Event) =>
                    onUpdateInvestmentMarket?.(index, {
                      state: (e.target as HTMLSelectElement).value,
                    })
                  }
                  data-testid={`investment-market-state-${index}`}
                >
                  {US_STATES.map((state) => (
                    <option key={state} value={state}>{state}</option>
                  ))}
                </SelectInput>
                <div class="flex items-center gap-1">
                  <label class="flex items-center gap-1 text-xs text-base-content/70 cursor-pointer">
                    <input
                      type="checkbox"
                      class="checkbox checkbox-xs"
                      checked={market.entireState}
                      onChange={(e: Event) =>
                        onUpdateInvestmentMarket?.(index, {
                          entireState: (e.target as HTMLInputElement).checked,
                        })
                      }
                      data-testid={`investment-market-all-${index}`}
                    />
                    All
                  </label>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => onRemoveInvestmentMarket?.(index)}
                    data-testid={`investment-market-remove-${index}`}
                  >
                    ✕
                  </Button>
                </div>
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              outline
              onClick={() => onAddInvestmentMarket?.()}
              data-testid="add-investment-market"
            >
              + Add Investment Market
            </Button>
          </div>
        </FormField>
      )}

      {/* Default source — required attribution for rows that don't carry their own
          `lead_source` column. */}
      <FormField
        label={isBuyerMode ? 'Default Buyer Source *' : 'Default Lead Source *'}
        hint={
          isBuyerMode
            ? 'Applied to every row without its own lead_source. Propwire Buyer is the cash-buyers export source.'
            : 'Applied to every row without its own lead_source value. Required so imports never land in an unattributed bucket.'
        }
      >
        <SelectInput
          name="default_source"
          data-testid="default-source"
          value={defaultSource}
          required
          onChange={(e: Event) => onDefaultSourceChange((e.target as HTMLSelectElement).value)}
        >
          <option value="">Select source...</option>
          {sourceOptions.map((src) => (
            <option key={src} value={src}>{src}</option>
          ))}
        </SelectInput>
      </FormField>

      {/* CSV File Dropzone */}
      <FormField label="CSV File">
        <div
          class="border-2 border-dashed border-base-300 rounded-xl p-8 text-center hover:border-primary transition-colors cursor-pointer"
          onClick={() => document.querySelector<HTMLInputElement>('input[type="file"]')?.click()}
        >
          {fileName ? (
            <div class="space-y-2">
              <div class="text-lg font-medium">{fileName}</div>
              <div class="text-sm text-base-content/60">Click to replace file</div>
            </div>
          ) : (
            <div class="space-y-2">
              <svg class="mx-auto h-12 w-12 text-base-content/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <p class="text-base-content/60">Drop a CSV file here or click to browse</p>
            </div>
          )}
          <input
            type="file"
            accept=".csv"
            class="hidden"
            onChange={handleFileChange}
          />
        </div>
      </FormField>

      {/* Column Mapping Preview */}
      {parsedColumns.length > 0 && (
        <Card class="bg-base-200 shadow-sm">
          <CardBody>
            <CardTitle>Column Preview</CardTitle>
            <p class="text-sm text-base-content/60">
              <span data-testid="row-count">{parsedRowCount} rows detected</span>
            </p>
            <DataTable
              className="table-sm"
              head={
                <>
                  <th>Column Name</th>
                  <th>Type</th>
                </>
              }
            >
              {parsedColumns.map((col) => (
                <tr key={col.name}>
                  <td class="font-mono text-sm">{col.name}</td>
                  <td class="text-sm text-base-content/70">
                    {col.sample.length > 0 ? 'text' : '(empty)'}
                  </td>
                </tr>
              ))}
            </DataTable>
          </CardBody>
        </Card>
      )}

      {/* Import Button */}
      <Button
        type="submit"
        data-testid="import-submit-btn"
        block
        loading={isImporting}
        disabled={!listName || !defaultSource || parsedColumns.length === 0}
      >
        {isImporting ? 'Submitting...' : isBuyerMode ? 'Import Buyers' : 'Submit'}
      </Button>

      {/* Success Message */}
      {importResult && (
        <Alert variant="success" role="alert">
          Successfully imported {importResult.imported_count}{' '}
          {isBuyerList ? (
            <>
              buyers —{' '}
              <Link href="/buyers" class="link link-hover font-semibold">
                open the Buyers page
              </Link>{' '}
              to dial them.
            </>
          ) : (
            'leads!'
          )}
          {showBuyerBreakdown ? (
            <span class="block text-sm opacity-80" data-testid="import-counts">
              {createdCount} new buyers, {enrichedCount} enriched existing buyers,{' '}
              {duplicateCount} duplicates, {invalidCount} invalid or skipped rows.
            </span>
          ) : importResult.skipped_count ? (
            <span class="block text-sm opacity-80">
              {importResult.skipped_count} rows were skipped (duplicates or missing
              phone/address).
            </span>
          ) : null}
        </Alert>
      )}

      {/* Still-processing notice (ambiguous failure, server has not committed yet) */}
      {pendingNotice && (
        <Alert variant="info" role="status">
          {pendingNotice}
        </Alert>
      )}

      {/* Error Message */}
      {error && (
        <Alert variant="error" role="alert">
          {error}
        </Alert>
      )}
      </div>
    </form>
  );
}
