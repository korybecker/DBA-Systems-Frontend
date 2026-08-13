/**
 * frontend/src/hooks/useLeadDetail.ts
 *
 * All state, side effects, and API interactions for the Lead Detail page:
 * lead/agent loading, editing (PATCH), and soft-delete (trash).
 * The Deal Strategy & Offer and Direct Contact flows were removed with
 * their sections — this hook no longer loads communications.
 */

import { useState, useEffect, useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { apiGetLead, apiGetAgent, apiUpdateLead, apiDeleteLead, apiRecordVerbalOffer } from '../api/client';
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
  const [, setLocation] = useLocation();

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
            .then((data) => !cancelled && setAgent(data))
            .catch(() => {
              // Gracefully degrade — agent stays null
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

  // Verbal offer: pipeline-neutral record (the backend is idempotent per
  // lead, so a second press — from this button or the power dialer — never
  // creates a second record; the response simply re-syncs the timestamp).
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
  };
}
