/**
 * frontend/src/components/presenters/DocumentsPresenter.tsx
 *
 * Global Documents registry presenter — Execution → Documents (/documents).
 * DataTable of drafts + envelopes with kind/status/template/operator/date/search
 * filters, pagination, and the standardized LoadingBlock / TableEmptyRow / Alert
 * states. All fetching/filter/pagination state comes from hooks/useDocuments.ts.
 */

import type { useDocuments } from '../../hooks/useDocuments';
import { canCustomizeDocuments } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import { OfferModal } from './OfferModal';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  DataTable,
  FormField,
  PageHeader,
  Pagination,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
} from '../ui';

type DocumentsPresenterProps = ReturnType<typeof useDocuments>;

const KIND_OPTIONS = [
  { value: '', label: 'All kinds' },
  { value: 'draft', label: 'Draft' },
  { value: 'envelope', label: 'Envelope' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'draft_sent', label: 'Draft sent' },
  { value: 'sent', label: 'Sent' },
  { value: 'viewed', label: 'Viewed' },
  { value: 'completed', label: 'Completed' },
  { value: 'declined', label: 'Declined' },
  { value: 'expired', label: 'Expired' },
  { value: 'voided', label: 'Voided' },
];

const TEMPLATE_OPTIONS = [
  { value: '', label: 'All templates' },
  { value: 'dts_purchase_agreement', label: 'DTS Purchase' },
  { value: 'agent_purchase_agreement', label: 'Agent Purchase' },
  { value: 'creative_agent_agreement', label: 'Creative (Seller Financing)' },
  { value: 'novation_agreement', label: 'Novation (Flip)' },
  { value: 'cash_purchase_agreement', label: 'Cash Purchase' },
];

function kindVariant(kind: string): import('../ui').BadgeVariant {
  return kind === 'envelope' ? 'primary' : 'ghost';
}

function statusVariant(status: string): import('../ui').BadgeVariant {
  switch (status) {
    case 'draft_sent': return 'ghost';
    case 'sent': return 'info';
    case 'viewed': return 'accent';
    case 'completed': return 'success';
    case 'declined': return 'error';
    case 'expired': return 'warning';
    case 'voided': return 'neutral';
    default: return 'neutral';
  }
}

function formatTemplateKey(key: string): string {
  return key.split('_').join(' ').replace(/\b\w/g, (c: string) => c.toUpperCase());
}

