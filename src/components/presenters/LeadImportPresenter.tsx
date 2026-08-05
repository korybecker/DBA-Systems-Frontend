/**
 * components/presenters/LeadImportPresenter.tsx
 *
 * Presenter component for the CSV bulk import page.
 * Pure UI — receives all data and callbacks as props.
 * Uses DaisyUI classes for all styling.
 */

interface CsvColumn {
  name: string;
  sample: string;
}

interface LeadImportPresenterProps {
  listName: string;
  fileName: string | null;
  parsedColumns: CsvColumn[];
  parsedRowCount: number;
  isImporting: boolean;
  importResult: { imported_count: number } | null;
  error: string | null;
  onListNameChange: (value: string) => void;
  onFileSelect: (file: File) => void;
  onImport: () => void;
}

export function LeadImportPresenter({
  listName,
  fileName,
  parsedColumns,
  parsedRowCount,
  isImporting,
  importResult,
  error,
  onListNameChange,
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
      <h1 class="text-2xl font-bold">Bulk Lead Import</h1>

      {/* Campaign List Name */}
      <div class="form-control w-full">
        <label class="label">
          <span class="label-text">Campaign List Name</span>
        </label>
        <input
          type="text"
          name="list_name"
          class="input input-bordered w-full"
          placeholder="e.g., Propwire Denver Jan 2026"
          value={listName}
          onInput={(e: Event) => onListNameChange((e.target as HTMLInputElement).value)}
          onChange={(e: Event) => onListNameChange((e.target as HTMLInputElement).value)}
        />
      </div>

      {/* CSV File Dropzone */}
      <div class="form-control w-full">
        <label class="label">
          <span class="label-text">CSV File</span>
        </label>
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
      </div>

      {/* Column Mapping Preview */}
      {parsedColumns.length > 0 && (
        <div class="card bg-base-200 shadow-sm">
          <div class="card-body">
            <h2 class="card-title">Column Preview</h2>
            <p class="text-sm text-base-content/60">
              <span data-testid="row-count">{parsedRowCount} rows detected</span>
            </p>
            <div class="overflow-x-auto">
              <table class="table table-zebra table-sm">
                <thead>
                  <tr>
                    <th>Column Name</th>
                    <th>Type</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedColumns.map((col) => (
                    <tr key={col.name}>
                      <td class="font-mono text-sm">{col.name}</td>
                      <td class="text-sm text-base-content/70">
                        {col.sample.length > 0 ? 'text' : '(empty)'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Import Button */}
      <button
        type="submit"
        data-testid="import-submit-btn"
        class="btn btn-primary w-full"
        disabled={isImporting || !listName || parsedColumns.length === 0}
      >
        {isImporting ? (
          <span class="loading loading-spinner loading-sm"></span>
        ) : null}
        {isImporting ? 'Submitting...' : 'Submit'}
      </button>

      {/* Success Message */}
      {importResult && (
        <div role="alert" class="alert alert-success">
          <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>Successfully imported {importResult.imported_count} leads!</span>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div role="alert" class="alert alert-error">
          <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{error}</span>
        </div>
      )}
      </div>
    </form>
  );
}
