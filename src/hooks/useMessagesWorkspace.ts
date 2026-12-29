/**
 * frontend/src/hooks/useMessagesWorkspace.ts
 *
 * Phase 2E Messages workspace state: URL-synced views/search/filters,
 * debounced workspace list, selected-thread messages, context panel data,
 * polling that never clears existing messages, per-conversation drafts,
 * idempotent sends, batch texting, and response-workflow mutations.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  apiAddSmsConversationNote,
  apiApplySmsDnc,
  apiAssociateSmsConversation,
  apiAssignSmsConversation,
  apiClassifySmsConversation,
  apiDismissSmsObligation,
  apiGetOrgOperators,
  apiGetSmsConversationContext,
  apiGetSmsMessages,
  apiGetSmsResponseSettings,
  apiGetSmsWorkspaceConversations,
  apiGetSmsWorkspaceSummary,
  apiLogSmsMeaningful,
  apiMarkSmsConversationRead,
  apiReopenSmsObligation,
  apiResolveSmsObligation,
  apiRetrySmsMessage,
  apiScheduleSmsCommitment,
  apiSearchSmsContacts,
  apiSendSms,
  apiSendSmsBatch,
  apiSendSmsConversationMessage,
  apiUpdateSmsResponseSettings,
  apiUploadSmsMedia,
  apiDetachSmsConversation,
  type OrgOperator,
  type SmsConversationContextResponse,
  type SmsEntityKind,
  type SmsMessage,
  type SmsContactSearchItem,
  type SmsResponseSettings,
  type SmsWorkspaceConversation,
  type SmsWorkspaceCounts,
  type SmsWorkspaceListResponse,
  type SmsWorkspaceSummaryResponse,
  type SmsWorkspaceView,
} from '../api/client';
import {
  authState,
  canAccessAgents,
  canAccessBuyers,
  canAccessProspects,
  isAdmin,
  operatorDisplayName,
} from '../lib/auth';
import {
  newClientRequestId,
  normalizeContactKind,
  PRIMARY_MESSAGES_VIEWS,
  SECONDARY_MESSAGES_VIEWS,
} from '../lib/messages';
import { SMS_PAGE_SIZE } from './useSmsThreads';
import type { SmsBatchRecipient, SmsBatchResult, SmsTemplateKey } from '../lib/types';

export const MESSAGES_LIST_POLL_MS = 15_000;
export const MESSAGES_THREAD_POLL_MS = 6_000;
export const MESSAGES_SUMMARY_POLL_MS = 30_000;

export interface PendingContactDraft {
  kind: 'prospect' | 'agent' | 'buyer';
  entity_id: string;
  name: string | null;
  phone: string | null;
}

export interface ConversationDraft {
  body: string;
  files: File[];
  contactPhone: string;
  requestId: string;
}

const EMPTY_COUNTS: SmsWorkspaceCounts = {
  needs_response: 0,
  mine: 0,
  unassigned: 0,
  awaiting: 0,
  scheduled: 0,
  overdue: 0,
  all: 0,
  unread: 0,
  unknown: 0,
  resolved: 0,
  dismissed: 0,
  restricted: 0,
  badge: 0,
  unread_messages: 0,
  unread_conversations: 0,
  overdue_total: 0,
};

const EMPTY_LIST: SmsWorkspaceListResponse = {
  items: [],
  total: 0,
  page: 1,
  per_page: SMS_PAGE_SIZE,
  pages: 0,
  counts: EMPTY_COUNTS,
  settings: {
    organization_id: '',
    overdue_monitoring_enabled: true,
    timezone: 'America/New_York',
    business_days: [1, 2, 3, 4, 5],
    business_start_minutes: 540,
    business_end_minutes: 1020,
    response_threshold_minutes: 120,
  },
  workflow_enabled: false,
};

function defaultDraft(): ConversationDraft {
  return { body: '', files: [], contactPhone: '', requestId: newClientRequestId() };
}

function parseInitialQuery() {
  const params = new URLSearchParams(window.location.search);
  const allViews = new Set<string>([
    ...PRIMARY_MESSAGES_VIEWS.map((v) => v.value),
    ...SECONDARY_MESSAGES_VIEWS.map((v) => v.value),
  ]);
  const requestedView = params.get('view');
  const view = (requestedView && allViews.has(requestedView) ? requestedView : 'needs_response') as SmsWorkspaceView;
  const contactRaw = params.get('contact') || '';
  let contact: PendingContactDraft | null = null;
  if (contactRaw.includes(':')) {
    const [rawKind, ...rest] = contactRaw.split(':');
    const kind = normalizeContactKind(rawKind);
    const id = rest.join(':');
    if (kind && id) {
      contact = {
        kind,
        entity_id: id,
        name: params.get('name'),
        phone: params.get('phone'),
      };
    }
  }
  return {
    view,
    q: params.get('q') || '',
    kind: normalizeContactKind(params.get('kind')) || (null as 'prospect' | 'agent' | 'buyer' | null),
    unread: params.get('unread') === '1',
    unknown: params.get('unknown') === '1' || view === 'unknown',
    restricted: params.get('restricted') === '1' || view === 'restricted',
    page: Math.max(1, Number(params.get('page') || 1) || 1),
    conversationId: params.get('conversation') || null,
    contact,
  };
}

function setUrlQuery(patch: Record<string, string | null | undefined>) {
  try {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    window.history.replaceState({}, '', `${url.pathname}?${url.searchParams.toString()}`);
  } catch {
    // Non-browser test environments may not implement history.
  }
}

function notifyMessagesChanged() {
  try {
    window.dispatchEvent(new CustomEvent('messages-changed'));
  } catch {
    // no-op
  }
}

function upsertMessage(list: SmsMessage[], next: SmsMessage): SmsMessage[] {
  const withoutTemp = list.filter(
    (m) => m.id !== next.id && !(m.id.startsWith('temp-') && m.direction === next.direction && m.body === next.body),
  );
  return [...withoutTemp, next].sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
}

export interface UseMessagesWorkspaceResult {
  // filters
  view: SmsWorkspaceView;
  setView: (view: SmsWorkspaceView) => void;
  q: string;
  setQ: (value: string) => void;
  kindFilter: 'prospect' | 'agent' | 'buyer' | null;
  setKindFilter: (kind: 'prospect' | 'agent' | 'buyer' | null) => void;
  onlyUnread: boolean;
  setOnlyUnread: (value: boolean) => void;
  unknownOnly: boolean;
  setUnknownOnly: (value: boolean) => void;
  restrictedOnly: boolean;
  setRestrictedOnly: (value: boolean) => void;
  page: number;
  setPage: (page: number) => void;
  // data
  conversationData: SmsWorkspaceListResponse;
  conversations: SmsWorkspaceConversation[];
  counts: SmsWorkspaceCounts;
  isLoading: boolean;
  selectedConversationId: string | null;
  selectedConversation: SmsWorkspaceConversation | null;
  pendingContact: PendingContactDraft | null;
  messages: SmsMessage[];
  messagesLoading: boolean;
  messagesError: string | null;
  context: SmsConversationContextResponse | null;
  contextLoading: boolean;
  operators: OrgOperator[];
  allowedKinds: SmsEntityKind[];
  canFilterByRepresentative: boolean;
  responseSettings: SmsResponseSettings | null;
  // selection
  selectConversation: (id: string | null) => void;
  closeThread: () => void;
  openContact: (conversation: SmsWorkspaceConversation) => void;
  // drafts & sending
  getDraft: (key: string) => ConversationDraft;
  updateDraft: (key: string, patch: Partial<ConversationDraft>) => void;
  sending: boolean;
  sendMessage: (key: string, body: string, files: File[]) => Promise<void>;
  sendReconsent: () => Promise<void>;
  retryMessage: (messageId: string) => Promise<void>;
  // batch
  batchSending: boolean;
  sendBatch: (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
    listIds?: string[],
  ) => Promise<SmsBatchResult>;
  // actions
  actionBusy: boolean;
  assignConversation: (operatorId: string | null, conversationId?: string) => Promise<void>;
  resolveObligation: (body: Parameters<typeof apiResolveSmsObligation>[1]) => Promise<void>;
  dismissObligation: (body: Parameters<typeof apiDismissSmsObligation>[1]) => Promise<void>;
  reopenObligation: () => Promise<void>;
  scheduleCommitment: (body: Parameters<typeof apiScheduleSmsCommitment>[1]) => Promise<void>;
  addNote: (body: string) => Promise<void>;
  logMeaningful: (notes?: string) => Promise<void>;
  associateContact: (body: Parameters<typeof apiAssociateSmsConversation>[1]) => Promise<void>;
  searchAssociationContacts: (
    query: string,
    kind?: 'prospect' | 'agent' | 'buyer',
  ) => Promise<SmsContactSearchItem[]>;
  detachContact: (reason?: string) => Promise<void>;
  classifyConversation: (body: Parameters<typeof apiClassifySmsConversation>[1]) => Promise<void>;
  applyDnc: (notes?: string) => Promise<void>;
  saveResponseSettings: (settings: SmsResponseSettings) => Promise<void>;
  refreshAll: () => void;
  // status
  error: string | null;
  clearError: () => void;
  notice: string | null;
  clearNotice: () => void;
}

export function useMessagesWorkspace(): UseMessagesWorkspaceResult {
  const initial = useMemo(parseInitialQuery, []);
  const [view, setViewState] = useState<SmsWorkspaceView>(initial.view);
  const [q, setQState] = useState(initial.q);
  const [kindFilter, setKindFilterState] = useState<'prospect' | 'agent' | 'buyer' | null>(initial.kind);
  const [onlyUnread, setOnlyUnreadState] = useState(initial.unread);
  const [unknownOnly, setUnknownOnlyState] = useState(initial.unknown);
  const [restrictedOnly, setRestrictedOnlyState] = useState(initial.restricted);
  const [page, setPageState] = useState(initial.page);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(initial.conversationId);
  const [pendingContact, setPendingContact] = useState<PendingContactDraft | null>(initial.contact);
  const contactResolveAttempted = useRef(false);

  const [conversationData, setConversationData] = useState<SmsWorkspaceListResponse>(EMPTY_LIST);
  const [isLoading, setIsLoading] = useState(true);
  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [context, setContext] = useState<SmsConversationContextResponse | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [operators, setOperators] = useState<OrgOperator[]>([]);
  const [responseSettings, setResponseSettings] = useState<SmsResponseSettings | null>(null);
  const [sending, setSending] = useState(false);
  const [batchSending, setBatchSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const draftsRef = useRef<Map<string, ConversationDraft>>(new Map());
  const [, setDraftVersion] = useState(0);
  const selectedIdRef = useRef<string | null>(selectedConversationId);
  selectedIdRef.current = selectedConversationId;
  const listReqSeq = useRef(0);
  const threadReqSeq = useRef(0);
  const contextReqSeq = useRef(0);

  const allowedKinds = useMemo<SmsEntityKind[]>(() => {
    if (isAdmin.value) return ['prospect', 'agent', 'buyer', 'unknown'];
    return [
      ...(canAccessProspects.value ? (['prospect'] as SmsEntityKind[]) : []),
      ...(canAccessAgents.value ? (['agent'] as SmsEntityKind[]) : []),
      ...(canAccessBuyers.value ? (['buyer'] as SmsEntityKind[]) : []),
      'unknown' as SmsEntityKind,
    ];
  }, [isAdmin.value, canAccessProspects.value, canAccessAgents.value, canAccessBuyers.value]);

  const canFilterByRepresentative = isAdmin.value || authState.value.profile?.role === 'manager';

  const persistQuery = useCallback((next: {
    view?: SmsWorkspaceView; q?: string; kind?: 'prospect' | 'agent' | 'buyer' | null;
    unread?: boolean; unknown?: boolean; restricted?: boolean; page?: number;
    conversationId?: string | null;
  }) => {
    const patch: Record<string, string | null> = {};
    if ('view' in next) patch.view = next.view && next.view !== 'needs_response' ? next.view : null;
    if ('q' in next) patch.q = next.q || null;
    if ('kind' in next) patch.kind = next.kind || null;
    if ('unread' in next) patch.unread = next.unread ? '1' : null;
    if ('unknown' in next) patch.unknown = next.unknown ? '1' : null;
    if ('restricted' in next) patch.restricted = next.restricted ? '1' : null;
    if ('page' in next) patch.page = next.page && next.page > 1 ? String(next.page) : null;
    if ('conversationId' in next) patch.conversation = next.conversationId || null;
    // Preserve unrelated params (e.g. contact deep link) unless picking a conversation.
    if ('conversationId' in next) {
      patch.contact = null;
      patch.name = null;
      patch.phone = null;
    }
    setUrlQuery(patch);
  }, []);

  const setView = useCallback((next: SmsWorkspaceView) => {
    setViewState(next);
    setUnknownOnlyState(next === 'unknown');
    setRestrictedOnlyState(next === 'restricted');
    setOnlyUnreadState(next === 'unread');
    setPageState(1);
    persistQuery({
      view: next, page: 1,
      unread: next === 'unread',
      unknown: next === 'unknown',
      restricted: next === 'restricted',
    });
  }, [persistQuery]);

  const setQ = useCallback((value: string) => {
    setQState(value);
    setPageState(1);
    persistQuery({ q: value, page: 1 });
  }, [persistQuery]);

  const setKindFilter = useCallback((kind: 'prospect' | 'agent' | 'buyer' | null) => {
    setKindFilterState(kind);
    setPageState(1);
    persistQuery({ kind, page: 1 });
  }, [persistQuery]);

  const setOnlyUnread = useCallback((value: boolean) => {
    setOnlyUnreadState(value);
    setPageState(1);
    persistQuery({ unread: value, page: 1 });
  }, [persistQuery]);

  const setUnknownOnly = useCallback((value: boolean) => {
    setUnknownOnlyState(value);
    setPageState(1);
    persistQuery({ unknown: value, page: 1 });
  }, [persistQuery]);

  const setRestrictedOnly = useCallback((value: boolean) => {
    setRestrictedOnlyState(value);
    setPageState(1);
    persistQuery({ restricted: value, page: 1 });
  }, [persistQuery]);

  const setPage = useCallback((next: number) => {
    const safe = Math.max(1, next);
    setPageState(safe);
    persistQuery({ page: safe });
  }, [persistQuery]);

  // ── Data loaders ───────────────────────────────────────────────────────
  const loadList = useCallback(async (opts?: { silent?: boolean }) => {
    const seq = ++listReqSeq.current;
    if (!opts?.silent) setIsLoading(true);
    try {
      const result = await apiGetSmsWorkspaceConversations({
        view,
        q: q.trim() || undefined,
        entity_kind: kindFilter || undefined,
        unread_only: onlyUnread || undefined,
        unknown_only: unknownOnly || undefined,
        restricted_only: restrictedOnly || undefined,
        page,
        per_page: SMS_PAGE_SIZE,
      });
      if (seq !== listReqSeq.current) return;
      setConversationData(result);
      if (result.settings) setResponseSettings(result.settings);
    } catch (err) {
      if (seq === listReqSeq.current) {
        setError(err instanceof Error ? err.message : 'Failed to load conversations.');
      }
    } finally {
      if (seq === listReqSeq.current && !opts?.silent) setIsLoading(false);
    }
  }, [view, q, kindFilter, onlyUnread, unknownOnly, restrictedOnly, page]);

  const loadMessages = useCallback(async (conversationId: string, opts?: { silent?: boolean }) => {
    const seq = ++threadReqSeq.current;
    if (!opts?.silent) setMessagesLoading(true);
    try {
      const result = await apiGetSmsMessages(conversationId);
      if (seq !== threadReqSeq.current || selectedIdRef.current !== conversationId) return;
      setMessages(result.items);
      setMessagesError(null);
    } catch (err) {
      if (seq === threadReqSeq.current && selectedIdRef.current === conversationId) {
        setMessagesError(err instanceof Error ? err.message : 'Failed to load messages.');
      }
    } finally {
      if (seq === threadReqSeq.current && !opts?.silent) setMessagesLoading(false);
    }
  }, []);

  const loadContext = useCallback(async (conversationId: string, opts?: { silent?: boolean }) => {
    const seq = ++contextReqSeq.current;
    if (!opts?.silent) setContextLoading(true);
    try {
      const result = await apiGetSmsConversationContext(conversationId);
      if (seq !== contextReqSeq.current || selectedIdRef.current !== conversationId) return;
      setContext(result);
    } catch {
      if (seq === contextReqSeq.current && selectedIdRef.current === conversationId) {
        setContext(null);
      }
    } finally {
      if (seq === contextReqSeq.current && !opts?.silent) setContextLoading(false);
    }
  }, []);

  const loadSummary = useCallback(async () => {
    try {
      const result: SmsWorkspaceSummaryResponse = await apiGetSmsWorkspaceSummary();
      setResponseSettings((cur) => cur ?? result.settings);
    } catch {
      // badge polling is best-effort
    }
  }, []);

  // Load operators/settings once + refresh.
  useEffect(() => {
    void apiGetOrgOperators().then(setOperators).catch(() => {});
    void apiGetSmsResponseSettings().then(setResponseSettings).catch(() => {});
  }, []);

  // Reload list on filter/page changes; debounce text search.
  useEffect(() => {
    const delay = q.trim() ? 250 : 0;
    const timer = window.setTimeout(() => { void loadList(); }, delay);
    return () => window.clearTimeout(timer);
  }, [loadList]);

  // Deep link `?contact=kind:id`: resolve existing thread or open draft.
  useEffect(() => {
    if (!pendingContact || contactResolveAttempted.current) return;
    contactResolveAttempted.current = true;
    void (async () => {
      try {
        const res = await apiGetSmsWorkspaceConversations({
          view: 'all', entity_kind: pendingContact.kind, per_page: 100,
        });
        const match = res.items.find(
          (c) => c.entity_kind === pendingContact.kind && c.entity_id === pendingContact.entity_id,
        );
        if (match) {
          setPendingContact(null);
          setSelectedConversationId(match.id);
          persistQuery({ conversationId: match.id });
        }
      } catch {
        // Draft message flow remains available.
      }
    })();
  }, [pendingContact, persistQuery]);

  // Selecting a thread loads messages + context and marks read (never resolves).
  useEffect(() => {
    setMessages([]);
    setContext(null);
    setMessagesError(null);
    if (!selectedConversationId) return;
    void loadMessages(selectedConversationId);
    void loadContext(selectedConversationId);
    void apiMarkSmsConversationRead(selectedConversationId)
      .then(() => {
        setConversationData((prev) => ({
          ...prev,
          items: prev.items.map((c) => (c.id === selectedConversationId ? { ...c, unread_count: 0 } : c)),
        }));
      })
      .catch(() => {});
  }, [selectedConversationId, loadMessages, loadContext]);

  // Polling: silent list, active thread, context; never clears existing data.
  useEffect(() => {
    const listTimer = window.setInterval(() => { void loadList({ silent: true }); }, MESSAGES_LIST_POLL_MS);
    const summaryTimer = window.setInterval(() => { void loadSummary(); }, MESSAGES_SUMMARY_POLL_MS);
    return () => {
      window.clearInterval(listTimer);
      window.clearInterval(summaryTimer);
    };
  }, [loadList, loadSummary]);

  useEffect(() => {
    if (!selectedConversationId) return;
    const timer = window.setInterval(() => {
      void loadMessages(selectedConversationId, { silent: true });
      void loadContext(selectedConversationId, { silent: true });
    }, MESSAGES_THREAD_POLL_MS);
    return () => window.clearInterval(timer);
  }, [selectedConversationId, loadMessages, loadContext]);

  const refreshAll = useCallback(() => {
    void loadList({ silent: true });
    if (selectedIdRef.current) {
      void loadMessages(selectedIdRef.current, { silent: true });
      void loadContext(selectedIdRef.current, { silent: true });
    }
    notifyMessagesChanged();
  }, [loadList, loadMessages, loadContext]);

  const selectConversation = useCallback((id: string | null) => {
    setSelectedConversationId(id);
    if (id) {
      setPendingContact(null);
      persistQuery({ conversationId: id });
    } else {
      persistQuery({ conversationId: null });
    }
  }, [persistQuery]);

  const closeThread = useCallback(() => {
    setSelectedConversationId(null);
    setPendingContact(null);
    setUrlQuery({ conversation: null, contact: null, name: null, phone: null });
  }, []);

  const openContact = useCallback((conversation: SmsWorkspaceConversation) => {
    const kind = conversation.entity_kind;
    const id = conversation.entity_id;
    if (!id) return;
    if (kind === 'prospect') window.location.href = `/leads/${encodeURIComponent(id)}`;
    else if (kind === 'buyer') window.location.href = `/buyers/${encodeURIComponent(id)}`;
    else if (kind === 'agent') window.location.href = `/agents?agent=${encodeURIComponent(id)}`;
  }, []);

  // sort conversations: overdue/oldest for Needs Response, scheduled by next commitment, else recent
  const conversations = useMemo(() => conversationData.items ?? [], [conversationData.items]);
  const counts = conversationData.counts ?? EMPTY_COUNTS;
  const selectedConversation = useMemo(
    () =>
      conversations.find((c) => c.id === selectedConversationId) ??
      (selectedConversationId && context?.conversation?.id === selectedConversationId
        ? context.conversation
        : null),
    [conversations, selectedConversationId, context?.conversation],
  );

  // ── Drafts ─────────────────────────────────────────────────────────────
  const draftKeyFor = useCallback((key: string) => key, []);
  const getDraft = useCallback((key: string): ConversationDraft => {
    const existing = draftsRef.current.get(key);
    if (existing) return existing;
    const fresh = defaultDraft();
    draftsRef.current.set(key, fresh);
    return fresh;
  }, []);
  const updateDraft = useCallback((key: string, patch: Partial<ConversationDraft>) => {
    const current = draftsRef.current.get(key) || defaultDraft();
    const next = { ...current, ...patch };
    // Editing content starts a new idempotency key; keeping the same key after
    // a failed send protects uncertain provider outcomes from duplicate sends.
    if ('body' in patch || 'files' in patch || 'contactPhone' in patch) {
      next.requestId = newClientRequestId();
    }
    draftsRef.current.set(key, next);
    setDraftVersion((v) => v + 1);
  }, []);

  const clearDraft = useCallback((key: string) => {
    draftsRef.current.set(key, defaultDraft());
    setDraftVersion((v) => v + 1);
  }, []);

  // ── Send ───────────────────────────────────────────────────────────────
  const uploadFiles = useCallback(async (files: File[]): Promise<string[]> => {
    const ids: string[] = [];
    for (const file of files) {
      const uploaded = await apiUploadSmsMedia(file);
      ids.push(uploaded.id);
    }
    return ids;
  }, []);

  const sendMessage = useCallback(async (draftKey: string, body: string, files: File[]) => {
    if (sending) return;
    const text = body.trim();
    if (!text && files.length === 0) return;
    const draft = draftsRef.current.get(draftKey) || defaultDraft();
    draftsRef.current.set(draftKey, { ...draft, body: text, files });
    const requestId = draft.requestId || newClientRequestId();
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const mediaIds = await uploadFiles(files);
      if (selectedConversationId) {
        const conv = conversations.find((c) => c.id === selectedConversationId);
        const optimistic: SmsMessage = {
          id: `temp-${Date.now()}`,
          conversation_id: selectedConversationId,
          direction: 'outbound',
          body: text,
          status: 'queued',
          created_at: new Date().toISOString(),
          num_media: files.length,
          media: [],
          operator_id: authState.value.profile?.id ?? null,
          operator_name: operatorDisplayName.value || null,
          origin: 'manual',
        };
        setMessages((cur) => upsertMessage(cur, optimistic));
        const sent = await apiSendSmsConversationMessage(selectedConversationId, {
          body: text,
          media_ids: mediaIds,
          client_request_id: requestId,
          contact_phone: draft.contactPhone || undefined,
        });
        setMessages((cur) => upsertMessage(cur, sent));
        clearDraft(draftKey);
        await Promise.all([
          loadMessages(selectedConversationId, { silent: true }),
          loadContext(selectedConversationId, { silent: true }),
          loadList({ silent: true }),
        ]);
        notifyMessagesChanged();
        setNotice(conv?.response_state === 'needs_response' ? 'Reply sent — moved to Awaiting Customer.' : 'Message sent.');
      } else if (pendingContact) {
        const sent = await apiSendSms(pendingContact.kind, pendingContact.entity_id, text, mediaIds);
        clearDraft(draftKey);
        setPendingContact(null);
        await loadList({ silent: true });
        setMessages([sent]);
        setSelectedConversationId(sent.conversation_id);
        persistQuery({ conversationId: sent.conversation_id });
        notifyMessagesChanged();
        setNotice('Message sent.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send text.');
      // Keep draft + requestId so a retry cannot create a duplicate dispatch.
    } finally {
      setSending(false);
    }
  }, [sending, selectedConversationId, conversations, pendingContact, uploadFiles, clearDraft, loadMessages, loadContext, loadList, persistQuery]);

  const sendReconsent = useCallback(async () => {
    if (!selectedConversationId) return;
    const key = draftKeyFor(selectedConversationId);
    const draft = draftsRef.current.get(key) || defaultDraft();
    await sendMessage(key, 'START', draft.files);
  }, [selectedConversationId, draftKeyFor, sendMessage]);

  const retryMessage = useCallback(async (messageId: string) => {
    if (!selectedConversationId || sending) return;
    setSending(true);
    setError(null);
    try {
      const draft = draftsRef.current.get(draftKeyFor(selectedConversationId)) || defaultDraft();
      const sent = await apiRetrySmsMessage(selectedConversationId, messageId, {
        client_request_id: newClientRequestId(),
        contact_phone: draft.contactPhone || undefined,
      });
      setMessages((cur) => upsertMessage(cur, sent));
      await Promise.all([
        loadMessages(selectedConversationId, { silent: true }),
        loadList({ silent: true }),
        loadContext(selectedConversationId, { silent: true }),
      ]);
      notifyMessagesChanged();
      setNotice('Retry sent as a new message.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry message.');
    } finally {
      setSending(false);
    }
  }, [selectedConversationId, sending, draftKeyFor, loadMessages, loadList, loadContext]);

  const sendBatch = useCallback(async (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
    listIds?: string[],
  ) => {
    setBatchSending(true);
    setError(null);
    try {
      const result = await apiSendSmsBatch(templateKey, recipients, body, listIds);
      notifyMessagesChanged();
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue batch text.');
      throw err;
    } finally {
      setBatchSending(false);
    }
  }, []);

  // ── Response/identity mutations ────────────────────────────────────────
  const runMutation = useCallback(async (fn: () => Promise<unknown>, successMessage?: string): Promise<unknown> => {
    setActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fn();
      if (selectedIdRef.current) {
        await Promise.all([
          loadMessages(selectedIdRef.current, { silent: true }),
          loadContext(selectedIdRef.current, { silent: true }),
        ]);
      }
      await loadList({ silent: true });
      notifyMessagesChanged();
      if (successMessage) setNotice(successMessage);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
      throw err;
    } finally {
      setActionBusy(false);
    }
  }, [loadMessages, loadContext, loadList]);

  const assignConversation = useCallback(async (operatorId: string | null, conversationId?: string) => {
    const id = conversationId || selectedIdRef.current;
    if (!id) return;
    await runMutation(
      () => apiAssignSmsConversation(id, operatorId),
      operatorId ? 'Conversation assignment updated.' : 'Conversation released to the shared queue.',
    );
  }, [runMutation]);

  const resolveObligation = useCallback(async (body: Parameters<typeof apiResolveSmsObligation>[1]) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(() => apiResolveSmsObligation(id, body), 'Conversation marked addressed.');
  }, [runMutation]);

  const dismissObligation = useCallback(async (body: Parameters<typeof apiDismissSmsObligation>[1]) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(() => apiDismissSmsObligation(id, body), 'Conversation dismissed.');
  }, [runMutation]);

  const reopenObligation = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(() => apiReopenSmsObligation(id), 'Conversation reopened.');
  }, [runMutation]);

  const scheduleCommitment = useCallback(async (body: Parameters<typeof apiScheduleSmsCommitment>[1]) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(
      () => apiScheduleSmsCommitment(id, body),
      body.mark_addressed ? 'Scheduled and marked addressed.' : 'Follow-up scheduled.',
    );
  }, [runMutation]);

  const addNote = useCallback(async (body: string) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(() => apiAddSmsConversationNote(id, body), 'Internal note added.');
  }, [runMutation]);

  const logMeaningful = useCallback(async (notes?: string) => {
    const id = selectedIdRef.current;
    if (!id) return;
    const result = await runMutation(
      () => apiLogSmsMeaningful(id, notes),
      'Meaningful SMS exchange logged.',
    );
    if (result && (result as any).inserted === false) {
      setNotice('This exchange is already recorded as meaningful.');
    }
  }, [runMutation]);

  const associateContact = useCallback(async (body: Parameters<typeof apiAssociateSmsConversation>[1]) => {
    const id = selectedIdRef.current;
    if (!id) return;
    const result = await runMutation(
      () => apiAssociateSmsConversation(id, body),
      body.action === 'create' ? 'Contact created and linked.' : 'Sender associated with contact.',
    );
    if (result && (result as any).merged && (result as any).target_conversation_id) {
      const target = String((result as any).target_conversation_id);
      setSelectedConversationId(target);
      persistQuery({ conversationId: target });
    }
  }, [runMutation, persistQuery]);

  const searchAssociationContacts = useCallback(async (
    query: string,
    kind?: 'prospect' | 'agent' | 'buyer',
  ): Promise<SmsContactSearchItem[]> => {
    try {
      const result = await apiSearchSmsContacts({
        q: query.trim() || undefined,
        kind: kind || undefined,
        conversation_id: selectedIdRef.current || undefined,
        limit: 20,
      });
      return result.items || [];
    } catch (err) {
      throw err instanceof Error ? err : new Error('Failed to search contacts.');
    }
  }, []);

  const detachContact = useCallback(async (reason?: string) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(() => apiDetachSmsConversation(id, reason), 'Contact detached from conversation.');
  }, [runMutation]);

  const classifyConversation = useCallback(async (body: Parameters<typeof apiClassifySmsConversation>[1]) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(
      () => apiClassifySmsConversation(id, body),
      body.clear ? 'Classification cleared.' : 'Sender classified and conversation restricted.',
    );
  }, [runMutation]);

  const applyDnc = useCallback(async (notes?: string) => {
    const id = selectedIdRef.current;
    if (!id) return;
    await runMutation(() => apiApplySmsDnc(id, notes), 'Do Not Contact applied.');
  }, [runMutation]);

  const saveResponseSettings = useCallback(async (settings: SmsResponseSettings) => {
    setActionBusy(true);
    setError(null);
    try {
      const saved = await apiUpdateSmsResponseSettings({
        overdue_monitoring_enabled: settings.overdue_monitoring_enabled,
        timezone: settings.timezone,
        business_days: settings.business_days,
        business_start_minutes: settings.business_start_minutes,
        business_end_minutes: settings.business_end_minutes,
        response_threshold_minutes: settings.response_threshold_minutes,
      });
      setResponseSettings(saved);
      await loadList({ silent: true });
      setNotice('Response settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save response settings.');
      throw err;
    } finally {
      setActionBusy(false);
    }
  }, [loadList]);

  return {
    view, setView,
    q, setQ,
    kindFilter, setKindFilter,
    onlyUnread, setOnlyUnread,
    unknownOnly, setUnknownOnly,
    restrictedOnly, setRestrictedOnly,
    page, setPage,
    conversationData,
    conversations,
    counts,
    isLoading,
    selectedConversationId,
    selectedConversation,
    pendingContact,
    messages,
    messagesLoading,
    messagesError,
    context,
    contextLoading,
    operators,
    allowedKinds,
    canFilterByRepresentative,
    responseSettings,
    selectConversation,
    closeThread,
    openContact,
    getDraft,
    updateDraft,
    sending,
    sendMessage,
    sendReconsent,
    retryMessage,
    batchSending,
    sendBatch,
    actionBusy,
    assignConversation,
    resolveObligation,
    dismissObligation,
    reopenObligation,
    scheduleCommitment,
    addNote,
    logMeaningful,
    associateContact,
    searchAssociationContacts,
    detachContact,
    classifyConversation,
    applyDnc,
    saveResponseSettings,
    refreshAll,
    error,
    clearError: () => setError(null),
    notice,
    clearNotice: () => setNotice(null),
  };
}