export function DocumentsPresenter(props: DocumentsPresenterProps) {
  const {
    items,
    total,
    pages,
    currentPage,
    filter,
    setFilterField,
    clearFilters,
    hasActiveFilters,
    setPage,
    error,
    isLoading,
    viewContract,
    downloadingDocId,
    downloadError,
    isNewDocumentOpen,
    newDocumentMessage,
    openNewDocument,
    closeNewDocument,
    handleNewDocumentSuccess,
  } = props;

  return (
    <div class="space-y-4">
      <PageHeader
        title="Documents"
        subtitle="Every generated draft and Documenso envelope in your organization — searchable, filterable, paginated, and viewable once signed."
        actions={
          <Button onClick={openNewDocument}>New Document</Button>
        }
      />

      {error && <Alert variant="error">{error}</Alert>}
      {downloadError && <Alert variant="error">{downloadError}</Alert>}
      {newDocumentMessage && <Alert variant="success">{newDocumentMessage}</Alert>}

      {/* Filters */}
      <Card>
        <CardBody>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <FormField label="Search">
              <TextInput
                placeholder="Title or template…"
                value={filter.search}
                onInput={(e) => setFilterField('search', (e.target as HTMLInputElement).value)}
              />
            </FormField>
            <FormField label="Kind">
              <SelectInput
                value={filter.kind}
                onChange={(e) => setFilterField('kind', (e.target as HTMLSelectElement).value)}
              >
                {KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectInput>
            </FormField>
            <FormField label="Status">
              <SelectInput
                value={filter.status}
                onChange={(e) => setFilterField('status', (e.target as HTMLSelectElement).value)}
              >
                {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectInput>
            </FormField>
            <FormField label="Template">
              <SelectInput
                value={filter.template_key}
                onChange={(e) => setFilterField('template_key', (e.target as HTMLSelectElement).value)}
              >
                {TEMPLATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectInput>
            </FormField>
            <FormField label="Operator (created_by)">
              <TextInput
                placeholder="Username…"
                value={filter.created_by}
                onInput={(e) => setFilterField('created_by', (e.target as HTMLInputElement).value)}
              />
            </FormField>
            <FormField label="Date from">
              <TextInput
                type="date"
                value={filter.date_from}
                onInput={(e) => setFilterField('date_from', (e.target as HTMLInputElement).value)}
              />
            </FormField>
            <FormField label="Date to">
              <TextInput
                type="date"
                value={filter.date_to}
                onInput={(e) => setFilterField('date_to', (e.target as HTMLInputElement).value)}
              />
            </FormField>
            <div class="flex items-end">
              <Button variant="ghost" size="sm" onClick={clearFilters} disabled={!hasActiveFilters}>
                Clear filters
              </Button>
            </div>
          </div>
          <p class="text-xs text-base-content/50 mt-3">
            Showing {items.length} of {total} documents · page {currentPage} of {pages}
          </p>
        </CardBody>
      </Card>

      {/* Table */}
      <DataTable
        framed
        pinRows
        testId="documents-table"
        head={
          <>
            <th>Title</th>
            <th>Kind</th>
            <th>Status</th>
            <th>Template</th>
            <th>Created</th>
            <th>By</th>
            <th>Envelope</th>
            <th>Actions</th>
          </>
        }
      >
        {isLoading ? (
          <TableLoadingRow colSpan={8} />
        ) : items.length === 0 ? (
          <TableEmptyRow
            colSpan={8}
            message={hasActiveFilters ? 'No documents match the current filters.' : 'No documents generated yet — drafts and signed offer envelopes will appear here.'}
          />
        ) : (
          items.map((doc) => (
            <tr key={doc.id} class="hover">
              <td class="font-medium truncate max-w-[22rem]" title={doc.title}>{doc.title}</td>
              <td><Badge variant={kindVariant(doc.kind)} size="sm">{doc.kind}</Badge></td>
              <td><Badge variant={statusVariant(doc.status)} size="sm">{doc.status}</Badge></td>
              <td class="text-sm">{formatTemplateKey(doc.template_key)}</td>
              <td class="text-sm text-base-content/60">{formatDateTime(doc.created_at)}</td>
              <td class="text-sm font-mono truncate max-w-[12rem]" title={doc.created_by ?? ''}>{doc.created_by ?? '—'}</td>
              <td class="text-xs font-mono truncate max-w-[10rem]" title={doc.documenso_document_id ?? ''}>{doc.documenso_document_id ? `${doc.documenso_document_id.slice(0, 8)}…` : '—'}</td>
              <td>
                {doc.status === 'completed' && doc.pdf_storage_key ? (
                  <Button
                    variant="primary"
                    size="xs"
                    loading={downloadingDocId === doc.id}
                    onClick={() => viewContract(doc.id)}
                  >
                    View contract
                  </Button>
                ) : (
                  <span class="text-xs text-base-content/40" title="Available once the Documenso envelope is completed and archived.">
                    —
                  </span>
                )}
              </td>
            </tr>
          ))
        )}
      </DataTable>

      <div class="flex justify-end">
        <Pagination page={currentPage} totalPages={pages} onPageChange={(p) => setPage(p)} />
      </div>

      <OfferModal
        isOpen={isNewDocumentOpen}
        entitySelector
        canEditDocument={canCustomizeDocuments.value}
        onClose={closeNewDocument}
        onSuccess={handleNewDocumentSuccess}
      />
    </div>
  );
}
