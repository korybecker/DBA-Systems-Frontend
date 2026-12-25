/**
 * frontend/src/hooks/useSmsThreads.ts
 *
 * The single hook owning ALL state for the SMS Messaging feature: the
 * /messages rail (conversations), the selected thread's messages, the unread
 * totals for the nav dot, the 1:1 composer, and the batch composer. Also the
 * target for the No-Answer-list Batch Text entry points and the
 * /messages?contact=kind:id deep links from the Agent cards / power dialer.
 *
 * Refresh strategy (the no-WebSocket world): a 6s silent poll (same cadence
 * family as the 20s notification bell and 4s live-call monitor) plus
 * useWindowFocusSync so returning to the tab instant-syncs threads and
 * badges. useApiData refetch never flips isLoading after the first load —
 * polling stays silent by contract.
 *
 * Extraction history: new feature (2026-08), authored as the reusable chat
 * core that may also mount on contextual surfaces later.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiAssignSmsConversation,
  apiGetSmsConversations,
  apiGetSmsMessages,
  apiGetSmsUnreadCounts,
  apiMarkSmsConversationRead,
  apiSendSms,
  apiSendSmsBatch,
  apiUploadSmsMedia,
  type SmsBatchRecipient,
  type SmsBatchResult,
  type SmsConversation,
  type SmsEntityKind,
  type SmsListResponse,
  type SmsMessage,
  type SmsMessagesResponse,
  type SmsTemplateKey,
} from '../api/client';
import { useApiData } from './useApiData';
import { useWindowFocusSync } from './useWindowFocusSync';
import {
  authState,
  canAccessAgents,
  canAccessBuyers,
  canAccessProspects,
  operatorDisplayName,
} from '../lib/auth';

export const SMS_POLL_MS = 6000;
export const SMS_PAGE_SIZE = 50;

export interface SmsDraftContact {
  kind: SmsEntityKind;
  entity_id: string;
  /** Display-only identity for a thread that does not exist yet (deep link). */
  name?: string | null;
  phone?: string | null;
}

export interface UseSmsThreadsResult {
  // Conversations rail
  conversations: SmsConversation[];
  conversationTotal: number;
  conversationPage: number;
  conversationPages: number;
  isLoading: boolean;
  onlyUnread: boolean;
  setOnlyUnread: (value: boolean) => void;
  kindFilter: SmsEntityKind | null;
  setKindFilter: (kind: SmsEntityKind | null) => void;
  /** Ownership-aware inbox filter: '' all, 'mine', 'unassigned', or op id. */
  inboxFilter: string;
  setInboxFilter: (value: string) => void;
  setPage: (page: number) => void;
  /** Assign/clear conversation responsibility (never changes relationship owner). */
  assignConversation: (conversationId: string, operatorId: string | null) => Promise<void>;
  // Thread
  selectedConversationId: string | null;
  selectedConversation: SmsConversation | null;
  messages: SmsMessage[];
  messagesLoading: boolean;
  messagesError: string | null;
  selectConversation: (id: string | null) => void;
  /** Mobile pane navigation: clear the thread selection + any deep-link draft. */
  closeThread: () => void;
  // Open the contact's detail page (prospect → /leads/:id, agent →
  // /agents?agent=:id; buyers/unknown have no detail page — no-op).
  onOpenContact: (conversation: SmsConversation) => void;
  // Composer actions
  sending: boolean;
  sendMessage: (body: string, files?: File[]) => Promise<void>;
  sendReconsent: () => Promise<void>;
  batchSending: boolean;
  sendBatch: (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
    listIds?: string[],
  ) => Promise<SmsBatchResult>;
  // Read tracking
  markConversationRead: (conversationId: string) => Promise<void>;
  // Nav dot / rail badges
  unreadTotal: number;
  unreadByKind: Record<SmsEntityKind, number>;
  /** Domains this operator may view (drives the kind filter tabs). */
  allowedKinds: SmsEntityKind[];
  // Errors
  error: string | null;
  clearError: () => void;
  // Deep-link target awaiting the rail load
  pendingContact: SmsDraftContact | null;
}

const EMPTY_MESSAGES: SmsMessagesResponse = {
  items: [],
  total: 0,
  page: 1,
  per_page: SMS_PAGE_SIZE,
  pages: 0,
};

const EMPTY_CONVERSATIONS: SmsListResponse = {
  items: [],
  total: 0,
  page: 1,
  per_page: SMS_PAGE_SIZE,
  pages: 0,
};

