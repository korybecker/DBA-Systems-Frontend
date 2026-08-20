/**
 * frontend/src/pages/Agents.tsx
 *
 * IDE-style Agents page.
 * Pure wiring — all state, side effects, and API calls live in
 * hooks/useAgents.ts. Renders via AgentsPresenter plus the agent modals.
 */

import { AgentsPresenter } from '../components/presenters/AgentsPresenter';
import { AgentDetailsModal } from '../components/presenters/AgentDetailsModal';
import { MarketSearchModal } from '../components/presenters/MarketSearchModal';
import { FollowUpModal } from '../components/presenters/FollowUpModal';
import { AddAgentModal } from '../components/presenters/AddAgentModal';
import { useAgents } from '../hooks/useAgents';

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
    isScheduleModalOpen,
    setIsScheduleModalOpen,
    selectedAgent,
    agentProperties,
    agentEvent,
    markets,
    handleRowClick,
    handleOpenMarketSearch,
    handleScheduleEvent,
    handleSaveAgent,
    handleChangeStatus,
    handleDeleteAgent,
    handleScheduleMeeting,
    handleAddPocketListing,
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
    isBatchTextList,
    isBatchTextOpen,
    setIsBatchTextOpen,
    batchTextSending,
    batchTextError,
    onBatchText,
  } = useAgents();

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
        onSelectList={onSelectList}
        onCloseTab={onCloseTab}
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
        isBatchTextList={isBatchTextList}
        isBatchTextOpen={isBatchTextOpen}
        setIsBatchTextOpen={setIsBatchTextOpen}
        batchTextSending={batchTextSending}
        batchTextError={batchTextError}
        onBatchText={onBatchText}
      />

      <AgentDetailsModal
        isOpen={isDetailsModalOpen}
        agent={selectedAgent}
        properties={agentProperties}
        event={agentEvent}
        onClose={() => setIsDetailsModalOpen(false)}
        onDelete={handleDeleteAgent}
        onChangeStatus={handleChangeStatus}
        onScheduleMeeting={handleScheduleMeeting}
        onSaveAgent={handleSaveAgent}
        onAddPocketListing={handleAddPocketListing}
      />

      <MarketSearchModal
        isOpen={isMarketModalOpen}
        markets={markets}
        onClose={() => setIsMarketModalOpen(false)}
      />

      <FollowUpModal
        isOpen={isScheduleModalOpen}
        leadId={null}
        agentId={selectedAgent?.id || null}
        onClose={() => setIsScheduleModalOpen(false)}
        onSchedule={handleScheduleEvent}
      />

      <AddAgentModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSubmit={handleCreateAgent}
      />
    </>
  );
}
