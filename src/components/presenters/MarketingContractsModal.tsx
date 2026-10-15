/**
 * frontend/src/components/presenters/MarketingContractsModal.tsx
 *
 * Presenter for the agent-offer contract generator on the ADMIN Marketing page.
 * Pure props-only UI — every value and callback comes from
 * hooks/useMarketingContracts.ts (exposed via useMarketing().contracts).
 *
 * Lets the operator multi-select an agent's listings, set a per-listing asking
 * price and the deal-mode terms, generate versioned draft contracts, preview a
 * specific version's PDF, and revert a listing to an earlier version before the
 * final agent send-off.
 */

import {
  Alert,
  Badge,
  Button,
  FormField,
  Modal,
  TextInput,
} from '../ui';
import { formatDateTime } from '../../lib/format';
import type { UseMarketingContractsResult } from '../../hooks/useMarketingContracts';

export function MarketingContractsModal({
  contractsEntry,
  isContractsOpen,
  closeContractsModal,
  agentListings,
  prices,
  setPrice,
  terms,
  setTerm,
  termFields,
  documents,
  documentsLoading,
  documentsError,
  isGenerating,
  generateError,
  generateNotice,
  generateContracts,
  previewingDocId,
  previewDocument,
  revertingDocId,
  revertDocument,
}: UseMarketingContractsResult) {
  if (!contractsEntry) return null;

  const entry = contractsEntry;
  const { listings, selectedIds, isSelected, toggleListing, selectAll, clearSelection } = agentListings;

  return (
    <Modal
      open={isContractsOpen}
      onClose={closeContractsModal}
      title={`Contracts — ${entry.agent_name || 'Agent'}`}
      maxWidth="2xl"
      lockClose={isGenerating}
      testId="marketing-contracts-modal"
    >
      {generateError && <Alert variant="error">{generateError}</Alert>}
      {generateNotice && <Alert variant="success">{generateNotice}</Alert>}

      <p class="text-sm text-base-content/70 mb-3">
        Generate one draft contract per selected listing, preview each version, and revert to an
        earlier version before the send-off. The send attaches every listing's current version.
      </p>
      <p class="text-xs text-base-content/60 mb-3">
        Offer type: <strong>{entry.offer_type || 'Cash'}</strong>
        {entry.agent_email ? ` · ${entry.agent_email}` : ''}
      </p>

      {/* ── Listings + per-listing price ─────────────────────────────── */}
      <div class="flex items-center justify-between my-2">
        <span class="text-sm font-semibold">Listings</span>
        <Button
          size="xs"
          variant="ghost"
          onClick={selectAll}
          disabled={listings.length === 0}
          data-testid="marketing-contracts-select-all"
        >
          {selectedIds.length === listings.length && listings.length > 0 ? 'Clear all' : 'Select all'}
        </Button>
      </div>
      {agentListings.error && <Alert variant="error">{agentListings.error}</Alert>}
      <div class="max-h-64 overflow-auto rounded-box border border-base-300">
        {agentListings.isLoading ? (
          <div class="text-center py-6">
            <span class="loading loading-spinner loading-md"></span>
          </div>
        ) : listings.length === 0 ? (
          <p class="text-center py-6 text-base-content/50">
            This agent has no listings with an address yet.
          </p>
        ) : (
          <ul>
            {listings.map((l) => (
              <li
                key={l.id}
                class="flex items-center gap-3 px-3 py-2 border-b border-base-200 last:border-0"
              >
                <input
                  type="checkbox"
                  class="checkbox checkbox-sm"
                  checked={isSelected(l.id)}
                  onChange={() => toggleListing(l.id)}
                  data-testid={`marketing-contracts-listing-${l.id}`}
                />
                <span class="text-sm flex-1 min-w-0 truncate" title={l.address}>
                  {l.address}
                </span>
                <div class="w-36 shrink-0">
                  <TextInput
                    type="number"
                    min={0}
                    placeholder="Asking price"
                    value={prices[l.id] ?? ''}
                    disabled={!isSelected(l.id)}
                    onInput={(e: any) => setPrice(l.id, e.currentTarget.value)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selectedIds.length > 0 && (
        <button
          type="button"
          class="link link-hover text-xs text-base-content/50 mt-1"
          onClick={clearSelection}
        >
          Clear selection
        </button>
      )}

      {/* ── Deal-mode terms ──────────────────────────────────────────── */}
      {termFields.length > 0 && (
        <div class="mt-4 grid gap-3 sm:grid-cols-2">
          {termFields.map((f) => (
            <FormField key={f.key} label={f.label} hint={f.hint}>
              <TextInput
                type="number"
                min={0}
                value={terms[f.key] ?? ''}
                onInput={(e: any) => setTerm(f.key, e.currentTarget.value)}
                data-testid={`marketing-contracts-term-${f.key}`}
              />
            </FormField>
          ))}
        </div>
      )}

      <div class="modal-action">
        <Button variant="ghost" onClick={closeContractsModal} disabled={isGenerating}>
          Close
        </Button>
        <Button
          loading={isGenerating}
          disabled={selectedIds.length === 0}
          onClick={generateContracts}
          data-testid="marketing-contracts-generate"
        >
          Generate {selectedIds.length > 1 ? `${selectedIds.length} contracts` : 'contract'}
        </Button>
      </div>

      {/* ── Versions ─────────────────────────────────────────────────── */}
      <div class="divider">Versions</div>
      {documentsError && <Alert variant="error">{documentsError}</Alert>}
      {documentsLoading ? (
        <div class="text-center py-6">
          <span class="loading loading-spinner loading-md"></span>
        </div>
      ) : documents.length === 0 ? (
        <p class="text-base-content/50 py-2 text-sm">
          No contracts generated yet. Select listings and generate.
        </p>
      ) : (
        <ul class="space-y-2">
          {documents.map((doc) => (
            <li
              key={doc.id}
              class="flex items-center gap-2 rounded-box border border-base-300 px-3 py-2"
            >
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <Badge variant={doc.is_current ? 'success' : 'neutral'} size="sm">
                    V{doc.version}
                  </Badge>
                  {doc.is_current && <span class="text-xs text-success">current</span>}
                  <span class="text-sm truncate" title={doc.filename}>
                    {doc.lead_address || doc.filename}
                  </span>
                </div>
                <div class="text-xs text-base-content/50 truncate">
                  {doc.filename} · {formatDateTime(doc.created_at)}
                </div>
              </div>
              <Button
                size="xs"
                variant="ghost"
                loading={previewingDocId === doc.id}
                onClick={() => void previewDocument(doc)}
              >
                Preview
              </Button>
              {!doc.is_current && (
                <Button
                  size="xs"
                  variant="secondary"
                  outline
                  loading={revertingDocId === doc.id}
                  onClick={() => void revertDocument(doc)}
                >
                  Revert
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
