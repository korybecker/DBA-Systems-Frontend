/**
 * frontend/src/pages/Agents.tsx
 *
 * IDE-style Agents page.
 * Pure wiring — all state, side effects, and API calls live in
 * hooks/useAgents.ts. Renders via AgentsPresenter plus the agent modals.
 */

import { AgentsPresenter } from '../components/presenters/AgentsPresenter';
import { ContactTimelineContainer } from '../components/containers/ContactTimelineContainer';
import { AgentDetailsModal } from '../components/presenters/AgentDetailsModal';
import { MarketSearchModal } from '../components/presenters/MarketSearchModal';
import { EditMarketsModal } from '../components/presenters/EditMarketsModal';
import { FollowUpModal } from '../components/presenters/FollowUpModal';
import { AddAgentModal } from '../components/presenters/AddAgentModal';
import { OfferModal } from '../components/presenters/OfferModal';
import { Alert } from '../components/ui';
import { authState, canCustomizeDocuments } from '../lib/auth';
import { usableAgentEmail } from '../lib/email';
import { useOfferModalTarget } from '../hooks/useOfferModalTarget';
import { useOrgOperators } from '../hooks/useOrgOperators';
import { useAgents } from '../hooks/useAgents';
import { apiGetCallLogs, apiCreateRecordingAudioUrl } from '../api/client';

