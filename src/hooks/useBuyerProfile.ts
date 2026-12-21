/**
 * frontend/src/hooks/useBuyerProfile.ts
 *
 * State/API hook for the dedicated buyer profile page (/buyers/:id) added in
 * Task 1.1. Owns the buyer record, auditable qualification history, buyer
 * follow-up events, call logs (activity timeline), representative options,
 * profile/qualification mutations and the explicit verification action.
 * Task 1.2 composes useBuyerBuyBoxes so the Buy boxes tab and profile
 * activity see the same independent-box state, audit history and effective
 * market attribution as the buyer dialer.
 *
 * Every mutation updates the cached buyer, then silently refetches the
 * qualification history so qualification changes appear in the activity
 * timeline immediately.
 */

import { useCallback, useMemo, useState } from 'preact/hooks';
import { useApiData } from './useApiData';
import { useBuyerBuyBoxes } from './useBuyerBuyBoxes';
import {
  apiCreateEvent,
  apiDeleteEvent,
  apiGetBuyer,
  apiGetBuyerEvents,
  apiGetBuyerQualificationHistory,
  apiGetBuyerRepresentatives,
  apiGetCallLogs,
  apiStopRecurringEvents,
  apiUpdateBuyer,
  apiUpdateEvent,
  apiVerifyBuyer,
  type CallLog,
  type EventRecord,
} from '../api/client';
import type { RecurrenceConfig } from '../lib/recurrence';
import type {
  Buyer,
  BuyerBuyBox,
  BuyerBuyBoxHistoryEntry,
  BuyerBuyBoxPayload,
  BuyerMarketAttribution,
  BuyerPayload,
  BuyerQualificationHistoryEntry,
  BuyerRepresentative,
  EventStatus,
} from '../lib/types';

function getErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — fall through to the raw message.
  }
  return err.message;
}