export function useSmsThreads(): UseSmsThreadsResult {
  const [, setLocation] = useLocation();
  const [page, setPage] = useState(1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [kindFilter, setKindFilter] = useState<SmsEntityKind | null>(null);
  const [inboxFilter, setInboxFilterValue] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [pendingContact, setPendingContact] = useState<SmsDraftContact | null>(null);
  // A thread resolved via a deep link even though it has no inbound reply
  // (outbound-only non-Facebook outreach). Kept in the rail while selected so
  // the thread header and composer survive the rail filter on later polls.
  const [resolvedThread, setResolvedThread] = useState<SmsConversation | null>(null);
  const [sending, setSending] = useState(false);
  const [batchSending, setBatchSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  // ── Conversations rail (paginated, filterable) ─────────────────────────
  const {
    data: conversationsData,
    isLoading,
    setData: setConversationsData,
    refetch: refetchConversations,
  } = useApiData<SmsListResponse>(
    () =>
      apiGetSmsConversations({
        page,
        per_page: SMS_PAGE_SIZE,
        only_unread: onlyUnread || undefined,
        kind: kindFilter ?? undefined,
        inbox: inboxFilter || undefined,
      }),
    [page, onlyUnread, kindFilter, inboxFilter, refreshKey],
  );

  const setInboxFilter = useCallback((value: string) => {
    setInboxFilterValue(value);
    setPage(1);
  }, []);

  // ── Deep-link thread lookup ─────────────────────────────────────────────
  // The rail lists conversations with an inbound reply or a 1:1 cold text,
  // plus Facebook/Meta ad-lead outreach (which surfaces before a reply). A
  // /messages?contact= deep link to a batch-only outbound thread must be
  // resolved explicitly — the backend's entity_kind+entity_id lookup bypasses
  // the rail rule.
  const railHasContact = pendingContact
    ? (conversationsData?.items ?? []).some(
        (c) => c.entity_kind === pendingContact.kind && c.entity_id === pendingContact.entity_id,
      )
    : false;

  const {
    data: contactLookupData,
    setData: setContactLookupData,
  } = useApiData<SmsListResponse>(
    () =>
      pendingContact && !railHasContact
        ? apiGetSmsConversations({
            entity_kind: pendingContact.kind,
            entity_id: pendingContact.entity_id,
            per_page: 1,
          })
        : Promise.resolve(EMPTY_CONVERSATIONS),
    [pendingContact?.kind, pendingContact?.entity_id, railHasContact, refreshKey],
  );

  // ── Selected thread's messages ──────────────────────────────────────────
  const selectedId = selectedConversationId;
  const {
    data: messagesData,
    error: messagesError,
    isLoading: messagesLoading,
    setData: setMessagesData,
    refetch: refetchMessages,
  } = useApiData<SmsMessagesResponse>(
    () => (selectedId ? apiGetSmsMessages(selectedId) : Promise.resolve(EMPTY_MESSAGES)),
    [selectedId, refreshKey],
  );

  // ── Unread totals (nav dot + rail badges) ───────────────────────────────
  const {
    data: unreadData,
    refetch: refetchUnread,
  } = useApiData(() => apiGetSmsUnreadCounts(), [refreshKey]);

  const railItems = conversationsData?.items ?? [];
  // A deep-linked batch-only thread stays in the rail while selected even
  // though later polls (the rail hides batch outreach) drop it from the
  // backend response.
  const visibleResolvedThread =
    resolvedThread && resolvedThread.id === selectedConversationId ? resolvedThread : null;
  const conversations = visibleResolvedThread
    ? [visibleResolvedThread, ...railItems.filter((c) => c.id !== visibleResolvedThread.id)]
    : railItems;
  const messages = messagesData?.items ?? [];

  const selectedConversation =
    conversations.find((c) => c.id === selectedConversationId) ??
    (messagesData?.items[0]
      ? ({
          id: selectedConversationId ?? '',
          entity_kind: pendingContact?.kind ?? 'unknown',
          entity_id: pendingContact?.entity_id ?? null,
          contact_name: null,
          contact_phone: '',
          status: 'open',
          unread_count: 0,
          last_message_at: '',
          last_message_body: null,
          last_message_direction: null,
        } as SmsConversation)
      : null);

  // ── Silent refetch-all (poll + focus sync) ──────────────────────────────
  const refetchAll = useCallback(() => {
    refetchConversations();
    refetchMessages();
    refetchUnread();
  }, [refetchConversations, refetchMessages, refetchUnread]);

  useEffect(() => {
    const interval = window.setInterval(refetchAll, SMS_POLL_MS);
    return () => window.clearInterval(interval);
  }, [refetchAll]);

  useWindowFocusSync(refetchAll);

  // ── Deep link: /messages?contact=kind:id ────────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const contactParam = params.get('contact');
    if (!contactParam) return;
    const sep = contactParam.indexOf(':');
    if (sep < 1) return;
    // Defensive normalization: the legacy deep-link label for prospects was
    // 'lead' (retired textTarget), but the SMS conversation entity kind is
    // 'prospect' — never send a 422 to the backend over vocabulary drift.
    const rawKind = contactParam.slice(0, sep);
    const kind: SmsEntityKind = rawKind === 'lead' ? 'prospect' : (rawKind as SmsEntityKind);
    const entityId = contactParam.slice(sep + 1);
    if (!kind || !entityId) return;
    // Optional display-only identity (the agent details modal / card passes the
    // name + phone so a brand-new thread can render its header before the
    // first message creates the conversation server-side).
    setPendingContact({
      kind,
      entity_id: entityId,
      name: params.get('name'),
      phone: params.get('phone'),
    });
    // Mount-only — the param stays in the URL so a reload re-resolves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-select the deep-linked conversation once the rail has loaded, or
  // once the explicit entity lookup resolves an outbound-only thread that
  // the rail intentionally excluded (batch-only outreach).
  useEffect(() => {
    if (!pendingContact) return;
    const match =
      (conversationsData?.items ?? []).find(
        (c) => c.entity_kind === pendingContact.kind && c.entity_id === pendingContact.entity_id,
      ) ??
      (contactLookupData?.items ?? []).find(
        (c) => c.entity_kind === pendingContact.kind && c.entity_id === pendingContact.entity_id,
      );
    if (match) {
      setSelectedConversationId(match.id);
      setResolvedThread(match);
      setPendingContact(null);
      setContactLookupData(null);
    }
  }, [conversationsData, contactLookupData, pendingContact, setContactLookupData]);

  // ── Actions ─────────────────────────────────────────────────────────────

  const selectConversation = useCallback((id: string | null) => {
    setSelectedConversationId(id);
    // Once the user navigates away, the deep-linked batch-only thread is
    // no longer pinned to the rail (the batch-hiding feed takes over).
    setResolvedThread((cur) => (cur && id !== cur.id ? null : cur));
  }, []);

  // Mobile back button. The deep-link effect is mount-only, so clearing
  // pendingContact here will not immediately re-resolve the URL target.
  const closeThread = useCallback(() => {
    setSelectedConversationId(null);
    setResolvedThread(null);
    setPendingContact(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const assignConversation = useCallback(
    async (conversationId: string, operatorId: string | null) => {
      try {
        const result = await apiAssignSmsConversation(conversationId, operatorId);
        const patch = {
          assigned_operator_id: result.assigned_operator_id,
          assigned_operator_name: result.assigned_operator_name,
          assignment_source: result.assignment_source,
          conversation_assigned_manually: result.conversation_assigned_manually,
        };
        setConversationsData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((c) =>
                  c.id === conversationId ? { ...c, ...patch } : c,
                ),
              }
            : prev,
        );
        setResolvedThread((prev) =>
          prev && prev.id === conversationId ? { ...prev, ...patch } : prev,
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to update conversation assignment.',
        );
        throw err;
      }
    },
    [setConversationsData],
  );

  // Click-through from the chat to the contact's detail surface. Agents open
  // their details modal via the /agents?agent=<id> deep link (the Agents
  // page reads the param on mount); prospects open the lead details page.
  // Buyers/unknown have no detail page, so those stay no-ops.
  const handleOpenContact = useCallback(
    (conversation: SmsConversation) => {
      const kind = conversation.entity_kind;
      const entityId = conversation.entity_id;
      if (!entityId) return;
      if (kind === 'prospect') {
        setLocation(`/leads/${encodeURIComponent(entityId)}`);
      } else if (kind === 'agent') {
        setLocation(`/agents?agent=${encodeURIComponent(entityId)}`);
      } else if (kind === 'buyer') {
        // Task 1.1: buyer communication views link to the buyer profile page.
        setLocation(`/buyers/${encodeURIComponent(entityId)}`);
      }
    },
    [setLocation],
  );

  const sendMessage = useCallback(
    async (body: string, files: File[] = []) => {
      const text = body.trim();
      if ((!text && files.length === 0) || sending) return;
      if (!selectedConversationId && !pendingContact) return;

      const target = selectedConversationId
        ? conversations.find((c) => c.id === selectedConversationId)
        : null;
      // Captured before the post-send resets clear pendingContact — the new
      // thread's resolved header identity is built from it below.
      const draft = pendingContact;
      const kind = target?.entity_kind ?? draft?.kind ?? 'unknown';
      const entityId = target?.entity_id ?? draft?.entity_id ?? '';

      setSending(true);
      setError(null);

      // Optimistic append; rolled back on failure (kanban drag precedent). The
      // bubble shows its image placeholders (num_media) until the server
      // message with resolved media[] replaces it.
      const optimistic: SmsMessage = {
        id: `temp-${Date.now()}`,
        conversation_id: selectedConversationId ?? 'new',
        direction: 'outbound',
        body: text,
        status: 'sent',
        created_at: new Date().toISOString(),
        num_media: files.length,
        media: [],
        operator_id: authState.value.profile?.id ?? null,
        operator_name: operatorDisplayName.value || null,
      };
      const previous = messagesData;
      setMessagesData((cur) =>
        cur ? { ...cur, items: [...cur.items, optimistic] } : cur,
      );

      try {
        // Stage each image first (upload -> id), then send referencing the ids.
        // An upload failure aborts the send and rolls the optimistic bubble back.
        const mediaIds: string[] = [];
        for (const file of files) {
          const uploaded = await apiUploadSmsMedia(file);
          mediaIds.push(uploaded.id);
        }
        const sent = await apiSendSms(kind, entityId, text, mediaIds);
        setMessagesData((cur) =>
          cur
            ? {
                ...cur,
                items: cur.items.map((m) => (m.id === optimistic.id ? sent : m)),
              }
            : cur,
        );
        if (!selectedConversationId && sent.conversation_id) {
          // First message of a brand-new thread — select the created
          // conversation and pin a resolved thread so the header keeps the
          // contact identity even though the rail does not list outbound-only
          // non-Facebook conversations (Facebook leads do surface).
          setSelectedConversationId(sent.conversation_id);
          setResolvedThread({
            id: sent.conversation_id,
            entity_kind: kind,
            entity_id: entityId || null,
            contact_name: draft?.name ?? null,
            contact_phone: draft?.phone ?? '',
            status: 'open',
            unread_count: 0,
            last_message_at: sent.created_at,
            last_message_body: sent.body || (sent.num_media > 0 ? '[Photo]' : ''),
            last_message_direction: 'outbound',
            opted_out_at: null,
          });
          setPendingContact(null);
          setPage(1);
        }
        refresh();
        refetchAll();
      } catch (err) {
        setMessagesData(previous);
        setError(err instanceof Error ? err.message : 'Failed to send text.');
      } finally {
        setSending(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedConversationId, pendingContact, conversations, messagesData, sending, refresh, refetchAll],
  );

  const sendBatch = useCallback(
    async (templateKey: SmsTemplateKey | null, recipients: SmsBatchRecipient[], body?: string, listIds?: string[]) => {
      setBatchSending(true);
      setError(null);
      try {
        return await apiSendSmsBatch(templateKey, recipients, body, listIds);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to queue batch text.');
        throw err;
      } finally {
        setBatchSending(false);
      }
    },
    [],
  );

  /** The "Send START re-consent" quick action: nudges a closed thread's
   *  contact to reply START/YES (the backend allows the opt-in keyword
   *  through even to closed conversations). */
  const sendReconsent = useCallback(async () => {
    if (!selectedConversationId && !pendingContact) return;
    await sendMessage('START');
  }, [selectedConversationId, pendingContact, sendMessage]);

  const markConversationRead = useCallback(
    async (conversationId: string) => {
      try {
        await apiMarkSmsConversationRead(conversationId);
        setConversationsData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((c) =>
                  c.id === conversationId ? { ...c, unread_count: 0 } : c,
                ),
              }
            : prev,
        );
        await refetchUnread();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to mark conversation read.');
      }
    },
    [setConversationsData, refetchUnread],
  );

  return {
    conversations,
    conversationTotal: conversationsData?.total ?? 0,
    conversationPage: conversationsData?.page ?? 1,
    conversationPages: conversationsData?.pages ?? 0,
    isLoading,
    onlyUnread,
    setOnlyUnread,
    kindFilter,
    setKindFilter,
    inboxFilter,
    setInboxFilter,
    setPage,
    assignConversation,
    selectedConversationId,
    selectedConversation,
    messages,
    messagesLoading,
    messagesError,
    selectConversation,
    closeThread,
    onOpenContact: handleOpenContact,
    sending,
    sendMessage,
    sendReconsent,
    batchSending,
    sendBatch,
    markConversationRead,
    unreadTotal: unreadData?.total ?? 0,
    unreadByKind: unreadData?.by_kind ?? {
      agent: 0,
      prospect: 0,
      buyer: 0,
      unknown: 0,
    },
    allowedKinds: [
      ...(canAccessProspects.value ? (['prospect'] as SmsEntityKind[]) : []),
      ...(canAccessAgents.value ? (['agent'] as SmsEntityKind[]) : []),
      ...(canAccessBuyers.value ? (['buyer'] as SmsEntityKind[]) : []),
      'unknown' as SmsEntityKind,
    ],
    error,
    clearError,
    pendingContact,
  };
}
