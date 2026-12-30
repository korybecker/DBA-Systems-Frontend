/**
 * frontend/src/hooks/useLeadDetail.ts
 *
 * All state, side effects, and API interactions for the Lead Detail page:
 * lead/agent loading, editing (PATCH), soft-delete (trash), the pipeline-neutral
 * verbal offer, and the Submit Offer modal (the shared OfferModal, opened with
 * this lead already selected).
 *
 * The Direct Contact flow was removed with its section — this hook no longer
 * loads communications.
 */

import { useState, useEffect, useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { apiGetLead, apiGetAgent, apiUpdateLead, apiDeleteLead, apiRecordVerbalOffer, apiUpdateLeadAssignment } from '../api/client';
import type { Agent, Lead } from '../lib/types';

export function useLeadDetail(leadId: string) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRecordingVerbalOffer, setIsRecordingVerbalOffer] = useState(false);

  // ── Draft / Official offer modal (shared OfferModal) ─────────
  // Lead detail exposes two separate actions: "Submit Draft Offer" (Resend)
  // and "Send Official Offer" (Documenso). Both stay available — an agent who
  // accepts on the first call never has to receive a draft first.
  const [offerMode, setOfferMode] = useState<'draft' | 'official' | null>(null);
  const [offerMessage, setOfferMessage] = useState<string | null>(null);
  const [, setLocation] = useLocation();

  const refreshLead = useCallback(async () => {
    const leadData = await apiGetLead(leadId);
    setLead(leadData);
    if (leadData.agent_id) {
      try {
        const data = await apiGetAgent(leadData.agent_id);
        setAgent(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load the referring agent');
      }
    } else {
      setAgent(null);
    }
  }, [leadId]);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      try {
        const leadData = await apiGetLead(leadId);
        if (cancelled) return;
        setLead(leadData);

        // Fetch agent details if lead has a referring agent
        if (leadData.agent_id) {
          apiGetAgent(leadData.agent_id)
            .then((data) => {
              if (!cancelled) setAgent(data);
            })
            .catch((err) => {
              // Surface the failure instead of swallowing it (S-15); the agent
              // card still degrades to "no referring agent".
              if (!cancelled) {
                setError(err instanceof Error ? err.message : 'Failed to load the referring agent');
              }
            });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'An error occurred');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [leadId]);

  const handleSaveLead = useCallback(
    async (updates: Record<string, unknown>) => {
      if (!lead) return;
      setIsSavingEdit(true);
      try {
        const updated = await apiUpdateLead(leadId, updates);
        setLead(updated);
        setIsEditOpen(false);
      } catch (err) {
        // Rethrow so the edit modal can show the failure inline; a page-wide
        // error here would replace the whole view for a single-field typo.
        throw err instanceof Error ? err : new Error('Failed to save lead');
      } finally {
        setIsSavingEdit(false);
      }
    },
    [lead, leadId],
  );

  const handleDeleteLead = useCallback(async () => {
    if (!confirm('Move this lead to trash?')) return;
    setIsDeleting(true);
    try {
      await apiDeleteLead(leadId);
      setLocation('/leads');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lead');
      setIsDeleting(false);
    }
  }, [leadId, setLocation]);

  // Verbal offer: the backend is idempotent per lead, so a second press —
  // from this button or the power dialer — never creates a second record; the
  // response re-syncs the timestamp. The marker never moves the stage
  // (migration 054 retired the 'Verbal Offer Submitted' stage; it renders as a
  // card badge instead).
  const handleRecordVerbalOffer = useCallback(async () => {
    if (!lead || lead.verbal_offer_given_at) return;
    setIsRecordingVerbalOffer(true);
    try {
      const updated = await apiRecordVerbalOffer(leadId);
      setLead(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record verbal offer');
    } finally {
      setIsRecordingVerbalOffer(false);
    }
  }, [lead, leadId]);

  // ── Draft / Official offer modal ───────────────────────────
  // Opens the shared OfferModal with this lead already selected and only the
  // requested action rendered. Success closes the modal and surfaces the
  // delivery message; the page also refreshes its document history so the new
  // record appears immediately.
  const openOfferModal = useCallback((mode: 'draft' | 'official') => {
    setOfferMessage(null);
    setOfferMode(mode);
  }, []);

  // Phase 1: explicit seller-prospect assignment (never inferred from calls,
  // notes, follow-ups, offers or stage changes).
  const handleAssignLead = useCallback(
    async (operatorId: string | null) => {
      if (!lead) return;
      const previous = lead.assigned_representative_id ?? null;
      if (previous === operatorId) return;
      let reason: string | undefined;
      if (previous) {
        const entered = window.prompt(
          'Reason for changing the assigned representative (required):',
        );
        if (entered === null) return;
        reason = entered.trim();
        if (!reason) {
          setError('A reason is required when reassigning or removing an existing representative.');
          return;
        }
      }
      try {
        const updated = await apiUpdateLeadAssignment(leadId, operatorId, reason);
        setLead(updated);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update assigned representative');
      }
    },
    [lead, leadId],
  );

  const closeOfferModal = useCallback(() => setOfferMode(null), []);

  const handleOfferSuccess = useCallback((message?: string) => {
    setOfferMode(null);
    setOfferMessage(message || 'Offer sent!');
  }, []);

  return {
    // Data
    lead,
    agent,
    // Status
    error,
    isLoading,
    // Edit modal
    isEditOpen,
    setIsEditOpen,
    isSavingEdit,
    // Actions
    handleSaveLead,
    isDeleting,
    handleDeleteLead,
    // Verbal offer
    isRecordingVerbalOffer,
    handleRecordVerbalOffer,
    // Phase 1 seller-prospect assignment
    handleAssignLead,
    // Phase 5C refresh after handoff/responsibility changes
    refreshLead,
    // Submit Offer modal
    isOfferModalOpen: offerMode !== null,
    offerMode,
    openOfferModal,
    closeOfferModal,
    offerMessage,
    handleOfferSuccess,
  };
}
