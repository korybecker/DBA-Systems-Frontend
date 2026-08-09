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
import { apiCreateEvent, apiScheduleFollowUp, apiAssignToNoAnswerList, apiUpdateLead, NO_ANSWER_LIST_ID, NO_ANSWER_TEXT_LIST_ID } from '../../api/client';
import type { Lead } from '../../lib/types';
import { useVoice } from '../../hooks/useVoice';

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

export function PowerDialerContainer(props: PowerDialerContainerProps) {
  const { listId, isAgentList = false } = props;

  const { status: callStatus, makeCall, hangup, isMuted, toggleMute } = useVoice();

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
  const [isGeneratingOffer, setIsGeneratingOffer] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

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
        setQueueIndex((prev) => prev + 1);
      } else {
        setCountdown(secondsLeft);
      }
    }, 1000);
  }, [autoDialEnabled, clearTimer]);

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

  // Advance queue & reset wrap-up state
  const handleNextLead = useCallback(() => {
    autoHangup();
    setActionSuccessMessage(null);
    setQueueIndex((prev) => prev + 1);
  }, [autoHangup]);

  // Reset success message when queue changes
  useEffect(() => {
    setActionSuccessMessage(null);
  }, [queueIndex]);

  useEffect(() => {
    const currentEntity = queue[queueIndex];
    if (currentEntity) {
      setNotesDraft(isAgentList ? (currentEntity.description || '') : (currentEntity.notes || ''));
    } else {
      setNotesDraft('');
    }
  }, [queue, queueIndex, isAgentList]);

  // ── Fetch leads or agents on mount / listId change ─────────
  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      setError(null);
      setQueueIndex(0);
      lastDialedIndexRef.current = null;

      try {
        const token = localStorage.getItem('access_token');
        
        let url = '';
        if (isAgentList) {
          const params = new URLSearchParams({ list_id: listId, per_page: '100' });
          if (!listId.startsWith('agent-')) {
            params.set('status', 'Cold');
          }
          url = `/api/agents?${params.toString()}`;
        } else {
          const params = new URLSearchParams({ stage: 'Prospect', list_id: listId });
          url = `/api/leads?${params.toString()}`;
        }

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          throw new Error(`Failed to fetch data: ${res.status}`);
        }

        const data = await res.json();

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
        const token = localStorage.getItem('access_token');
        const res = await fetch(`/api/leads?agent_id=${currentEntity.id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setAgentProperties(data.items || []);
          // Auto-select the first property if it exists
          if (data.items && data.items.length > 0) {
            setSelectedPropertyId(data.items[0].id);
          } else {
            setSelectedPropertyId(null);
          }
        }
      } catch (err) {
        console.error("Failed to fetch agent properties:", err);
      }
    };
    fetchProperties();
  }, [queueIndex, queue, isAgentList]);

  // ── Disposition handler ────────────────────────────────────
  const handleDisposition = useCallback(async (entityId: string, newStage: string) => {
    autoHangup();
    try {
      const token = localStorage.getItem('access_token');
      
      if (isAgentList) {
        if (newStage === 'Dead') {
          const res = await fetch(`/api/agents/${entityId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` }
          });
          if (!res.ok) throw new Error(`Failed to trash agent: ${res.status}`);
        } 
        else if (newStage === 'Ingested') {
          const res = await fetch(`/api/agents/${entityId}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ 
              connection_status: 'Active Deals',
              list_id: 'agent-active-deals-list',
              description: notesDraft 
            }),
          });
          if (!res.ok) throw new Error(`Failed to update agent: ${res.status}`);
        }
      } else {
        await fetch(`/api/leads/${entityId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ notes: notesDraft }),
        });
        
        const res = await fetch(`/api/leads/${entityId}/stage`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ kanban_stage: newStage }),
        });
        if (!res.ok) throw new Error(`Failed to update stage: ${res.status}`);
      }

      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disposition');
    }
  }, [isAgentList, notesDraft]);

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
    try {
      const targetId = isAgentList ? agentId : leadId;
      if (!targetId) return; 
      
      const token = localStorage.getItem('access_token');

      if (isAgentList) {
        await apiCreateEvent({
          lead_id: null,
          agent_id: targetId,
          event_time: followUpAt,
          notes,
        });
        
        await fetch(`/api/agents/${targetId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ 
            connection_status: 'Nurture',
            list_id: 'agent-nurture-list',
            description: notesDraft 
          }),
        });
      } else {
        await fetch(`/api/leads/${targetId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ notes: notesDraft }),
        });

        await apiScheduleFollowUp(targetId, followUpAt);
        await apiCreateEvent({
          lead_id: targetId,
          agent_id: null,
          event_time: followUpAt,
          notes,
        });
      }

      setIsModalOpen(false);
      setModalEntityId(null);
      setActionSuccessMessage('Follow-up Scheduled Successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule follow-up');
    }
  }, [isAgentList, notesDraft]);

  // ── Add Pocket Listing Handler ──────────────────────────────
  const handleAddPocketListing = useCallback(async () => {
    const currentEntity = queue[queueIndex];
    if (!currentEntity || !newPropertyAddress) return;

    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          address: newPropertyAddress,
          agent_id: currentEntity.id,
          kanban_stage: 'Agent Listing',
          owner_name: currentEntity.full_name,
          owner_phone: currentEntity.phone
        })
      });

      if (res.ok) {
        const newLead = await res.json();
        // Immediately push to state and auto-select it
        setAgentProperties(prev => [...prev, newLead]);
        setSelectedPropertyId(newLead.id);
        setIsAddPropertyModalOpen(false);
        setNewPropertyAddress('');
      }
    } catch (err) {
      console.error("Failed to add pocket listing:", err);
    }
  }, [queue, queueIndex, newPropertyAddress]);

  // ── Offer Generation handler ───────────────────────────────
  const handleGenerateOffer = useCallback(async (price: string, email: string) => {
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    setIsGeneratingOffer(true);
    try {
      const token = localStorage.getItem('access_token');
      let targetLeadId = currentEntity.id;
      
      if (isAgentList) {
        const propsRes = await fetch(`/api/leads?agent_id=${currentEntity.id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!propsRes.ok) throw new Error("Failed to fetch agent's property.");
        
        const propsData = await propsRes.json();
        const leads = propsData.items || [];
        
        if (leads.length === 0) {
          throw new Error("No property found for this agent to write an offer against.");
        }
        targetLeadId = leads[0].id;
      }

      const closingDate = new Date();
      closingDate.setDate(closingDate.getDate() + 30);

      const payload = {
        lead_id: targetLeadId,
        offer_type: 'Cash',
        purchase_price: parseFloat(price),
        earnest_money_deposit: 1000,
        closing_date: closingDate.toISOString().split('T')[0],
        due_diligence_days: 30
      };

      const res = await fetch('/api/loi/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error(`Failed to generate offer: ${res.status}`);

      const data = await res.json();
      window.open(data.pdf_url, '_blank');
      
      setIsOfferModalOpen(false);
      setActionSuccessMessage('Cash Offer Generated & Opened in New Tab!');

      console.log(`Phase 2: Emailing ${data.pdf_url} to ${email}`);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate offer');
    } finally {
      setIsGeneratingOffer(false);
    }
  }, [queue, queueIndex, isAgentList]);

  // ── No Answer handler ──────────────────────────────────────
  const handleNoAnswer = useCallback(async (entityId: string) => {
    try {
      if (isAgentList) {
        const token = localStorage.getItem('access_token');
        
        const res = await fetch(`/api/agents/${entityId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ 
            list_id: 'agent-no-answer-list',
            description: notesDraft 
          }),
        });
        
        if (!res.ok) throw new Error(`Failed to update agent: ${res.status}`);
        
        setQueueIndex((prev) => prev + 1);
        return;
      }

      const targetListId = listId === NO_ANSWER_LIST_ID ? NO_ANSWER_TEXT_LIST_ID : NO_ANSWER_LIST_ID;
      await apiAssignToNoAnswerList(entityId, targetListId);
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reassign No Answer');
    }
  }, [listId, isAgentList, notesDraft]);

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
      } as Lead;
    } else {
      currentLead = rawEntity as Lead;
    }
  }

  // ── Error state ─────────
  if (error) {
    return (
      <div class="alert alert-error" data-testid="power-dialer-container">
        <span>{error}</span>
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
        defaultEmail={rawEntity?.email || rawEntity?.owner_email || ''}
        onClose={() => setIsOfferModalOpen(false)}
        onSuccess={() => {
          setIsOfferModalOpen(false);
          setActionSuccessMessage('Offer Sent via Documenso!');
        }}
      />
    </div>
  );
}