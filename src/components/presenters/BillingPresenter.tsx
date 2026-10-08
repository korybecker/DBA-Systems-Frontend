/**
 * frontend/src/components/presenters/BillingPresenter.tsx
 *
 * Presenter for the ADMIN Billing & Infrastructure Expenses page
 * (/admin/billing). Pure UI — every prop comes from hooks/useBilling.ts.
 *
 * Sections: summary stats, download-report + sync actions, stale/mock-mode
 * notices, the static expense table (with tax-audit columns) and its
 * create/edit editor modal, and the Twilio + Meta usage breakdowns.
 */

import { useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  SelectInput,
  StatItem,
  Stats,
  TableEmptyRow,
  TableLoadingRow,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';
import type {
  ExpenseCadence,
  ExpenseCreatePayload,
  ExpenseItem,
  TaxCategory,
} from '../../api/client';
import { EXPENSE_CADENCES, TAX_CATEGORIES, type UseBillingResult } from '../../hooks/useBilling';
import { formatCurrency, formatDateTime } from '../../lib/format';

/** Human labels for Twilio usage categories (fallback: raw category). */
const CATEGORY_LABELS: Record<string, string> = {
  calls: 'Calls',
  recordings: 'Recordings',
  recordingstorage: 'Recording Storage',
  phonenumbers: 'Phone Numbers',
};

/** "professional_services" -> "Professional Services". */
function formatTaxCategory(category: string): string {
  return category
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

// ─────────────────────────────────────────────────────────────────────────────
// Editor modal form — keyed by expense id so opening a different expense
// remounts the form with fresh initial state (no effect-sync needed).
// ─────────────────────────────────────────────────────────────────────────────

interface ExpenseFormProps {
  expense: ExpenseItem | null;
  isSaving: boolean;
  saveError: string | null;
  onSave: (payload: ExpenseCreatePayload) => Promise<void>;
  onClose: () => void;
}

function ExpenseForm({ expense, isSaving, saveError, onSave, onClose }: ExpenseFormProps) {
  const [name, setName] = useState(expense?.name ?? '');
  const [vendor, setVendor] = useState(expense?.vendor ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [cadence, setCadence] = useState<ExpenseCadence>(expense?.cadence ?? 'monthly');
  const [startDate, setStartDate] = useState(expense?.start_date ?? '');
  const [endDate, setEndDate] = useState(expense?.end_date ?? '');
  const [notes, setNotes] = useState(expense?.notes ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState(expense?.invoice_number ?? '');
  const [taxCategory, setTaxCategory] = useState<TaxCategory>(expense?.tax_category ?? 'other');
  const [paymentDate, setPaymentDate] = useState(expense?.payment_date ?? '');
  const [taxDeductible, setTaxDeductible] = useState(expense?.tax_deductible ?? true);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    const parsed = parseFloat(amount);
    if (!name.trim() || !vendor.trim()) {
      setFormError('Name and vendor are required.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed < 0) {
      setFormError('Amount must be a non-negative number.');
      return;
    }
    if (!startDate) {
      setFormError('Start date is required.');
      return;
    }
    setFormError(null);
    await onSave({
      name: name.trim(),
      vendor: vendor.trim(),
      amount: parsed,
      cadence,
      start_date: startDate,
      end_date: endDate || null,
      notes: notes.trim() || null,
      invoice_number: invoiceNumber.trim() || null,
      tax_category: taxCategory,
      payment_date: paymentDate || null,
      tax_deductible: taxDeductible,
    });
  };

  return (
    <form onSubmit={handleSubmit} class="space-y-3">
      {saveError && <Alert variant="error">{saveError}</Alert>}
      {formError && <Alert variant="error">{formError}</Alert>}

      <FormField label="Name">
        <TextInput value={name} onInput={(e: any) => setName(e.target.value)} placeholder="Digital Ocean Droplet" required />
      </FormField>

      <FormField label="Vendor">
        <TextInput value={vendor} onInput={(e: any) => setVendor(e.target.value)} placeholder="DigitalOcean" required />
      </FormField>

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Amount ($)">
          <TextInput
            type="number"
            step="0.01"
            min="0"
            value={amount}
            onInput={(e: any) => setAmount(e.target.value)}
            placeholder="12.00"
            required
          />
        </FormField>

        <FormField label="Cadence">
          <SelectInput value={cadence} onChange={(e: any) => setCadence(e.target.value as ExpenseCadence)}>
            {EXPENSE_CADENCES.map((c) => (
              <option key={c} value={c}>
                {c === 'one_time' ? 'One-time' : c === 'monthly' ? 'Monthly' : 'Yearly'}
              </option>
            ))}
          </SelectInput>
        </FormField>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Start date">
          <TextInput type="date" value={startDate} onInput={(e: any) => setStartDate(e.target.value)} required />
        </FormField>

        <FormField label="End date" hint="Leave empty for ongoing">
          <TextInput type="date" value={endDate} onInput={(e: any) => setEndDate(e.target.value)} />
        </FormField>
      </div>

      <div class="divider my-1 text-xs text-base-content/50">Tax details</div>

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Tax category">
          <SelectInput value={taxCategory} onChange={(e: any) => setTaxCategory(e.target.value as TaxCategory)}>
            {TAX_CATEGORIES.map((c) => (
              <option key={c} value={c}>{formatTaxCategory(c)}</option>
            ))}
          </SelectInput>
        </FormField>

        <FormField label="Invoice #" hint="Vendor invoice / receipt reference">
          <TextInput value={invoiceNumber} onInput={(e: any) => setInvoiceNumber(e.target.value)} placeholder="INV-1234" />
        </FormField>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Payment date" hint="When the cost was paid">
          <TextInput type="date" value={paymentDate} onInput={(e: any) => setPaymentDate(e.target.value)} />
        </FormField>
        <div class="flex items-end pb-1">
          <Toggle
            label="Tax deductible"
            checked={taxDeductible}
            onChange={setTaxDeductible}
            hint="Uncheck for non-deductible costs"
          />
        </div>
      </div>

      <FormField label="Notes">
        <TextArea value={notes} onInput={(e: any) => setNotes(e.target.value)} rows={2} placeholder="Optional" />
      </FormField>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" loading={isSaving}>
          {expense ? 'Save Changes' : 'Add Expense'}
        </Button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Presenter
// ─────────────────────────────────────────────────────────────────────────────

export function BillingPresenter({
  summary,
  expenses,
  usage,
  metaUsage,
  isLoading,
  error,
  isDownloading,
  downloadError,
  downloadReport,
  isEditorOpen,
  editingExpense,
  openCreateModal,
  openEditModal,
  closeEditor,
  isSaving,
  saveError,
  saveExpense,
  busyExpenseId,
  deleteExpense,
  isSyncing,
  syncError,
  syncUsage,
  isMetaSyncing,
  metaSyncError,
  syncMetaUsage,
}: UseBillingResult) {
  const twilioConfigured = summary?.twilio_configured ?? usage?.configured ?? false;
  const twilioStale = (summary?.twilio_stale ?? false) || (usage?.stale ?? false);
  const syncedAt = summary?.twilio_synced_at ?? usage?.synced_at ?? null;

  const metaConfigured = summary?.meta_configured ?? metaUsage?.configured ?? false;
  const metaStale = (summary?.meta_stale ?? false) || (metaUsage?.stale ?? false);
  const metaSyncedAt = summary?.meta_synced_at ?? metaUsage?.synced_at ?? null;

  const activeDaily = usage?.daily.filter(
    (day) => day.amount > 0 || parseFloat(day.usage_quantity ?? '0') > 0
  ) ?? [];
  const activeMetaDaily = metaUsage?.daily.filter((day) => day.amount > 0) ?? [];

  return (
    <div class="space-y-6">
      <PageHeader
        title="Billing & Infrastructure"
        actions={
          <div class="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={downloadReport}
              loading={isDownloading}
            >
              Download Report
            </Button>
            <Button
              variant="secondary"
              onClick={syncUsage}
              loading={isSyncing}
              disabled={!twilioConfigured}
            >
              Sync Twilio Usage
            </Button>
          </div>
        }
      />

      {error && <Alert variant="error">{error}</Alert>}
      {syncError && <Alert variant="error">{syncError}</Alert>}
      {metaSyncError && <Alert variant="error">{metaSyncError}</Alert>}
      {downloadError && <Alert variant="error">{downloadError}</Alert>}

      {!isLoading && !twilioConfigured && (
        <Alert variant="info">
          Twilio credentials are not configured on this server — usage-based
          costs (calls, recordings, phone numbers) are unavailable.
        </Alert>
      )}

      {twilioConfigured && twilioStale && (
        <Alert variant="warning">
          Twilio usage data may be stale — the last sync failed or is outdated.
          {syncedAt ? ` Last synced ${formatDateTime(syncedAt)}.` : ''}
        </Alert>
      )}

      {!isLoading && !metaConfigured && (
        <Alert variant="info">
          Meta ad account credentials are not configured on this server — ad
          spend is unavailable.
        </Alert>
      )}

      {metaConfigured && metaStale && (
        <Alert variant="warning">
          Meta ad spend data may be stale — the last sync failed or is outdated.
          {metaSyncedAt ? ` Last synced ${formatDateTime(metaSyncedAt)}.` : ''}
        </Alert>
      )}

      {/* ── Summary stats ─────────────────────────────────────────────── */}
      <Stats>
        <StatItem
          title="Monthly Run Rate"
          value={summary ? formatCurrency(summary.monthly_run_rate) : '—'}
          desc={`${summary?.active_expense_count ?? 0} active recurring expenses`}
        />
        <StatItem
          title="MTD Static"
          value={summary ? formatCurrency(summary.mtd_static) : '—'}
          desc="Prorated by days active"
        />
        <StatItem
          title="MTD Twilio Usage"
          value={summary ? formatCurrency(summary.mtd_twilio) : '—'}
          desc={syncedAt ? `Synced ${formatDateTime(syncedAt)}` : 'Not synced yet'}
        />
        <StatItem
          title="MTD Meta Ads"
          value={summary ? formatCurrency(summary.mtd_meta) : '—'}
          desc={metaSyncedAt ? `Synced ${formatDateTime(metaSyncedAt)}` : 'Not synced yet'}
        />
        <StatItem
          title="MTD Total"
          variant="primary"
          value={summary ? formatCurrency(summary.mtd_total) : '—'}
          desc="Static + usage + ads"
        />
      </Stats>

      {/* ── Static expenses ───────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <div class="flex items-center justify-between">
            <CardTitle>Static Expenses</CardTitle>
            <Button size="sm" onClick={openCreateModal}>
              Add Expense
            </Button>
          </div>

          <DataTable
            framed={false}
            head={
              <>
                <th>Name</th>
                <th>Vendor</th>
                <th>Amount</th>
                <th>Cadence</th>
                <th>Tax Category</th>
                <th>Invoice #</th>
                <th>Start</th>
                <th>Monthly Equiv.</th>
                <th></th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={9} />
            ) : expenses.length === 0 ? (
              <TableEmptyRow colSpan={9} message="No expenses yet — add your first infrastructure cost." />
            ) : (
              expenses.map((expense) => (
                <tr key={expense.id}>
                  <td class="font-semibold">{expense.name}</td>
                  <td>{expense.vendor}</td>
                  <td>{formatCurrency(expense.amount)}</td>
                  <td>
                    <Badge variant={expense.cadence === 'one_time' ? 'warning' : 'info'} size="sm">
                      {expense.cadence === 'one_time' ? 'one-time' : expense.cadence}
                    </Badge>
                  </td>
                  <td>
                    {formatTaxCategory(expense.tax_category)}
                    {!expense.tax_deductible && (
                      <span class="text-xs text-base-content/50"> (non-deductible)</span>
                    )}
                  </td>
                  <td>{expense.invoice_number || '—'}</td>
                  <td>{expense.start_date}</td>
                  <td>
                    {expense.monthly_equivalent !== null
                      ? formatCurrency(expense.monthly_equivalent)
                      : '—'}
                  </td>
                  <td class="text-right space-x-1">
                    <Button size="xs" variant="ghost" onClick={() => openEditModal(expense)}>
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="error"
                      outline
                      loading={busyExpenseId === expense.id}
                      onClick={() => deleteExpense(expense)}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </DataTable>
        </CardBody>
      </Card>

      {/* ── Twilio usage ──────────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <CardTitle>Twilio Usage (last {usage?.days ?? 30} days)</CardTitle>

          {isLoading ? (
            <div class="flex justify-center py-8">
              <span class="loading loading-spinner loading-md"></span>
            </div>
          ) : !usage || usage.totals_by_category.length === 0 ? (
            <p class="text-base-content/50 py-4">
              {twilioConfigured
                ? 'No usage recorded in this window yet.'
                : 'Usage tracking activates once Twilio credentials are configured.'}
            </p>
          ) : (
            <>
              <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                {usage.totals_by_category.map((total) => (
                  <div key={total.category} class="bg-base-200 rounded-box p-3">
                    <div class="text-sm text-base-content/60">
                      {CATEGORY_LABELS[total.category] ?? total.category}
                    </div>
                    <div class="text-xl font-bold">{formatCurrency(total.amount)}</div>
                    {total.usage_quantity && (
                      <div class="text-xs text-base-content/50">
                        {total.usage_quantity} {total.usage_unit ?? ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <DataTable
                framed={false}
                head={
                  <>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Usage</th>
                    <th>Cost</th>
                  </>
                }
              >
                {activeDaily.length === 0 ? (
                  <TableEmptyRow colSpan={4} message="No daily records in this window." />
                ) : (
                  activeDaily.map((day) => (
                    <tr key={`${day.date}-${day.category}`}>
                      <td>{day.date}</td>
                      <td>{CATEGORY_LABELS[day.category] ?? day.category}</td>
                      <td>
                        {day.usage_quantity ?? '—'} {day.usage_unit ?? ''}
                      </td>
                      <td>{formatCurrency(day.amount)}</td>
                    </tr>
                  ))
                )}
              </DataTable>
            </>
          )}
        </CardBody>
      </Card>

      {/* ── Meta ad spend ─────────────────────────────────────────────── */}
      <Card>
        <CardBody>
          <div class="flex items-center justify-between">
            <CardTitle>Meta Ads (last {metaUsage?.days ?? 30} days)</CardTitle>
            <Button
              size="sm"
              variant="secondary"
              onClick={syncMetaUsage}
              loading={isMetaSyncing}
              disabled={!metaConfigured}
            >
              Sync Meta Ads
            </Button>
          </div>

          {isLoading ? (
            <div class="flex justify-center py-8">
              <span class="loading loading-spinner loading-md"></span>
            </div>
          ) : !metaUsage || metaUsage.daily.length === 0 ? (
            <p class="text-base-content/50 py-4">
              {metaConfigured
                ? 'No ad spend recorded in this window yet.'
                : 'Ad spend tracking activates once Meta ad credentials are configured.'}
            </p>
          ) : (
            <>
              <div class="mb-4 bg-base-200 rounded-box p-3 inline-block">
                <div class="text-sm text-base-content/60">Total spend (last {metaUsage.days} days)</div>
                <div class="text-xl font-bold">
                  {formatCurrency(metaUsage.total_amount)}
                  {metaUsage.currency && metaUsage.currency !== 'USD' ? ` ${metaUsage.currency}` : ''}
                </div>
              </div>

              <DataTable
                framed={false}
                head={
                  <>
                    <th>Date</th>
                    <th>Spend</th>
                  </>
                }
              >
                {activeMetaDaily.length === 0 ? (
                  <TableEmptyRow colSpan={2} message="No daily records in this window." />
                ) : (
                  activeMetaDaily.map((day) => (
                    <tr key={day.date}>
                      <td>{day.date}</td>
                      <td>
                        {formatCurrency(day.amount)}
                        {day.currency && day.currency !== 'USD' ? ` ${day.currency}` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </DataTable>
            </>
          )}
        </CardBody>
      </Card>

      {/* ── Editor modal ──────────────────────────────────────────────── */}
      <Modal
        open={isEditorOpen}
        onClose={closeEditor}
        title={editingExpense ? `Edit: ${editingExpense.name}` : 'Add Expense'}
        lockClose={isSaving}
      >
        {/* Key remounts the form per expense so edit prefill stays simple. */}
        <ExpenseForm
          key={editingExpense?.id ?? 'new'}
          expense={editingExpense}
          isSaving={isSaving}
          saveError={saveError}
          onSave={saveExpense}
          onClose={closeEditor}
        />
      </Modal>
    </div>
  );
}
