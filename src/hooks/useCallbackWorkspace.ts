/**
 * frontend/src/hooks/useCallbackWorkspace.ts
 *
 * Phase 2C callback operations hook for the Calls workspace. Owns callback
 * list/tab/filter state, badge summary, detail + audit timeline loading,
 * authorized mutation actions (claim/assign/release/call/schedule/note/
 * resolve/dismiss/reopen/associate/create/classify/review legacy/forwarded),
 * action-modal state, and auto-advance after terminal work. All state and API
 * interaction lives here; presenters stay props-only.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  APIError,
  apiAddCallbackNote,
  apiAssignCallback,
  apiAssociateCallbackContact,
  apiCancelCallbackSchedule,
  apiClaimCallback,
  apiClassifyCallbackPhone,
  apiClearCallbackClassification,
  apiCreateCallbackContact,
  apiDismissCallback,
  apiGetCallbackDetail,
  apiGetCallbackSummary,
  apiGetCallbackTimeline,
  apiGetCallFilterOptions,
  apiGetContactPendingEvents,
  apiListCallbacks,
  apiListLegacyReview,
  apiPrepareCallbackCall,
  apiReleaseCallback,
  apiReopenCallback,
  apiRescheduleCallback,
  apiResolveCallback,
  apiResolveLegacyReview,
  apiReviewForwardedCall,
  apiScheduleCallback,
} from '../api/client';
import type { CallOptions, TwilioVoiceContextType } from '../context/TwilioVoiceContext.types';
import type { EventRecord } from '../api/client';
import type {
  CallbackDetailResponse,
  CallbackItem,
  CallbackListResponse,
  CallbackSummary,
  CallbackTab,
  CallbackTimelineResponse,
  CallContactType,
  CallResponsibility,
  LegacyReviewItem,
} from '../lib/calls';
import { useWindowFocusSync } from './useWindowFocusSync';

const PER_PAGE = 25;

export type CallbackCardFilter = 'mine' | 'unassigned' | null;

export type CallbackModalState =
  | {
      type: 'schedule';
      item: CallbackItem;
      reschedule: boolean;
      successfulContact: boolean;
      initialNote?: string;
      successfulContactCallSid?: string | null;
    }
  | { type: 'assign'; item: CallbackItem }
  | { type: 'dismiss'; item: CallbackItem }
  | { type: 'associate'; item: CallbackItem }
  | { type: 'create_contact'; item: CallbackItem }
  | { type: 'classify'; item: CallbackItem }
  | { type: 'resolve'; item: CallbackItem }
  | null;

export interface ScheduleCallbackPayload {
  scheduled_for: string;
  timezone: string;
  event_id?: string | null;
  notes?: string | null;
  assigned_operator_id?: string | null;
  successful_contact?: boolean;
  successful_contact_call_sid?: string | null;
}

export interface AssociateCallbackPayload {
  contact_type: CallContactType;
  contact_id: string;
  persist_phone_association?: boolean;
  label?: string | null;
  confirm_correction?: boolean;
  remove_previous_phone_association?: boolean;
}

export interface CreateContactPayload {
  contact_type: CallContactType;
  full_name?: string | null;
  email?: string | null;
  address?: string | null;
  lead_source?: string | null;
  brokerage?: string | null;
  is_nationwide?: boolean;
  markets?: Array<Record<string, unknown>>;
  confirm_duplicate?: boolean;
}

export interface ClassifyPayload {
  classification: 'spam' | 'vendor' | 'wrong_number' | 'unrelated';
  notes?: string | null;
  confirm: boolean;
  persist?: boolean;
  dismiss_current?: boolean;
}

type VoiceBridge = Pick<TwilioVoiceContextType, 'makeCall'> | null;

export interface UseCallbackWorkspaceResult {
  tab: CallbackTab;
  setTab: (tab: CallbackTab) => void;
  cardFilter: CallbackCardFilter;
  focusCard: (card: 'mine' | 'unassigned' | 'scheduled' | 'overdue' | 'restricted') => void;
  responsibility: CallResponsibility;
  setResponsibility: (v: CallResponsibility) => void;
  contactType: string;
  setContactType: (v: string) => void;
  searchInput: string;
  setSearchInput: (v: string) => void;
  page: number;
  setPage: (p: number) => void;
  perPage: number;
  data: CallbackListResponse | null;
  legacyData: {
    items: LegacyReviewItem[];
    total: number;
    page: number;
    per_page: number;
    pages: number;
  } | null;
  isLoading: boolean;
  error: string | null;
  errorStatus: number | null;
  summary: CallbackSummary | null;
  refresh: () => void;

  selectedId: string | null;
  selectObligation: (id: string) => void;
  clearSelection: () => void;
  detail: CallbackDetailResponse | null;
  timeline: CallbackTimelineResponse | null;
  detailLoading: boolean;
  detailError: string | null;
  detailErrorStatus: number | null;

  modal: CallbackModalState;
  openModal: (modal: CallbackModalState) => void;
  closeModal: () => void;
  openScheduleForObligation: (
    obligationId: string,
    opts?: { successfulContact?: boolean; note?: string; callSid?: string | null },
  ) => void;
  pendingScheduleEvents: EventRecord[];
  scheduleEventsLoading: boolean;
  scheduleEventsError: string | null;

  actionBusy: boolean;
  actionError: string | null;
  actionSuccess: string | null;
  clearActionMessages: () => void;

  operators: Array<{ id: string; name: string; role?: string }>;

  callBack: (item: CallbackItem) => Promise<void>;
  claim: (item: CallbackItem) => Promise<void>;
  assign: (item: CallbackItem, operatorId: string, note?: string) => Promise<void>;
  release: (item: CallbackItem) => Promise<void>;
  addNote: (item: CallbackItem, body: string) => Promise<void>;
  schedule: (item: CallbackItem, payload: ScheduleCallbackPayload, reschedule: boolean) => Promise<void>;
  cancelSchedule: (item: CallbackItem) => Promise<void>;
  resolve: (
    item: CallbackItem,
    payload: {
      reason?: string | null;
      note?: string | null;
      channel?: 'call' | 'sms' | 'email' | 'internal' | 'in_person' | 'other' | 'manual';
      source_type?: 'call_log' | 'sms_message' | null;
      source_id?: string | null;
      successful_contact?: boolean;
    },
  ) => Promise<void>;
  dismiss: (item: CallbackItem, reason: string, notes?: string | null) => Promise<void>;
  reopen: (item: CallbackItem) => Promise<void>;
  associateContact: (item: CallbackItem, payload: AssociateCallbackPayload) => Promise<void>;
  createContact: (item: CallbackItem, payload: CreateContactPayload) => Promise<void>;
  classify: (item: CallbackItem, payload: ClassifyPayload) => Promise<void>;
  clearClassification: (
    item: CallbackItem,
    payload: {
      classification: 'spam' | 'vendor' | 'wrong_number' | 'unrelated';
      notes?: string | null;
      contact_type?: CallContactType | null;
      contact_id?: string | null;
    },
  ) => Promise<void>;
  reviewForwardedCall: (callId: string, action: 'confirm_handling' | 'create_callback', notes?: string) => Promise<void>;
  resolveLegacy: (reviewId: string, action: 'convert' | 'dismiss', notes?: string) => Promise<void>;
}

function callbackStateForTab(tab: CallbackTab): string {
  if (tab === 'restricted') return 'active';
  if (tab === 'legacy_review') return 'active';
  return tab;
}

export function useCallbackWorkspace(voice: VoiceBridge = null): UseCallbackWorkspaceResult {
  const [tab, setTabState] = useState<CallbackTab>('needs_callback');
  const [cardFilter, setCardFilter] = useState<CallbackCardFilter>(null);
  const [responsibility, setResponsibilityState] = useState<CallResponsibility>('all');
  const [contactType, setContactTypeState] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPageState] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [data, setData] = useState<CallbackListResponse | null>(null);
  const [legacyData, setLegacyData] = useState<{
    items: LegacyReviewItem[];
    total: number;
    page: number;
    per_page: number;
    pages: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [summary, setSummary] = useState<CallbackSummary | null>(null);
  const [operators, setOperators] = useState<Array<{ id: string; name: string; role?: string }>>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CallbackDetailResponse | null>(null);
  const [timeline, setTimeline] = useState<CallbackTimelineResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailErrorStatus, setDetailErrorStatus] = useState<number | null>(null);

  const [modal, setModal] = useState<CallbackModalState>(null);
  const [pendingScheduleEvents, setPendingScheduleEvents] = useState<EventRecord[]>([]);
  const [scheduleEventsLoading, setScheduleEventsLoading] = useState(false);
  const [scheduleEventsError, setScheduleEventsError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const pendingScheduleRef = useRef<{
    obligationId: string;
    successfulContact?: boolean;
    note?: string;
    callSid?: string | null;
  } | null>(null);

  // Search debounce
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setQuery(searchInput.trim());
      setPageState(1);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    apiGetCallFilterOptions()
      .then((options) => {
        if (!cancelled) setOperators(options.operators ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(() => setRefreshTick((n) => n + 1), []);

  // Cross-surface refresh (post-call prompt, Calendar/contact changes).
  useEffect(() => {
    const onChanged = () => refresh();
    window.addEventListener('callbacks-changed', onChanged);
    window.addEventListener('calls-refresh', onChanged);
    return () => {
      window.removeEventListener('callbacks-changed', onChanged);
      window.removeEventListener('calls-refresh', onChanged);
    };
  }, [refresh]);

  useWindowFocusSync(refresh);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await apiGetCallbackSummary());
    } catch {
      // Summary is complementary to the list; API client handles 401.
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshTick]);

  // List fetch
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    setErrorStatus(null);

    const isLegacy = tab === 'legacy_review';
    const state = cardFilter ? 'actionable' : callbackStateForTab(tab);
    const backendResponsibility = cardFilter === 'mine'
      ? 'assigned_to_me'
      : cardFilter === 'unassigned'
        ? 'unassigned'
        : responsibility === 'my_calls' ? 'assigned_to_me' : responsibility;

    const promise: Promise<CallbackListResponse | null> = isLegacy
      ? apiListLegacyReview({ status: 'pending', page, per_page: PER_PAGE }).then((legacy) => {
          if (!cancelled) setLegacyData(legacy as any);
          return null;
        })
      : apiListCallbacks({
          state,
          responsibility:
            backendResponsibility as any,
          contact_type: contactType || undefined,
          restricted:
            cardFilter
              ? 'false'
              : tab === 'restricted'
                ? 'true'
                : ['needs_callback', 'scheduled', 'overdue'].includes(tab)
                  ? 'false'
                  : undefined,
          q: query || undefined,
          page,
          per_page: PER_PAGE,
        });

    promise
      .then((result) => {
        if (cancelled) return;
        if (isLegacy) {
          setData(null);
        } else {
          setData(result);
          setLegacyData(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setData(null);
        setLegacyData(null);
        setError(err instanceof Error ? err.message : 'Failed to load callbacks');
        setErrorStatus(err instanceof APIError ? err.status : null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, cardFilter, responsibility, contactType, query, page, refreshTick]);

  // Detail + timeline fetch
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setTimeline(null);
      setDetailLoading(false);
      setDetailError(null);
      setDetailErrorStatus(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    setDetailErrorStatus(null);
    apiGetCallbackDetail(selectedId)
      .then((result) => {
        if (!cancelled) setDetail(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetail(null);
          setDetailError(err instanceof Error ? err.message : 'Failed to load callback details');
          setDetailErrorStatus(err instanceof APIError ? err.status : null);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    apiGetCallbackTimeline(selectedId)
      .then((result) => {
        if (!cancelled) setTimeline(result);
      })
      .catch(() => {
        if (!cancelled) setTimeline(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, refreshTick]);

  // Deep-link/prompt auto-open: once the requested obligation loads, open the
  // Schedule modal (used by "Schedule Next" on the post-call bar).
  useEffect(() => {
    const pending = pendingScheduleRef.current;
    if (!pending || !detail?.obligation || detail.obligation.id !== pending.obligationId) return;
    pendingScheduleRef.current = null;
    setSelectedId(pending.obligationId);
    if (detail.obligation.permissions?.can_schedule) {
      setModal({
        type: 'schedule',
        item: detail.obligation,
        reschedule: detail.obligation.state === 'scheduled',
        successfulContact: Boolean(pending.successfulContact),
        initialNote: pending.note,
        successfulContactCallSid: pending.callSid || null,
      });
    }
  }, [detail]);

  // Load compatible pending follow-ups when the Schedule modal opens for a
  // known contact (explicit reuse; unrelated follow-ups are never hijacked).
  useEffect(() => {
    if (!modal || modal.type !== 'schedule' || modal.reschedule) {
      setPendingScheduleEvents([]);
      setScheduleEventsError(null);
      setScheduleEventsLoading(false);
      return;
    }
    const { contact_type, contact_id } = modal.item || {};
    if (!contact_type || !contact_id) {
      setPendingScheduleEvents([]);
      setScheduleEventsError(null);
      setScheduleEventsLoading(false);
      return;
    }
    let cancelled = false;
    setScheduleEventsLoading(true);
    setScheduleEventsError(null);
    apiGetContactPendingEvents(contact_type, contact_id)
      .then((events) => {
        if (!cancelled) setPendingScheduleEvents(events);
      })
      .catch(() => {
        if (!cancelled) {
          setPendingScheduleEvents([]);
          setScheduleEventsError('Could not load existing pending follow-ups.');
        }
      })
      .finally(() => {
        if (!cancelled) setScheduleEventsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modal]);

  const setTab = useCallback((next: CallbackTab) => {
    setCardFilter(null);
    setTabState(next);
    setPageState(1);
    setData(null);
    setLegacyData(null);
  }, []);

  const setResponsibility = useCallback((value: CallResponsibility) => {
    setCardFilter(null);
    setResponsibilityState(value);
    setPageState(1);
  }, []);

  const setContactType = useCallback((value: string) => {
    setCardFilter(null);
    setContactTypeState(value);
    setPageState(1);
  }, []);

  const focusCard = useCallback(
    (card: 'mine' | 'unassigned' | 'scheduled' | 'overdue' | 'restricted') => {
      setPageState(1);
      setData(null);
      setLegacyData(null);
      if (card === 'scheduled' || card === 'overdue' || card === 'restricted') {
        setCardFilter(null);
        setResponsibilityState('all');
        setTabState(card);
        return;
      }
      setTabState('needs_callback');
      setResponsibilityState(card === 'mine' ? 'assigned_to_me' : 'unassigned');
      setCardFilter(card);
    },
    [],
  );

  const setPage = useCallback((value: number) => setPageState(value), []);

  const selectObligation = useCallback((id: string) => setSelectedId(id), []);
  const clearSelection = useCallback(() => setSelectedId(null), []);
  const closeModal = useCallback(() => setModal(null), []);
  const openModal = useCallback((next: CallbackModalState) => setModal(next), []);
  const clearActionMessages = useCallback(() => {
    setActionError(null);
    setActionSuccess(null);
  }, []);

  const openScheduleForObligation = useCallback(
    (obligationId: string, opts?: { successfulContact?: boolean; note?: string; callSid?: string | null }) => {
      pendingScheduleRef.current = {
        obligationId,
        successfulContact: opts?.successfulContact,
        note: opts?.note,
        callSid: opts?.callSid,
      };
      if (selectedId === obligationId && detail?.obligation?.id === obligationId) {
        if (detail.obligation.permissions?.can_schedule) {
          pendingScheduleRef.current = null;
          setModal({
            type: 'schedule',
            item: detail.obligation,
            reschedule: detail.obligation.state === 'scheduled',
            successfulContact: Boolean(opts?.successfulContact),
            initialNote: opts?.note,
            successfulContactCallSid: opts?.callSid || null,
          });
        }
      } else {
        setSelectedId(obligationId);
      }
    },
    [selectedId, detail],
  );

  const currentItems = useMemo<CallbackItem[]>(() => data?.items ?? [], [data]);

  const advanceAfterTerminal = useCallback(
    (item: CallbackItem) => {
      const items = currentItems;
      const index = items.findIndex((row) => row.id === item.id);
      const next = index >= 0 ? items[index + 1] ?? items[index - 1] ?? null : null;
      if (next) {
        setSelectedId(next.id);
      } else if (index >= 0 && page < (data?.pages ?? 1)) {
        setPageState(page + 1);
        setSelectedId(null);
      } else {
        setSelectedId(null);
      }
    },
    [currentItems, page, data?.pages],
  );

  const runMutation = useCallback(
    async <T,>(
      operation: () => Promise<T>,
      successMessage: string,
      options: {
        onSuccess?: (result: T) => void;
        closeModal?: boolean;
        advanceFrom?: CallbackItem;
        silent?: boolean;
      } = {},
    ): Promise<T | null> => {
      setActionBusy(true);
      setActionError(null);
      setActionSuccess(null);
      try {
        const result = await operation();
        if (!options.silent) setActionSuccess(successMessage);
        if (options.closeModal) setModal(null);
        options.onSuccess?.(result);
        if (options.advanceFrom) advanceAfterTerminal(options.advanceFrom);
        setRefreshTick((n) => n + 1);
        loadSummary();
        window.dispatchEvent(new CustomEvent('callbacks-changed'));
        return result;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Callback action failed.');
        setRefreshTick((n) => n + 1);
        return null;
      } finally {
        setActionBusy(false);
      }
    },
    [advanceAfterTerminal, loadSummary],
  );

  const claim = useCallback(
    async (item: CallbackItem) => {
      await runMutation(() => apiClaimCallback(item.id), 'Callback claimed.');
    },
    [runMutation],
  );

  const assign = useCallback(
    async (item: CallbackItem, operatorId: string, note?: string) => {
      await runMutation(
        () => apiAssignCallback(item.id, operatorId, note),
        'Callback assignment updated.',
        { closeModal: true },
      );
    },
    [runMutation],
  );

  const release = useCallback(
    async (item: CallbackItem) => {
      await runMutation(
        () => apiReleaseCallback(item.id),
        'Callback released to the authorized queue.',
      );
    },
    [runMutation],
  );

  const addNote = useCallback(
    async (item: CallbackItem, body: string) => {
      await runMutation(() => apiAddCallbackNote(item.id, body), 'Internal note added.');
    },
    [runMutation],
  );

  const schedule = useCallback(
    async (item: CallbackItem, payload: ScheduleCallbackPayload, reschedule: boolean) => {
      const call = reschedule ? apiRescheduleCallback : apiScheduleCallback;
      await runMutation(
        () => call(item.id, payload as any),
        reschedule ? 'Callback rescheduled.' : 'Callback scheduled.',
        { closeModal: true, onSuccess: () => setSelectedId(item.id) },
      );
    },
    [runMutation],
  );

  const cancelSchedule = useCallback(
    async (item: CallbackItem) => {
      await runMutation(
        () => apiCancelCallbackSchedule(item.id),
        'Callback schedule canceled.',
      );
    },
    [runMutation],
  );

  const resolve = useCallback(
    async (
      item: CallbackItem,
      payload: {
        reason?: string | null;
        note?: string | null;
        channel?: 'call' | 'sms' | 'email' | 'internal' | 'in_person' | 'other' | 'manual';
        source_type?: 'call_log' | 'sms_message' | null;
        source_id?: string | null;
        successful_contact?: boolean;
      },
    ) => {
      await runMutation(() => apiResolveCallback(item.id, payload), 'Callback resolved.', {
        closeModal: true,
        advanceFrom: item,
      });
    },
    [runMutation],
  );

  const dismiss = useCallback(
    async (item: CallbackItem, reason: string, notes?: string | null) => {
      await runMutation(() => apiDismissCallback(item.id, { reason, notes }), 'Callback dismissed.', {
        closeModal: true,
        advanceFrom: item,
      });
    },
    [runMutation],
  );

  const reopen = useCallback(
    async (item: CallbackItem) => {
      await runMutation(
        () => apiReopenCallback(item.id, { reason: 'Reopened from Calls workspace' }),
        'Callback reopened.',
        {
          onSuccess: (result: CallbackDetailResponse) => {
            if (result?.obligation?.id) setSelectedId(result.obligation.id);
          },
        },
      );
    },
    [runMutation],
  );

  const associateContact = useCallback(
    async (item: CallbackItem, payload: AssociateCallbackPayload) => {
      await runMutation(
        () => apiAssociateCallbackContact(item.id, payload),
        'Contact association updated.',
        {
          closeModal: true,
          onSuccess: (result: CallbackDetailResponse) => {
            if (result?.obligation?.id) setSelectedId(result.obligation.id);
          },
        },
      );
    },
    [runMutation],
  );

  const createContact = useCallback(
    async (item: CallbackItem, payload: CreateContactPayload) => {
      await runMutation(
        () => apiCreateCallbackContact(item.id, payload),
        'Contact created and associated.',
        {
          closeModal: true,
          onSuccess: (result: CallbackDetailResponse) => {
            if (result?.obligation?.id) setSelectedId(result.obligation.id);
          },
        },
      );
    },
    [runMutation],
  );

  const classify = useCallback(
    async (item: CallbackItem, payload: ClassifyPayload) => {
      await runMutation(
        () => apiClassifyCallbackPhone(item.id, payload),
        'Phone classification saved.',
        {
          closeModal: true,
          onSuccess: () => setSelectedId(item.id),
          advanceFrom: payload.dismiss_current ? item : undefined,
        },
      );
    },
    [runMutation, advanceAfterTerminal],
  );

  const clearClassification = useCallback(
    async (
      item: CallbackItem,
      payload: {
        classification: 'spam' | 'vendor' | 'wrong_number' | 'unrelated';
        notes?: string | null;
        contact_type?: CallContactType | null;
        contact_id?: string | null;
      },
    ) => {
      await runMutation(
        () => apiClearCallbackClassification(item.id, payload),
        'Phone classification corrected.',
      );
    },
    [runMutation],
  );

  const callBack = useCallback(
    async (item: CallbackItem) => {
      setActionBusy(true);
      setActionError(null);
      setActionSuccess(null);
      try {
        const prepared = await apiPrepareCallbackCall(item.id);
        const metadata: CallOptions = {
          callbackObligationId: item.id,
          ...(item.contact_type === 'lead' && item.contact_id ? { leadId: item.contact_id } : {}),
          ...(item.contact_type === 'agent' && item.contact_id ? { agentId: item.contact_id } : {}),
          ...(item.contact_type === 'buyer' && item.contact_id ? { buyerId: item.contact_id } : {}),
        };
        setSelectedId(item.id);
        setRefreshTick((n) => n + 1);
        loadSummary();
        if (voice?.makeCall) {
          await voice.makeCall(prepared.phone, metadata);
        } else {
          setActionError('Voice calling is not available in this view.');
        }
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Could not start callback return.');
        setRefreshTick((n) => n + 1);
        loadSummary();
      } finally {
        setActionBusy(false);
      }
    },
    [voice, loadSummary],
  );

  const reviewForwardedCall = useCallback(
    async (callId: string, action: 'confirm_handling' | 'create_callback', notes?: string) => {
      await runMutation(
        () => apiReviewForwardedCall(callId, { action, notes }),
        action === 'confirm_handling'
          ? 'Forwarded handling confirmed.'
          : 'Callback work created from forwarded call.',
      );
    },
    [runMutation],
  );

  const resolveLegacy = useCallback(
    async (reviewId: string, action: 'convert' | 'dismiss', notes?: string) => {
      await runMutation(
        () => apiResolveLegacyReview(reviewId, { action, notes }),
        action === 'convert' ? 'Legacy entry converted.' : 'Legacy entry dismissed.',
      );
    },
    [runMutation],
  );

  return {
    tab,
    setTab,
    cardFilter,
    focusCard,
    responsibility,
    setResponsibility,
    contactType,
    setContactType,
    searchInput,
    setSearchInput,
    page,
    setPage,
    perPage: PER_PAGE,
    data,
    legacyData,
    isLoading,
    error,
    errorStatus,
    summary,
    refresh,
    selectedId,
    selectObligation,
    clearSelection,
    detail,
    timeline,
    detailLoading,
    detailError,
    detailErrorStatus,
    modal,
    openModal,
    closeModal,
    openScheduleForObligation,
    pendingScheduleEvents,
    scheduleEventsLoading,
    scheduleEventsError,
    actionBusy,
    actionError,
    actionSuccess,
    clearActionMessages,
    operators,
    callBack,
    claim,
    assign,
    release,
    addNote,
    schedule,
    cancelSchedule,
    resolve,
    dismiss,
    reopen,
    associateContact,
    createContact,
    classify,
    clearClassification,
    reviewForwardedCall,
    resolveLegacy,
  };
}