export function Agents() {
  const {
    campaignLists,
    activeListId,
    agents,
    openTabs,
    totalCount,
    currentPage,
    totalPages,
    isLoading,
    onSelectList,
    onCloseTab,
    onPageChange,
    isDetailsModalOpen,
    setIsDetailsModalOpen,
    isMarketModalOpen,
    setIsMarketModalOpen,
    isEditMarketsModalOpen,
    setIsEditMarketsModalOpen,
    isScheduleModalOpen,
    setIsScheduleModalOpen,
    selectedAgent,
    agentProperties,
    agentEvent,
    markets,
    handleRowClick,
    handleOpenMarketSearch,
    handleOpenEditMarkets,
    handleBackToMarketSearch,
    canEditMarkets,
    handleCreateMarket,
    handleUpdateMarket,
    handleDeleteMarket,
    handleScheduleEvent,
    handleSaveAgent,
    handleChangeStatus,
    handleSendToCallAgain,
    handleAssignCampaignList,
    handleCreateCampaignList,
    onCreateList,
    handleDeleteAgent,
    handleScheduleMeeting,
    handleAddPocketListing,
    isOfferModalOpen,
    handleOpenOffer,
    handleCloseOffer,
    offerSuccessMessage,
    handleOfferSuccess,
    isAddModalOpen,
    setIsAddModalOpen,
    agentSearch,
    setAgentSearch,
    agentResults,
    agentSearching,
    showAgentDropdown,
    setShowAgentDropdown,
    handleSearchSelectAgent,
    handleCreateAgent,
    selectedMarket,
    onMarketChange,
    showMarketFilter,
    ownerFilter,
    onOwnerFilterChange,
    relationshipFilter,
    onRelationshipFilterChange,
    acquisitionFilter,
    onAcquisitionFilterChange,
    durableCampaigns,
    onUpdateCheckIn,
    onRecordMeaningfulInteraction,
    onAddMembership,
    onRemoveMembership,
    selectedAgentIds,
    onToggleAgentSelect,
    onToggleSelectAllAgents,
    onBulkAssignOwner,
    onUpdateAgentOwner,
    canDeleteLists,
    onDeleteList,
    listDeleteError,
    onClearListDeleteError,
    canClaimHere,
    claimBusyListId,
    claimError,
    onClearClaimError,
    onClaimList,
    onUnclaimList,
    isClaimedByMe,
    canAdminRelease,
    error,
  } = useAgents();

  const { operators: orgOperators } = useOrgOperators();
  const currentOperatorId = authState.value.profile?.id ?? null;

  // Shared OfferModal prop-bag (PR 4 §8.4). The Agents flow targets the agent
  // itself and prefills both seller and agent identity from its record.
  const offerTarget = useOfferModalTarget(
    selectedAgent
      ? {
          id: selectedAgent.id,
          source: 'agents',
          email: usableAgentEmail(selectedAgent.email),
          sellerName: selectedAgent.full_name,
          agentName: selectedAgent.full_name,
          agentEmail: usableAgentEmail(selectedAgent.email),
        }
      : null,
  );

  return (
    <>
      <AgentsPresenter
        campaignLists={campaignLists}
        activeListId={activeListId}
        agents={agents}
        openTabs={openTabs}
        totalCount={totalCount}
        currentPage={currentPage}
        totalPages={totalPages}
        isLoading={isLoading}
        error={error}
        onSelectList={onSelectList}
        onCloseTab={onCloseTab}
        onCreateList={onCreateList}
        onPageChange={onPageChange}
        onRowClick={handleRowClick}
        onOpenMarketSearch={handleOpenMarketSearch}
        onAddAgent={() => setIsAddModalOpen(true)}
        agentSearch={agentSearch}
        onAgentSearchChange={setAgentSearch}
        agentResults={agentResults}
        agentSearching={agentSearching}
        showAgentDropdown={showAgentDropdown}
        onShowAgentDropdown={setShowAgentDropdown}
        onSearchSelectAgent={handleSearchSelectAgent}
        markets={markets}
        selectedMarket={selectedMarket}
        onMarketChange={onMarketChange}
        showMarketFilter={showMarketFilter}
        canDeleteLists={canDeleteLists}
        onDeleteList={onDeleteList}
        listDeleteError={listDeleteError}
        onClearListDeleteError={onClearListDeleteError}
        canClaimHere={canClaimHere}
        claimBusyListId={claimBusyListId}
        claimError={claimError}
        onClearClaimError={onClearClaimError}
        onClaimList={onClaimList}
        onUnclaimList={onUnclaimList}
        isClaimedByMe={isClaimedByMe}
        canAdminRelease={canAdminRelease}
        operators={orgOperators}
        ownerFilter={ownerFilter}
        onOwnerFilterChange={onOwnerFilterChange}
        relationshipFilter={relationshipFilter}
        onRelationshipFilterChange={onRelationshipFilterChange}
        acquisitionFilter={acquisitionFilter}
        onAcquisitionFilterChange={onAcquisitionFilterChange}
        selectedAgentIds={selectedAgentIds}
        onToggleAgentSelect={onToggleAgentSelect}
        onToggleSelectAllAgents={onToggleSelectAllAgents}
        onBulkAssignOwner={onBulkAssignOwner}
        onUpdateAgentOwner={onUpdateAgentOwner}
        currentOperatorId={currentOperatorId}
      />

      <AgentDetailsModal
        isOpen={isDetailsModalOpen}
        agent={selectedAgent}
        properties={agentProperties}
        event={agentEvent}
        onClose={() => setIsDetailsModalOpen(false)}
        onDelete={handleDeleteAgent}
        onChangeStatus={handleChangeStatus}
        campaignLists={campaignLists}
        onAssignCampaignList={handleAssignCampaignList}
        onCreateCampaignList={handleCreateCampaignList}
        onScheduleMeeting={handleScheduleMeeting}
        onSubmitOffer={handleOpenOffer}
        onSendToCallAgain={handleSendToCallAgain}
        onSaveAgent={handleSaveAgent}
        onAddPocketListing={handleAddPocketListing}
        loadCallLogs={apiGetCallLogs}
        createRecordingAudioUrl={apiCreateRecordingAudioUrl}
        operators={orgOperators}
        currentOperatorId={currentOperatorId}
        durableCampaigns={durableCampaigns}
        onUpdateOwner={(ownerId) =>
          selectedAgent ? onUpdateAgentOwner(selectedAgent.id, ownerId) : undefined
        }
        onUpdateCheckIn={(value) =>
          selectedAgent ? onUpdateCheckIn(selectedAgent.id, value) : undefined
        }
        onRecordMeaningfulInteraction={() =>
          selectedAgent ? onRecordMeaningfulInteraction(selectedAgent.id) : undefined
        }
        onAddMembership={(campaignListId) =>
          selectedAgent ? onAddMembership(selectedAgent.id, campaignListId) : undefined
        }
        onRemoveMembership={(campaignListId) =>
          selectedAgent ? onRemoveMembership(selectedAgent.id, campaignListId) : undefined
        }
        timeline={
          selectedAgent ? (
            <ContactTimelineContainer contactType="agent" contactId={selectedAgent.id} />
          ) : null
        }
      />

      <MarketSearchModal
        isOpen={isMarketModalOpen}
        markets={markets}
        onClose={() => setIsMarketModalOpen(false)}
        onEditMarkets={handleOpenEditMarkets}
        canEditMarkets={canEditMarkets}
        onUpdateMarket={handleUpdateMarket}
      />

      <EditMarketsModal
        isOpen={isEditMarketsModalOpen}
        markets={markets}
        onClose={() => setIsEditMarketsModalOpen(false)}
        onBackToSearch={handleBackToMarketSearch}
        onCreate={handleCreateMarket}
        onUpdate={handleUpdateMarket}
        onDelete={handleDeleteMarket}
      />

      <FollowUpModal
        isOpen={isScheduleModalOpen}
        leadId={null}
        agentId={selectedAgent?.id || null}
        editingEventId={agentEvent?.id ?? null}
        assignees={orgOperators}
        defaultAssigneeId={currentOperatorId}
        initialAssigneeId={agentEvent?.assigned_operator_id ?? null}
        initialAssigneeName={agentEvent?.assigned_operator_name ?? null}
        initialAssignedByName={agentEvent?.assigned_by_operator_name ?? null}
        initialCreatedByName={agentEvent?.created_by_operator_name ?? null}
        initialCompletedByName={agentEvent?.completed_by_operator_name ?? null}
        onClose={() => setIsScheduleModalOpen(false)}
        onSchedule={handleScheduleEvent}
      />

      <AddAgentModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSubmit={handleCreateAgent}
      />

      {/* Submit Offer — the shared Offer modal, opened from the agent details
          modal. The agent id is the target; the backend's agents flow resolves
          the linked lead from the agent record. Closing it returns to the
          Agents page (the details modal is closed when this opens). */}
      <OfferModal
        isOpen={isOfferModalOpen}
        {...offerTarget}
        canEditDocument={canCustomizeDocuments.value}
        onClose={handleCloseOffer}
        onSuccess={handleOfferSuccess}
      />

      {/* Offer success toast */}
      {offerSuccessMessage && (
        <div class="toast toast-bottom toast-end z-50">
          <Alert variant="success" className="shadow-lg">
            {offerSuccessMessage}
          </Alert>
        </div>
      )}
    </>
  );
}
