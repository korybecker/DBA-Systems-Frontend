/**
 * frontend/src/components/presenters/MarketingContractsModal.tsx
 *
 * Presenter for the agent-offer contract generator on the ADMIN Marketing page.
 * Pure props-only UI — every value and callback comes from
 * hooks/useMarketingContracts.ts (exposed via useMarketing().contracts).
 *
 * Lets the operator multi-select an agent's listings, set a per-listing asking
 * price, choose the contract-language toggles (EMD, Buyer pays agent fees, and
 * for Cash offers the Included Items & Seller Belongings section/day count),
 * and the deal-mode terms, generate versioned draft contracts, preview a
 * specific version's PDF, and revert a listing to an earlier version before the
 * final agent send-off.
 */

import {
  Alert,
  Badge,
  Button,
  FormField,
  LoadingBlock,
  Modal,
  TextInput,
  Toggle,
} from '../ui';
import { formatDateTime } from '../../lib/format';
import type { UseMarketingContractsResult } from '../../hooks/useMarketingContracts';

export function MarketingContractsModal({
  contractsEntry,
  isContractsOpen,
  closeContractsModal,
  agentListings,
  groups,
  groupSelected,
  removeGroup,
  setGroupPrice,
  selectAllUnassigned,
  isAssigned,
  prices,
  setPrice,
  terms,
  setTerm,
  termFields,
  includeEmd,
  setIncludeEmd,
  buyerPaysAgentFees,
  setBuyerPaysAgentFees,
  includeIncludedItems,
  setIncludeIncludedItems,
  sellerBelongingsDays,
  setSellerBelongingsDays,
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
  const { listings, selectedIds, isSelected, toggleListing, clearSelection } = agentListings;
  const assignedIds = new Set(groups.flatMap((group) => group.leadIds));
  const singleSelected = selectedIds.filter((id) => !assignedIds.has(id));
  const contractCount = groups.length + singleSelected.length;
  const isCashOffer = (entry.offer_type || 'Cash') === 'Cash';
  const addressOf = (listingId: string) =>
    listings.find((listing) => listing.id === listingId)?.address || listingId;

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
        Select the listings you want to offer. Check two or more and choose
        <strong> Group selected</strong> to put them on one joint contract (for
        example, two homes on one lot); ungrouped listings get one contract each.
        Generate, preview, and revert versions before the send-off. The send
        attaches every contract's current version.
      </p>
      <p class="text-xs text-base-content/60 mb-3">
        Offer type: <strong>{entry.offer_type || 'Cash'}</strong>
        {entry.agent_email ? ` · ${entry.agent_email}` : ''}
      </p>

      {/* ── Contract-language toggles ────────────────────────────────── */}
      <div class="rounded-box border border-base-300 p-3 mb-3 grid gap-2 sm:grid-cols-2">
        <div class="sm:col-span-2 text-sm font-semibold">Contract terms</div>
        <Toggle
          label="Include earnest money (EMD)"
          checked={includeEmd}
          onChange={setIncludeEmd}
          hint="Off removes every EMD reference; all other terms stay unchanged."
          size="sm"
          testId="marketing-contracts-include-emd"
        />
        <Toggle
          label="Buyer pays agent fees"
          checked={buyerPaysAgentFees}
          onChange={setBuyerPaysAgentFees}
          hint="Off says Seller pays its own agent/realtor fees; Buyer still pays customary closing costs."
          size="sm"
          testId="marketing-contracts-buyer-pays-agent-fees"
        />
        {isCashOffer && (
          <>
            <Toggle
              className="sm:col-span-2"
              label="Included Items & Seller Belongings section"
              checked={includeIncludedItems}
              onChange={setIncludeIncludedItems}
              hint="Off removes the Included Items & Seller Belongings paragraph and its AS-IS cross-reference."
              size="sm"
              testId="marketing-contracts-include-included-items"
            />
            <FormField
              className="sm:col-span-2"
              label="Seller belongings removal days"
              hint="Days after closing for Seller to remove personal belongings (1–365). Used when the section is included."
            >
              <TextInput
                type="number"
                min={1}
                max={365}
                step={1}
                value={sellerBelongingsDays}
                disabled={!includeIncludedItems}
                onInput={(e: any) => setSellerBelongingsDays(e.currentTarget.value)}
                data-testid="marketing-contracts-seller-belongings-days"
              />
            </FormField>
          </>
        )}
      </div>

      {/* ── Listings + per-listing price ─────────────────────────────── */}
      <div class="flex items-center justify-between my-2">
        <span class="text-sm font-semibold">Listings</span>
        <div class="flex items-center gap-2">
          <Button
            size="xs"
            variant="secondary"
            outline
            onClick={groupSelected}
            disabled={selectedIds.length < 2}
            data-testid="marketing-contracts-group-selected"
          >
            Group selected ({selectedIds.length})
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={selectAllUnassigned}
            disabled={listings.length === groups.reduce((n, g) => n + g.leadIds.length, 0)}
            data-testid="marketing-contracts-select-all"
          >
            Select all
          </Button>
        </div>
      </div>
      {agentListings.error && <Alert variant="error">{agentListings.error}</Alert>}
      <div class="max-h-64 overflow-auto rounded-box border border-base-300">
        {agentListings.isLoading ? (
          <LoadingBlock height="h-24" size="md" />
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
                  disabled={isAssigned(l.id)}
                  onChange={() => toggleListing(l.id)}
                  data-testid={`marketing-contracts-listing-${l.id}`}
                />
                <span class="text-sm flex-1 min-w-0 truncate" title={l.address}>
                  {l.address}
                </span>
                {isAssigned(l.id) && (
                  <Badge variant="info" size="sm">
                    Combined
                  </Badge>
                )}
                <div class="w-36 shrink-0">
                  <TextInput
                    type="number"
                    min={0}
                    placeholder="Asking price"
                    value={prices[l.id] ?? ''}
                    disabled={!isSelected(l.id) || isAssigned(l.id)}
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

      {/* ── Joint contracts (several addresses on one PDF) ───────────── */}
      {groups.length > 0 && (
        <div class="mt-4">
          <span class="text-sm font-semibold">Combined contracts</span>
          <ul class="mt-2 space-y-2">
            {groups.map((group) => (
              <li
                key={group.id}
                class="rounded-box border border-base-300 px-3 py-2"
                data-testid={`marketing-contracts-group-${group.id}`}
              >
                <div class="flex items-center gap-2">
                  <Badge variant="info" size="sm">
                    Joint
                  </Badge>
                  <span class="text-sm flex-1 min-w-0 truncate">
                    {group.leadIds.map(addressOf).join(' & ')}
                  </span>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => removeGroup(group.id)}
                    data-testid={`marketing-contracts-group-remove-${group.id}`}
                  >
                    Remove
                  </Button>
                </div>
                <div class="mt-2 w-48">
                  <TextInput
                    type="number"
                    min={0}
                    placeholder="Combined asking price"
                    value={group.price}
                    onInput={(e: any) => setGroupPrice(group.id, e.currentTarget.value)}
                    data-testid={`marketing-contracts-group-price-${group.id}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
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
          disabled={contractCount === 0}
          onClick={generateContracts}
          data-testid="marketing-contracts-generate"
        >
          Generate {contractCount > 1 ? `${contractCount} contracts` : 'contract'}
        </Button>
      </div>

      {/* ── Versions ─────────────────────────────────────────────────── */}
      <div class="divider">Versions</div>
      {documentsError && <Alert variant="error">{documentsError}</Alert>}
      {documentsLoading ? (
        <LoadingBlock height="h-24" size="md" />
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
                    {(doc.property_addresses?.length ?? 0) > 0
                      ? doc.property_addresses.join(' & ')
                      : doc.lead_address || doc.filename}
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