export interface UseBuyerProfileResult {
  buyerId: string;
  buyer: Buyer | null;
  buyerLoading: boolean;
  buyerError: string | null;
  refetchBuyer: () => Promise<Buyer | null>;
  /** Auditable qualification/profile history, newest first. */
  history: BuyerQualificationHistoryEntry[];
  historyLoading: boolean;
  /** Buyer follow-up events (shared events calendar, keyed by buyer_id). */
  events: EventRecord[];
  eventsLoading: boolean;
  eventsError: string | null;
  callLogs: CallLog[];
  callLogsLoading: boolean;
  representatives: BuyerRepresentative[];
  // Structured investment buy boxes (Task 1.2, composed from useBuyerBuyBoxes)
  buyBoxes: BuyerBuyBox[];
  buyBoxesLoading: boolean;
  buyBoxesError: string | null;
  buyBoxHistory: BuyerBuyBoxHistoryEntry[];
  buyBoxHistoryLoading: boolean;
  marketAttribution: BuyerMarketAttribution | null;
  marketAttributionLoading: boolean;
  isSavingBuyBox: boolean;
  buyBoxActionError: string | null;
  clearBuyBoxActionError: () => void;
  createBuyBox: (payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  updateBuyBox: (boxId: string, payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  duplicateBuyBox: (boxId: string, name?: string) => Promise<BuyerBuyBox>;
  deactivateBuyBox: (boxId: string) => Promise<BuyerBuyBox>;
  reactivateBuyBox: (boxId: string) => Promise<BuyerBuyBox>;
  archiveBuyBox: (boxId: string) => Promise<BuyerBuyBox>;
  // Mutations
  isSavingProfile: boolean;
  profileError: string | null;
  clearProfileError: () => void;
  saveProfile: (updates: Partial<BuyerPayload>) => Promise<Buyer>;
  isVerifying: boolean;
  verifyError: string | null;
  clearVerifyError: () => void;
  verifyBuyer: (note?: string) => Promise<void>;
  actionNotice: string | null;
  clearActionNotice: () => void;
  // Follow-up modal + lifecycle
  isFollowUpModalOpen: boolean;
  followUpTargetId: string | null;
  followUpEditingEvent: EventRecord | null;
  followUpInitialDate: string;
  followUpInitialTime: string;
  followUpInitialNotes: string;
  followUpError: string | null;
  openScheduleFollowUp: () => void;
  openRescheduleFollowUp: (event: EventRecord) => void;
  closeFollowUpModal: () => void;
  scheduleFollowUp: (
    leadId: string | null,
    agentId: string | null,
    buyerId: string | null,
    datetime: string,
    notes: string,
    recurrence: RecurrenceConfig | null,
  ) => Promise<void>;
  setFollowUpStatus: (eventId: string, status: EventStatus) => Promise<void>;
  deleteFollowUp: (eventId: string) => Promise<void>;
  stopRecurringFollowUp: (recurrenceId: string) => Promise<void>;
}

export function useBuyerProfile(buyerId: string): UseBuyerProfileResult {
  const buyerQuery = useApiData<Buyer>(
    () => apiGetBuyer(buyerId),
    [buyerId],
  );
  const historyQuery = useApiData<BuyerQualificationHistoryEntry[]>(
    () => apiGetBuyerQualificationHistory(buyerId),
    [buyerId],
  );
  const eventsQuery = useApiData<EventRecord[]>(
    () => apiGetBuyerEvents(buyerId),
    [buyerId],
  );
  const callLogsQuery = useApiData<CallLog[]>(
    () => apiGetCallLogs({ buyerId }),
    [buyerId],
  );
  const repsQuery = useApiData<BuyerRepresentative[]>(
    () => apiGetBuyerRepresentatives(),
    [],
  );
  const buyBoxesState = useBuyerBuyBoxes(buyerId);

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [isFollowUpModalOpen, setIsFollowUpModalOpen] = useState(false);
  const [followUpTargetId, setFollowUpTargetId] = useState<string | null>(null);
  const [followUpEditingEvent, setFollowUpEditingEvent] = useState<EventRecord | null>(null);
  const [followUpInitialDate, setFollowUpInitialDate] = useState('');
  const [followUpInitialTime, setFollowUpInitialTime] = useState('');
  const [followUpInitialNotes, setFollowUpInitialNotes] = useState('');
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const clearProfileError = useCallback(() => setProfileError(null), []);
  const clearVerifyError = useCallback(() => setVerifyError(null), []);
  const clearActionNotice = useCallback(() => setActionNotice(null), []);

  const saveProfile = useCallback(
    async (updates: Partial<BuyerPayload>): Promise<Buyer> => {
      setIsSavingProfile(true);
      setProfileError(null);
      setActionNotice(null);
      try {
        const updated = await apiUpdateBuyer(buyerId, updates);
        buyerQuery.setData(updated);
        await historyQuery.refetch();
        setActionNotice('Investor profile saved.');
        return updated;
      } catch (err) {
        setProfileError(getErrorMessage(err, 'Failed to save the investor profile.'));
        throw err;
      } finally {
        setIsSavingProfile(false);
      }
    },
    [buyerId, buyerQuery, historyQuery],
  );

  const verifyBuyer = useCallback(
    async (note?: string) => {
      setIsVerifying(true);
      setVerifyError(null);
      setActionNotice(null);
      try {
        const updated = await apiVerifyBuyer(buyerId, { note: note?.trim() || null });
        buyerQuery.setData(updated);
        await historyQuery.refetch();
        setActionNotice('Investor verified — proof of funds recorded.');
      } catch (err) {
        setVerifyError(getErrorMessage(err, 'Failed to verify the investor.'));
      } finally {
        setIsVerifying(false);
      }
    },
    [buyerId, buyerQuery, historyQuery],
  );

  // ── Buyer follow-up events (shared events calendar keyed by buyer_id) ────
  const closeFollowUpModal = useCallback(() => {
    setIsFollowUpModalOpen(false);
    setFollowUpEditingEvent(null);
  }, []);

  const openScheduleFollowUp = useCallback(() => {
    setFollowUpError(null);
    setFollowUpTargetId(buyerId);
    setFollowUpEditingEvent(null);
    setFollowUpInitialDate('');
    setFollowUpInitialTime('');
    setFollowUpInitialNotes('');
    setIsFollowUpModalOpen(true);
  }, [buyerId]);

  const openRescheduleFollowUp = useCallback(
    (event: EventRecord) => {
      setFollowUpError(null);
      const dt = new Date(event.event_time);
      const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      setFollowUpTargetId(event.buyer_id ?? buyerId);
      setFollowUpEditingEvent(event);
      setFollowUpInitialDate(dateStr);
      setFollowUpInitialTime(timeStr);
      setFollowUpInitialNotes(event.notes || '');
      setIsFollowUpModalOpen(true);
    },
    [buyerId],
  );

  const scheduleFollowUp = useCallback(
    async (
      _leadId: string | null,
      _agentId: string | null,
      targetBuyerId: string | null,
      datetime: string,
      notes: string,
      recurrence: RecurrenceConfig | null,
      assignedOperatorId: string | null = null,
    ) => {
      const id = targetBuyerId ?? buyerId;
      if (!id) return;
      setFollowUpError(null);
      try {
        if (followUpEditingEvent) {
          await apiUpdateEvent(followUpEditingEvent.id, { event_time: datetime, notes });
        } else {
          await apiCreateEvent({
            lead_id: null,
            agent_id: null,
            buyer_id: id,
            event_time: datetime,
            notes,
            assigned_operator_id: assignedOperatorId,
            ...(recurrence
              ? {
                  recurrence_weekdays: recurrence.weekdays,
                  recurrence_times: recurrence.times,
                  recurrence_until: recurrence.until,
                }
              : {}),
          });
        }
        closeFollowUpModal();
        await eventsQuery.refetch();
      } catch (err) {
        setFollowUpError(getErrorMessage(err, 'Failed to schedule the buyer follow-up.'));
        closeFollowUpModal();
      }
    },
    [buyerId, followUpEditingEvent, closeFollowUpModal, eventsQuery],
  );

  const setFollowUpStatus = useCallback(
    async (eventId: string, status: EventStatus) => {
      setFollowUpError(null);
      try {
        await apiUpdateEvent(eventId, { status });
        await eventsQuery.refetch();
      } catch (err) {
        setFollowUpError(getErrorMessage(err, 'Failed to update the buyer follow-up.'));
      }
    },
    [eventsQuery],
  );

  const deleteFollowUp = useCallback(
    async (eventId: string) => {
      if (!confirm('Move this buyer follow-up to trash?')) return;
      setFollowUpError(null);
      try {
        await apiDeleteEvent(eventId);
        await eventsQuery.refetch();
      } catch (err) {
        setFollowUpError(getErrorMessage(err, 'Failed to delete the buyer follow-up.'));
      }
    },
    [eventsQuery],
  );

  const stopRecurringFollowUp = useCallback(
    async (recurrenceId: string) => {
      if (
        !confirm(
          'Stop this recurring buyer follow-up? All occurrences will be removed from the calendar and no new ones will be scheduled.',
        )
      ) {
        return;
      }
      setFollowUpError(null);
      try {
        await apiStopRecurringEvents(recurrenceId);
        await eventsQuery.refetch();
      } catch (err) {
        setFollowUpError(getErrorMessage(err, 'Failed to stop the recurring buyer follow-up.'));
      }
    },
    [eventsQuery],
  );

  return useMemo(
    () => ({
      buyerId,
      buyer: buyerQuery.data,
      buyerLoading: buyerQuery.isLoading,
      buyerError: buyerQuery.error,
      refetchBuyer: buyerQuery.refetch,
      history: historyQuery.data ?? [],
      historyLoading: historyQuery.isLoading,
      events: eventsQuery.data ?? [],
      eventsLoading: eventsQuery.isLoading,
      eventsError: eventsQuery.error,
      callLogs: callLogsQuery.data ?? [],
      callLogsLoading: callLogsQuery.isLoading,
      representatives: repsQuery.data ?? [],
      buyBoxes: buyBoxesState.buyBoxes,
      buyBoxesLoading: buyBoxesState.buyBoxesLoading,
      buyBoxesError: buyBoxesState.buyBoxesError,
      buyBoxHistory: buyBoxesState.buyBoxHistory,
      buyBoxHistoryLoading: buyBoxesState.buyBoxHistoryLoading,
      marketAttribution: buyBoxesState.marketAttribution,
      marketAttributionLoading: buyBoxesState.marketAttributionLoading,
      isSavingBuyBox: buyBoxesState.isSavingBuyBox,
      buyBoxActionError: buyBoxesState.buyBoxActionError,
      clearBuyBoxActionError: buyBoxesState.clearBuyBoxActionError,
      createBuyBox: buyBoxesState.createBuyBox,
      updateBuyBox: buyBoxesState.updateBuyBox,
      duplicateBuyBox: buyBoxesState.duplicateBuyBox,
      deactivateBuyBox: buyBoxesState.deactivateBuyBox,
      reactivateBuyBox: buyBoxesState.reactivateBuyBox,
      archiveBuyBox: buyBoxesState.archiveBuyBox,
      isSavingProfile,
      profileError,
      clearProfileError,
      saveProfile,
      isVerifying,
      verifyError,
      clearVerifyError,
      verifyBuyer,
      actionNotice,
      clearActionNotice,
      isFollowUpModalOpen,
      followUpTargetId,
      followUpEditingEvent,
      followUpInitialDate,
      followUpInitialTime,
      followUpInitialNotes,
      followUpError,
      openScheduleFollowUp,
      openRescheduleFollowUp,
      closeFollowUpModal,
      scheduleFollowUp,
      setFollowUpStatus,
      deleteFollowUp,
      stopRecurringFollowUp,
    }),
    [
      buyerId, buyerQuery, historyQuery, eventsQuery, callLogsQuery, repsQuery,
      buyBoxesState,
      isSavingProfile, profileError, clearProfileError, saveProfile,
      isVerifying, verifyError, clearVerifyError, verifyBuyer,
      actionNotice, clearActionNotice,
      isFollowUpModalOpen, followUpTargetId, followUpEditingEvent,
      followUpInitialDate, followUpInitialTime, followUpInitialNotes, followUpError,
      openScheduleFollowUp, openRescheduleFollowUp, closeFollowUpModal,
      scheduleFollowUp, setFollowUpStatus, deleteFollowUp, stopRecurringFollowUp,
    ],
  );
}
