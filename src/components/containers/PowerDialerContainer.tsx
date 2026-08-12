/**
 * frontend/src/components/containers/PowerDialerContainer.tsx
 *
 * Universal Container component for the Power Dialer.
 * Handles both Prospect leads and Agent records based on isAgentList prop.
 */

import { useEffect, useState, useCallback, useRef } from 'preact/hooks';
import { PowerDialerPresenter } from '../presenters/PowerDialerPresenter';
import { FollowUpModal } from '../presenters/FollowUpModal';
import { OfferModal } from '../presenters/OfferModal';
import {
  apiCreateEvent,
  apiScheduleFollowUp,
  apiAssignToNoAnswerList,
  apiUpdateLead,
  apiUpdateLeadStage,
  apiCreateLead,
  apiGetAgents,
  apiGetLeadsFiltered,
  apiUpdateAgent,
  apiDeleteAgent,
  apiRestoreAgent,
  apiDeleteEvent,
  NO_ANSWER_LIST_ID,
  NO_ANSWER_TEXT_LIST_ID,
} from '../../api/client';
import type { Lead } from '../../lib/types';
import { useVoice } from '../../hooks/useVoice';
import { Alert } from '../ui';

export interface PowerDialerContainerProps {
  listId: string;
  isAgentList?: boolean;
}

/**
 * Resolves the target phone number and contact name from either direct fields
 * or DealMachine's potential_contacts JSON array.
 */
function getPrimaryPhoneDetails(entity: any, isAgent: boolean): { phone: string | null; name: string | null } {
  if (!entity) return { phone: null, name: null };
  if (isAgent) return { phone: entity.phone || null, name: entity.full_name || null };

  if (entity.owner_phone) {
    return { phone: entity.owner_phone, name: entity.owner_name || null };
  }

  if (entity.potential_contacts) {
    try {
      const parsed = JSON.parse(entity.potential_contacts);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const primaryContact = parsed[0];
        if (primaryContact && Array.isArray(primaryContact.phones) && primaryContact.phones.length > 0) {
          return {
            phone: primaryContact.phones[0],
            name: primaryContact.name || null,
          };
        }
      }
    } catch {
      // Ignore JSON parsing errors
    }
  }

  return { phone: null, name: null };
}

/**
 * One recorded forward move in the dialer queue. Going backward pops the last
 * entry: plain `nav` moves just rewind the index, action entries also replay
 * the pre-action server values (`prev`) as an undo.
 */
interface DialerHistoryEntry {
  kind: 'nav' | 'disposition' | 'no-answer' | 'follow-up';
  /** Queue index the user was on before this forward move. */
  index: number;
  entityId?: string;
  /** Disposition stage that was applied — 'Dead' on agents restores from trash. */
  stage?: string;
  /** Kanban stage to restore a prospect to after a disposition undo. */
  restoreStage?: string;
  /** Follow-up event created by the action — deleted on undo. */
  eventId?: string | null;
  /** Pre-action values (connection_status, list_id, ...) replayed on undo. */
  prev?: Record<string, unknown>;
}

