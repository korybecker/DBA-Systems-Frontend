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
  isAgentList?: boolean; // NEW PROP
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

  const { status: callStatus, makeCall, hangup, isMuted, toggleMute } = useVoice()

  const [queue, setQueue] = useState<any[]>([]); // Using any[] to hold both Leads or Agents natively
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

  // Track if an action was completed for the current lead
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const prevCallStatusRef = useRef(callStatus);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCountdown(null);
  }, []);

  // Trigger 3-Second Auto-Advance Countdown
  const startAutoAdvanceCountdown = useCallback(() => {
    if (!autoDialEnabled) return;

    clearTimer();
    let secondsLeft = 3;
    setCountdown(secondsLeft);

    timerRef.current = window.setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearTimer();
        // Advance queue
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

    // If call just ended (dialing/ringing/connected -> ready/uninitialized)
    if (
      ['dialing', 'ringing', 'connected'].includes(prevStatus) &&
      ['ready', 'uninitialized'].includes(callStatus)
    ) {
      // If we aren't holding the screen open for an In-Call Action (like Cash Offer)
      if (!actionSuccessMessage) {
        startAutoAdvanceCountdown();
      }
    }

    prevCallStatusRef.current = callStatus;
  }, [callStatus, actionSuccessMessage, startAutoAdvanceCountdown]);

  // ✅ NEW: Trigger a Twilio WebRTC Call
  // Trigger a Twilio WebRTC Call (Auto-promotes unverified DealMachine contacts)
  const handleCall = useCallback(async (phoneNumber?: string) => {
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    let targetPhone = phoneNumber || '';

    // If calling a prospect that doesn't have owner_phone set yet (DealMachine lead)
    if (!isAgentList && !currentEntity.owner_phone) {
      const { phone: resolvedPhone, name: resolvedName } = getPrimaryPhoneDetails(currentEntity, false);
      targetPhone = phoneNumber || resolvedPhone || '';

      if (targetPhone) {
        const promotedName = resolvedName || 'Primary Contact';
        // Auto-promote first contact to verified owner_phone & owner_name
        try {
          await apiUpdateLead(currentEntity.id, {
            owner_name: promotedName,
            owner_phone: targetPhone,
            potential_contacts: null,
          });

          // Update local state so UI instantly converts to standard verified view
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

  // Auto-Dial current contact ONLY if autoDialEnabled is ON and not currently in a transition countdown
  useEffect(() => {
    if (!autoDialEnabled) return;
    if (countdown !== null) return; // 🛑 CRITICAL GUARD: Prevents re-dialing during the 3s countdown!

    if (queue.length > 0 && queueIndex < queue.length) {
      const currentEntity = queue[queueIndex];
      if (currentEntity) {
        const { phone } = getPrimaryPhoneDetails(currentEntity, isAgentList);
        if (phone && callStatus === 'ready') {
          handleCall(phone);
        }
      }
    }
  }, [queueIndex, autoDialEnabled, callStatus, isAgentList, queue, handleCall, countdown]);

  // ✅ NEW: End active call when moving to the next lead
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
      setNotesDraft(''); // Clear notes if queue is empty/done
    }
  }, [queue, queueIndex, isAgentList]);

  // ── Fetch leads or agents on mount / listId change ─────────
  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      setError(null);
      setQueueIndex(0);

      try {
        const token = localStorage.getItem('access_token');
        
        // Dynamic URL and Params based on list type
        // Dynamic URL and Params based on list type
        let url = '';
        if (isAgentList) {
          const params = new URLSearchParams({ list_id: listId, per_page: '100' });
          
          // Only enforce 'Cold' status if this is a standard market list.
          // System lists implicitly define their own status categories.
          if (!listId.startsWith('agent-')) {
            params.set('status', 'Cold');
          }
          
          url = `/api/agents?${params.toString()}`;
        } else {
          // Fetch Leads in Prospect stage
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

  // ── Disposition handler ────────────────────────────────────
  const handleDisposition = useCallback(async (entityId: string, newStage: string) => {
    autoHangup();
    try {
      const token = localStorage.getItem('access_token');
      
      if (isAgentList) {
        // 1. "Dead" Button -> Soft-Delete the Agent (Sends to Trash)
        if (newStage === 'Dead') {
          const res = await fetch(`/api/agents/${entityId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` }
          });
          if (!res.ok) throw new Error(`Failed to trash agent: ${res.status}`);
        } 
        // 2. "Qualify to Lead" Button -> Move to Active Deals
        else if (newStage === 'Ingested') {
          const res = await fetch(`/api/agents/${entityId}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ 
              connection_status: 'Active Deals',
              list_id: 'agent-active-deals-list', // <-- Removes them from current list!
              description: notesDraft 
            }),
          });
          if (!res.ok) throw new Error(`Failed to update agent: ${res.status}`);
        }
      } else {
        // Standard Lead Disposition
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
      
      // ✅ SUCCESS: Stay on screen, show message, do NOT advance queue automatically!
      setActionSuccessMessage('Follow-up Scheduled Successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule follow-up');
    }
  }, [isAgentList, notesDraft]);

  // ── Offer Generation handler ───────────────────────────────
  const handleGenerateOffer = useCallback(async (price: string, email: string) => {
    // 1. Read directly from the queue to avoid ReferenceErrors
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    setIsGeneratingOffer(true);
    try {
      const token = localStorage.getItem('access_token');
      
      // 2. Determine the Lead ID (Fetch it if we are looking at an Agent)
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
        // Use the first property attached to the agent
        targetLeadId = leads[0].id;
      }

      // 3. Calculate a strict 30-day default closing date
      const closingDate = new Date();
      closingDate.setDate(closingDate.getDate() + 30);

      const payload = {
        lead_id: targetLeadId,
        offer_type: 'Cash',
        purchase_price: parseFloat(price),
        earnest_money_deposit: 1000, // Hardcoded default
        closing_date: closingDate.toISOString().split('T')[0], // YYYY-MM-DD
        due_diligence_days: 30 // Hardcoded default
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
      
      // Open the generated PDF in a new tab
      window.open(data.pdf_url, '_blank');
      
      // Close the modal
      setIsOfferModalOpen(false);

      // ✅ SUCCESS: Show banner so user can walk seller through contract
      setActionSuccessMessage('Cash Offer Generated & Opened in New Tab!');

      // (Phase 2 Note: The transactional email API call will go right here)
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
        
        // Save notes and move to No Answer list, keeping status as Cold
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
      if (isAgentList) return; // Not applicable for agents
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
    // Dynamic routing back based on list context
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

  // The Presenter requires a `Lead` object. If we are dialing Agents, we spoof it!
  let currentLead = null;
  
  if (rawEntity) {
    if (isAgentList) {
      // Divide by 100 to convert cents to dollars (8900000 -> 89000)
      const dollars = Math.round(Number(rawEntity.property_price || 0) / 100);
      const formattedPrice = dollars > 0
        ? ` ($${dollars.toLocaleString()})`
        : '';

      const propertyContext = rawEntity.property_address
        ? `📍 Listed Property: ${rawEntity.property_address}${formattedPrice}`
        : `Email: ${rawEntity.email}`;

      // Map Agent fields into standard Lead shape expected by Presenter
      currentLead = {
        id: rawEntity.id,
        address: `${rawEntity.full_name} (Agent)`,
        owner_name: propertyContext, // 👈 Shows property address & price under agent name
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
        // ALWAYS pass the open handler so the button renders for both Leads and Agents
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
        prospectOrLeadId={rawEntity?.id}
        dialerSource={isAgentList ? 'agents' : 'prospects'}
        defaultEmail={rawEntity?.email || rawEntity?.owner_email || ''}
        onClose={() => setIsOfferModalOpen(false)}
        onSuccess={() => {
          setIsOfferModalOpen(false);
          setActionSuccessMessage('Offer Sent via Documenso! Walking recipient through signing on call...');
        }}
      />
    </div>
  );
}