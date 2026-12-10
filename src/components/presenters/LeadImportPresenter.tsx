/**
 * components/presenters/LeadImportPresenter.tsx
 *
 * Presenter component for the CSV bulk import page.
 * Pure UI — receives all data and callbacks as props.
 * Built on the unified ui/ design-system primitives.
 */

import { LEAD_SOURCES } from '../../hooks/useLeads';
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

interface CsvColumn {
  name: string;
  sample: string;
}

interface LeadImportPresenterProps {
  listName: string;
  isBuyerList: boolean;
  defaultSource: string;
  fileName: string | null;
  parsedColumns: CsvColumn[];
  parsedRowCount: number;
  isImporting: boolean;
  importResult: { imported_count: number } | null;
  error: string | null;
  onListNameChange: (value: string) => void;
  onBuyerListChange: (value: boolean) => void;
  onDefaultSourceChange: (value: string) => void;
  onFileSelect: (file: File) => void;
  onImport: () => void;
}

export function LeadImportPresenter({
  listName,
  isBuyerList,
  defaultSource,
  fileName,
  parsedColumns,
  parsedRowCount,
  isImporting,
  importResult,
  error,
  onListNameChange,
  onBuyerListChange,
  onDefaultSourceChange,
  onFileSelect,
  onImport,
}: LeadImportPresenterProps) {
  const handleFileChange = (e: Event) => {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      onFileSelect(target.files[0]);
    }
  };

  return (
    <form data-testid="import-form" onSubmit={(e) => { e.preventDefault(); onImport(); }}>
      <div class="p-4 max-w-3xl mx-auto space-y-6">
      <PageHeader title="Bulk Lead Import" />

      {/* Campaign List Name */}
      <FormField label="Campaign List Name">
        <TextInput
          type="text"
          name="list_name"
          placeholder="e.g., Propwire Denver Jan 2026"
          value={listName}
          onInput={(e: Event) => onListNameChange((e.target as HTMLInputElement).value)}
          onChange={(e: Event) => onListNameChange((e.target as HTMLInputElement).value)}
        />
      </FormField>

      {/* Buyer list flag */}
      <Toggle
        label="These are prospective buyers"
        checked={isBuyerList}
        onChange={onBuyerListChange}
        testId="buyer-list-toggle"
        hint="Creates a buyer list on the Buyers page and sends these contacts straight into the buyer power dialer."
      />

      {/* Default source — required attribution for rows that don't carry their own
          `lead_source` column. */}
      <FormField
        label="Default Lead Source *"
        hint="Applied to every row without its own lead_source value. Required so imports never land in an unattributed bucket."
      >
        <SelectInput
          name="default_source"
          data-testid="default-source"
          value={defaultSource}
          required
          onChange={(e: Event) => onDefaultSourceChange((e.target as HTMLSelectElement).value)}
        >
          <option value="">Select source...</option>
          {LEAD_SOURCES.map((src) => (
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
        {isImporting ? 'Submitting...' : 'Submit'}
      </Button>

      {/* Success Message */}
      {importResult && (
        <Alert variant="success" role="alert">
          Successfully imported {importResult.imported_count}{' '}
          {isBuyerList ? 'buyers — open the Buyers page to dial them.' : 'leads!'}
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