export function PowerDialerContainer(props: PowerDialerContainerProps) {
  const { listId, isAgentList = false } = props;

  const { status: callStatus, makeCall, hangup, isMuted, toggleMute, tagDisposition } = useVoice();

  const [queue, setQueue] = useState<any[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [autoDialEnabled, setAutoDialEnabled] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  // ── Modal state ─────────────────────────────────────────────
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalEntityId, setModalEntityId] = useState<string | null>(null);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // ── Agent email editing state ─────────────────────────────
  const [emailDraft, setEmailDraft] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [emailSaveMessage, setEmailSaveMessage] = useState<string | null>(null);
  const [emailSaveError, setEmailSaveError] = useState(false);

  // ── Property Association State ──────────────────────────────
  const [agentProperties, setAgentProperties] = useState<Lead[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [isAddPropertyModalOpen, setIsAddPropertyModalOpen] = useState(false);
  const [newPropertyAddress, setNewPropertyAddress] = useState('');

  const timerRef = useRef<number | null>(null);
  const prevCallStatusRef = useRef(callStatus);

  // 👈 SYNCHRONOUS MEMORY GUARDS
  const isTransitioningRef = useRef(false);
  const lastDialedIndexRef = useRef<number | null>(null);

  // ── Back/forward navigation history ────────────────────────
  // A ref keeps the stack synchronous (pop is race-free on double-clicks);
  // canGoBack mirrors the stack depth in state so the button reactively
  // enables/disables.
  const historyRef = useRef<DialerHistoryEntry[]>([]);
  const [canGoBack, setCanGoBack] = useState(false);
  const queueIndexRef = useRef(queueIndex);

  const pushHistory = useCallback((entry: DialerHistoryEntry) => {
    historyRef.current.push(entry);
    setCanGoBack(true);
  }, []);

  const popHistory = useCallback((): DialerHistoryEntry | undefined => {
    const entry = historyRef.current.pop();
    setCanGoBack(historyRef.current.length > 0);
    return entry;
  }, []);

  // Keep a synchronous mirror of queueIndex for the countdown interval closure
  useEffect(() => {
    queueIndexRef.current = queueIndex;
  }, [queueIndex]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCountdown(null);
  }, []);

  // Reset transition guard whenever the index actually changes
  useEffect(() => {
    isTransitioningRef.current = false;
  }, [queueIndex]);

  // Trigger 3-Second Auto-Advance Countdown
  const startAutoAdvanceCountdown = useCallback(() => {
    if (!autoDialEnabled) return;

    // 👈 SYNCHRONOUS LOCK: Blocks auto-dial in this exact frame before re-render
    isTransitioningRef.current = true;

    clearTimer();
    let secondsLeft = 3;
    setCountdown(secondsLeft);

    timerRef.current = window.setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearTimer();
        setActionSuccessMessage(null);
        pushHistory({ kind: 'nav', index: queueIndexRef.current });
        setQueueIndex((prev) => prev + 1);
      } else {
        setCountdown(secondsLeft);
      }
    }, 1000);
  }, [autoDialEnabled, clearTimer, pushHistory]);

  // Listen for WebRTC Disconnects (e.g. AMD VM Drop or Call End)
  useEffect(() => {
    const prevStatus = prevCallStatusRef.current;

    if (
      ['dialing', 'ringing', 'connected'].includes(prevStatus) &&
      ['ready', 'uninitialized'].includes(callStatus)
    ) {
      if (!actionSuccessMessage) {
        startAutoAdvanceCountdown();
      }
    }

    prevCallStatusRef.current = callStatus;
  }, [callStatus, actionSuccessMessage, startAutoAdvanceCountdown]);

  // Trigger a Twilio WebRTC Call (Auto-promotes unverified DealMachine contacts)
  const handleCall = useCallback(async (phoneNumber?: string) => {
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    let targetPhone = phoneNumber || '';

    if (!isAgentList && !currentEntity.owner_phone) {
      const { phone: resolvedPhone, name: resolvedName } = getPrimaryPhoneDetails(currentEntity, false);
      targetPhone = phoneNumber || resolvedPhone || '';

      if (targetPhone) {
        const promotedName = resolvedName || 'Primary Contact';
        try {
          await apiUpdateLead(currentEntity.id, {
            owner_name: promotedName,
            owner_phone: targetPhone,
            potential_contacts: null,
          });

          setQueue((prev) =>
            prev.map((item, idx) =>
              idx === queueIndex
                ? { ...item, owner_name: promotedName, owner_phone: targetPhone, potential_contacts: null }
                : item
            )
          );
        } catch (err) {
          console.error('Failed to auto-verify contact on call:', err);
        }
      }
    }

    if (!targetPhone) return;

    if (isAgentList) {
      makeCall(targetPhone, { agentId: currentEntity.id });
    } else {
      makeCall(targetPhone, { leadId: currentEntity.id });
    }
  }, [queue, queueIndex, isAgentList, makeCall]);

  // 👈 FIX: Auto-Dial Effect with Synchronous Guard & Duplicate Protection
  useEffect(() => {
    if (!autoDialEnabled) return;
    if (isTransitioningRef.current) return; // 🛑 Blocked synchronously during countdown

    if (queue.length > 0 && queueIndex < queue.length) {
      // 🛑 Block re-dialing the same queue index repeatedly
      if (lastDialedIndexRef.current === queueIndex) return;

      const currentEntity = queue[queueIndex];
      if (currentEntity) {
        const { phone } = getPrimaryPhoneDetails(currentEntity, isAgentList);
        if (phone && callStatus === 'ready') {
          lastDialedIndexRef.current = queueIndex;
          handleCall(phone);
        }
      }
    }
  }, [queueIndex, autoDialEnabled, callStatus, isAgentList, queue, handleCall]);

  // End active call when moving to the next lead
  const autoHangup = useCallback(() => {
    if (['dialing', 'ringing', 'connected'].includes(callStatus)) {
      hangup();
    }
  }, [callStatus, hangup]);

  // Advance queue & reset wrap-up state (recorded as plain navigation so the
  // back arrow can simply rewind without undoing any action).
  const handleNextLead = useCallback(() => {
    autoHangup();
    clearTimer();
    setActionSuccessMessage(null);
    pushHistory({ kind: 'nav', index: queueIndex });
    setQueueIndex((prev) => prev + 1);
  }, [autoHangup, clearTimer, pushHistory, queueIndex]);

  // Reset success message when queue changes
  useEffect(() => {
    setActionSuccessMessage(null);
  }, [queueIndex]);

  useEffect(() => {
    const currentEntity = queue[queueIndex];
    if (currentEntity) {
      setNotesDraft(isAgentList ? (currentEntity.description || '') : (currentEntity.notes || ''));
      setEmailDraft(isAgentList ? (currentEntity.email || '') : '');
    } else {
      setNotesDraft('');
      setEmailDraft('');
    }
    setEmailSaveMessage(null);
    setEmailSaveError(false);
  }, [queue, queueIndex, isAgentList]);

  // ── Fetch leads or agents on mount / listId change ─────────
  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      setError(null);
      setQueueIndex(0);
      lastDialedIndexRef.current = null;
      // New list = fresh navigation history (old entries reference stale data)
      historyRef.current = [];
      setCanGoBack(false);

      try {
        const data = isAgentList
          ? await apiGetAgents({
              list_id: listId,
              per_page: 100,
              ...(listId.startsWith('agent-') ? {} : { status: 'Cold' }),
            })
          : await apiGetLeadsFiltered({ stage: 'Prospect', list_id: listId });

        if (!cancelled) {
          setQueue(data.items || []);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unknown error');
          setLoading(false);
        }
      }
    }

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [listId, isAgentList]);

  // ── Fetch Agent Properties ──────────────────────────────────
  useEffect(() => {
    if (!isAgentList) return;
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    const fetchProperties = async () => {
      try {
        const data = await apiGetLeadsFiltered({ agent_id: currentEntity.id });
        setAgentProperties(data.items || []);
        // Auto-select the first property if it exists
        if (data.items && data.items.length > 0) {
          setSelectedPropertyId(data.items[0].id);
        } else {
          setSelectedPropertyId(null);
        }
      } catch (err) {
        console.error("Failed to fetch agent properties:", err);
      }
    };
    fetchProperties();
  }, [queueIndex, queue, isAgentList]);

  // ── Disposition handler ────────────────────────────────────
  // Records the pre-action state so the back arrow can undo the disposition
  // (restore the lead from Dead / reset an agent from Active Deals).
  const handleDisposition = useCallback(async (entityId: string, newStage: string) => {
    autoHangup();
    clearTimer();
    // Tag the call for analytics before any async work
    tagDisposition(newStage === 'Dead' ? 'Dead' : 'Answered');
    try {
      const currentEntity = queue[queueIndex];
      if (isAgentList) {
        if (newStage === 'Dead') {
          await apiDeleteAgent(entityId);
        }
        else if (newStage === 'Ingested') {
          await apiUpdateAgent(entityId, {
            connection_status: 'Active Deals',
            list_id: 'agent-active-deals-list',
            description: notesDraft,
            last_contacted_at: new Date().toISOString(),
          });
        }
      } else {
        await apiUpdateLead(entityId, { notes: notesDraft });
        await apiUpdateLeadStage(entityId, newStage);
      }

      pushHistory({
        kind: 'disposition',
        index: queueIndex,
        entityId,
        stage: newStage,
        restoreStage: isAgentList ? undefined : (currentEntity?.kanban_stage ?? 'Prospect'),
        prev: isAgentList && newStage !== 'Dead'
          ? {
              connection_status: currentEntity?.connection_status ?? null,
              list_id: currentEntity?.list_id ?? null,
              description: currentEntity?.description ?? null,
            }
          : undefined,
      });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disposition');
    }
  }, [isAgentList, notesDraft, tagDisposition, autoHangup, clearTimer, pushHistory, queue, queueIndex]);

  // ── Follow-up modal handlers ───────────────────────────────
  const handleOpenFollowUpModal = useCallback((entityId: string) => {
    setModalEntityId(entityId);
    setIsModalOpen(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setIsModalOpen(false);
    setModalEntityId(null);
  }, []);

  const handleScheduleFollowUp = useCallback(async (leadId: string | null, agentId: string | null, followUpAt: string, notes: string) => {
    tagDisposition('Follow-up');
    clearTimer();
    try {
      const targetId = isAgentList ? agentId : leadId;
      if (!targetId) return;

      const currentEntity = queue[queueIndex];
      let eventId: string | null = null;

      if (isAgentList) {
        const created = await apiCreateEvent({
          lead_id: null,
          agent_id: targetId,
          event_time: followUpAt,
          notes,
        });
        eventId = created.id;

        await apiUpdateAgent(targetId, {
          connection_status: 'Nurture',
          list_id: 'agent-nurture-list',
          description: notesDraft,
          last_contacted_at: new Date().toISOString(),
        });
      } else {
        await apiUpdateLead(targetId, { notes: notesDraft });

        await apiScheduleFollowUp(targetId, followUpAt);
        const created = await apiCreateEvent({
          lead_id: targetId,
          agent_id: null,
          event_time: followUpAt,
          notes,
        });
        eventId = created.id;
      }

      pushHistory({
        kind: 'follow-up',
        index: queueIndex,
        entityId: targetId,
        eventId,
        prev: isAgentList
          ? {
              connection_status: currentEntity?.connection_status ?? null,
              list_id: currentEntity?.list_id ?? null,
              description: currentEntity?.description ?? null,
            }
          : undefined,
      });

      setIsModalOpen(false);
      setModalEntityId(null);
      setActionSuccessMessage('Follow-up Scheduled Successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule follow-up');
    }
  }, [isAgentList, notesDraft, tagDisposition, clearTimer, pushHistory, queue, queueIndex]);

  // ── Add Pocket Listing Handler ──────────────────────────────
  const handleAddPocketListing = useCallback(async () => {
    const currentEntity = queue[queueIndex];
    if (!currentEntity || !newPropertyAddress) return;

    try {
      const newLead = await apiCreateLead({
        address: newPropertyAddress,
        agent_id: currentEntity.id,
        kanban_stage: 'Agent Listing',
        owner_name: currentEntity.full_name,
        owner_phone: currentEntity.phone
      });

      // Immediately push to state and auto-select it
      setAgentProperties(prev => [...prev, newLead]);
      setSelectedPropertyId(newLead.id);
      setIsAddPropertyModalOpen(false);
      setNewPropertyAddress('');
    } catch (err) {
      console.error("Failed to add pocket listing:", err);
    }
  }, [queue, queueIndex, newPropertyAddress]);

  // ── No Answer handler ──────────────────────────────────────
  // Records the pre-action list so the back arrow can pull the lead back out
  // of the no-answer list.
  const handleNoAnswer = useCallback(async (entityId: string) => {
    tagDisposition('No Answer');
    clearTimer();
    try {
      const currentEntity = queue[queueIndex];
      if (isAgentList) {
        await apiUpdateAgent(entityId, {
          list_id: 'agent-no-answer-list',
          description: notesDraft,
          last_contacted_at: new Date().toISOString(),
        });

        pushHistory({
          kind: 'no-answer',
          index: queueIndex,
          entityId,
          prev: { list_id: currentEntity?.list_id ?? null },
        });
        setQueueIndex((prev) => prev + 1);
        return;
      }

      const targetListId = listId === NO_ANSWER_LIST_ID ? NO_ANSWER_TEXT_LIST_ID : NO_ANSWER_LIST_ID;
      await apiAssignToNoAnswerList(entityId, targetListId);
      pushHistory({
        kind: 'no-answer',
        index: queueIndex,
        entityId,
        prev: { list_id: listId },
      });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reassign No Answer');
    }
  }, [listId, isAgentList, notesDraft, tagDisposition, clearTimer, pushHistory, queue, queueIndex]);

  // ── Verify Contact handler ──────────────────────────────
  const handleVerifyContact = useCallback(async (entityId: string, name: string, phone: string) => {
    try {
      if (isAgentList) return;
      await apiUpdateLead(entityId, { owner_name: name, owner_phone: phone, potential_contacts: null });
      setQueue((prevQueue) => 
        prevQueue.map(item => 
          item.id === entityId 
            ? { ...item, owner_name: name, owner_phone: phone, potential_contacts: null } 
            : item
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify contact');
    }
  }, [isAgentList]);

  // ── Save Agent Email handler ──────────────────────────────
  const handleSaveEmail = useCallback(async (entityId: string, email: string) => {
    if (!isAgentList) return;

    setIsSavingEmail(true);
    setEmailSaveMessage(null);
    setEmailSaveError(false);
    try {
      const updated = await apiUpdateAgent(entityId, { email });
      setQueue((prevQueue) =>
        prevQueue.map(item =>
          item.id === entityId
            ? { ...item, email: updated.email }
            : item
        )
      );
      setEmailDraft(updated.email);
      setEmailSaveMessage('Email saved.');
    } catch (err) {
      setEmailSaveError(true);
      setEmailSaveMessage(err instanceof Error ? err.message : 'Failed to save email');
    } finally {
      setIsSavingEmail(false);
    }
  }, [isAgentList]);

  // ── Undo / back navigation ─────────────────────────────────
  // Replays the pre-action server state captured when the forward move
  // happened — the back arrow becomes an undo button for actions.
  const undoEntry = useCallback(async (entry: DialerHistoryEntry) => {
    const entityId = entry.entityId;
    if (!entityId) return;

    if (entry.kind === 'disposition') {
      if (isAgentList) {
        if (entry.stage === 'Dead') {
          // Restore the soft-deleted agent out of trash
          await apiRestoreAgent(entityId);
        } else {
          // Qualify to Lead: reset connection_status/list_id/description
          await apiUpdateAgent(entityId, entry.prev ?? {});
        }
      } else {
        await apiUpdateLeadStage(entityId, entry.restoreStage ?? 'Prospect');
      }
      return;
    }

    if (entry.kind === 'no-answer') {
      if (isAgentList) {
        await apiUpdateAgent(entityId, { list_id: (entry.prev?.list_id as string | null) ?? null });
      } else {
        // Pull the lead back out of the alternate no-answer list into the
        // list the dialer is currently working.
        await apiAssignToNoAnswerList(entityId, listId);
      }
      return;
    }

    if (entry.kind === 'follow-up') {
      if (entry.eventId) {
        await apiDeleteEvent(entry.eventId);
      }
      if (isAgentList) {
        await apiUpdateAgent(entityId, {
          connection_status: (entry.prev?.connection_status as string | undefined) ?? 'Cold',
          list_id: (entry.prev?.list_id as string | null) ?? null,
          description: (entry.prev?.description as string | null) ?? null,
        });
      } else {
        await apiUpdateLead(entityId, { next_follow_up_at: null });
      }
    }
  }, [isAgentList, listId]);

  // Back arrow: plain-navigation entries just rewind the queue; action entries
  // first undo the action server-side, then rewind.
  const handleGoBack = useCallback(async () => {
    const entry = popHistory();
    if (!entry) return;

    autoHangup();
    clearTimer();
    setActionSuccessMessage(null);

    // The queue array still holds the entity we're returning to — no refetch
    // needed, and the notes-draft effect re-syncs from it.
    setQueueIndex(entry.index);
    // Suppress the auto-dial effect from re-dialing the lead we just returned to.
    lastDialedIndexRef.current = entry.index;

    if (entry.kind !== 'nav' && entry.entityId) {
      try {
        await undoEntry(entry);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to undo last action');
      }
    }
  }, [autoHangup, clearTimer, popHistory, undoEntry]);

  // ── Back navigation ────────────────────────────────────────
  const handleBack = useCallback(() => {
    if (isAgentList) {
      window.location.href = '/agents';
    } else {
      window.location.href = '/prospects';
    }
  }, [isAgentList]);

  // ── Compute derived values and Map Entity to Lead interface ──
  const rawEntity = queueIndex < queue.length ? queue[queueIndex] : null;
  const queueLength = queue.length;
  const currentIndex = queueIndex;
  const isTextMessageList = listId === NO_ANSWER_TEXT_LIST_ID;

  const progressPercent = queueLength > 0
    ? Math.floor(((currentIndex + 1) / queueLength) * 100)
    : 0;

  let currentLead = null;
  
  if (rawEntity) {
    if (isAgentList) {
      const dollars = Math.round(Number(rawEntity.property_price || 0) / 100);
      const formattedPrice = dollars > 0
        ? ` ($${dollars.toLocaleString()})`
        : '';

      const propertyContext = rawEntity.property_address
        ? `📍 Listed Property: ${rawEntity.property_address}${formattedPrice}`
        : `Email: ${rawEntity.email}`;

      currentLead = {
        id: rawEntity.id,
        address: `${rawEntity.full_name} (Agent)`,
        owner_name: propertyContext,
        owner_phone: rawEntity.phone,
        potential_contacts: null,
        // Latest listing's Zillow link — rendered as a tag on the
        // "📍 Listed Property" banner in the presenter.
        source_url: rawEntity.property_source_url ?? null,
      } as Lead;
    } else {
      currentLead = rawEntity as Lead;
    }
  }

  // Offer-modal prefill sources: in agents mode the seller identity comes from
  // the selected property lead, the agent identity from the agent record; in
  // prospects mode the lead carries the seller identity. All fields remain
  // manually editable in the modal.
  const selectedAgentProperty = isAgentList
    ? agentProperties.find((p) => p.id === selectedPropertyId) || null
    : null;

  // ── Error state ─────────
  if (error) {
    return (
      <div data-testid="power-dialer-container">
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  return (
    <div data-testid="power-dialer-container">
      <PowerDialerPresenter
        currentLead={currentLead}
        queueLength={queueLength}
        currentIndex={currentIndex}
        progressPercent={progressPercent}
        loading={loading}
        isTextMessageList={isTextMessageList}
        notesDraft={notesDraft}
        onNotesChange={setNotesDraft}
        onDisposition={handleDisposition}
        onBack={handleBack}
        onOpenFollowUpModal={handleOpenFollowUpModal}
        onNoAnswer={handleNoAnswer}
        onVerifyContact={handleVerifyContact}
        onOpenOfferModal={() => setIsOfferModalOpen(true)} 
        callStatus={callStatus}
        isMuted={isMuted}
        onCall={handleCall}
        onHangup={hangup}
        onToggleMute={toggleMute}
        actionSuccessMessage={actionSuccessMessage}
        onNextLead={handleNextLead}
        canGoBack={canGoBack}
        onGoBack={handleGoBack}
        canGoForward={queueLength > 0}
        onGoForward={handleNextLead}
        autoDialEnabled={autoDialEnabled}
        onToggleAutoDial={setAutoDialEnabled}
        countdown={countdown}
        onPauseCountdown={clearTimer}
        agentProperties={agentProperties}
        selectedPropertyId={selectedPropertyId}
        onSelectProperty={setSelectedPropertyId}
        isAddPropertyModalOpen={isAddPropertyModalOpen}
        setAddPropertyModalOpen={setIsAddPropertyModalOpen}
        newPropertyAddress={newPropertyAddress}
        setNewPropertyAddress={setNewPropertyAddress}
        onAddPocketListing={handleAddPocketListing}
        isAgentList={isAgentList}
        agentEmail={emailDraft}
        onAgentEmailChange={setEmailDraft}
        onSaveAgentEmail={handleSaveEmail}
        isSavingEmail={isSavingEmail}
        emailSaveMessage={emailSaveMessage}
        emailSaveError={emailSaveError}
      />
      
      <FollowUpModal
        isOpen={isModalOpen}
        leadId={isAgentList ? null : modalEntityId}
        agentId={isAgentList ? modalEntityId : null}
        onClose={handleCloseModal}
        onSchedule={handleScheduleFollowUp}
      />

      <OfferModal
        isOpen={isOfferModalOpen}
        prospectOrLeadId={isAgentList ? (selectedPropertyId || undefined) : rawEntity?.id}
        dialerSource={isAgentList ? 'agents' : 'prospects'}
        defaultEmail={
          isAgentList
            ? (selectedAgentProperty?.owner_email || '')
            : (rawEntity?.owner_email || rawEntity?.email || '')
        }
        defaultSellerName={
          isAgentList
            ? (selectedAgentProperty?.owner_name || '')
            : (rawEntity?.owner_name || '')
        }
        defaultAgentName={isAgentList ? (rawEntity?.full_name || '') : ''}
        defaultAgentEmail={isAgentList ? (rawEntity?.email || '') : ''}
        onClose={() => setIsOfferModalOpen(false)}
        onSuccess={(message) => {
          setIsOfferModalOpen(false);
          setActionSuccessMessage(message || 'Offer sent!');
        }}
      />
    </div>
  );
}