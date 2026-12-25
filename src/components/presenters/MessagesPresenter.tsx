/**
 * frontend/src/components/presenters/MessagesPresenter.tsx
 *
 * The full-screen chat shell (v1 of the unified SMS surface at /messages):
 * a contacts rail on the left (avatar, kind Badge + icon + label, truncated
 * last-message preview, unread count, DNC dot for closed threads) and the
 * thread on the right. Cross-type batch composer lives here too.
 *
 * Pure UI — every value and callback arrives from useSmsThreads (the 1:1
 * prop-bag contract). Distinguishability requirement: every row and bubble
 * carries the kind label + icon + badge, never color alone.
 */

import { SmsBatchComposer } from '../common/SmsBatchComposer';
import { SmsThread } from '../common/SmsThread';
import { useDisclosure } from '../../hooks/useDisclosure';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  LoadingBlock,
  Pagination,
  Toggle,
} from '../ui';
import { formatDateTimeShort } from '../../lib/format';
import { smsInitials, smsKindMeta } from '../../lib/smsMeta';
import type { OrgOperator } from '../../api/client';
import type { SmsDraftContact } from '../../hooks/useSmsThreads';
import type {
  SmsBatchRecipient,
  SmsBatchResult,
  SmsConversation,
  SmsEntityKind,
  SmsMessage,
  SmsTemplateKey,
} from '../../lib/types';

export interface MessagesPresenterProps {
  conversations: SmsConversation[];
  conversationTotal: number;
  conversationPage: number;
  conversationPages: number;
  isLoading: boolean;
  onlyUnread: boolean;
  setOnlyUnread: (value: boolean) => void;
  kindFilter: SmsEntityKind | null;
  setKindFilter: (kind: SmsEntityKind | null) => void;
  inboxFilter?: string;
  setInboxFilter?: (value: string) => void;
  assignConversation?: (conversationId: string, operatorId: string | null) => Promise<void>;
  /** Representatives available for inbox filtering/assignment (authorized). */
  operators?: OrgOperator[];
  /** Managers/admins may filter the inbox by a specific representative. */
  canFilterByRepresentative?: boolean;
  setPage: (page: number) => void;
  selectedConversationId: string | null;
  selectedConversation: SmsConversation | null;
  messages: SmsMessage[];
  messagesLoading: boolean;
  messagesError: string | null;
  selectConversation: (id: string | null) => void;
  /** Mobile pane navigation: return from a thread to the contacts rail. */
  closeThread: () => void;
  // Open the contact's detail page from the chat (prospect → lead details,
  // agent → agent details modal). Clicking a person in the chat opens their
  // details; clicking elsewhere in a rail row selects the thread.
  onOpenContact: (conversation: SmsConversation) => void;
  sending: boolean;
  sendMessage: (body: string, files?: File[]) => Promise<void>;
  batchSending: boolean;
  sendBatch: (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
  ) => Promise<SmsBatchResult>;
  // Read tracking
  markConversationRead: (conversationId: string) => Promise<void>;
  unreadTotal: number;
  unreadByKind: Record<SmsEntityKind, number>;
  error: string | null;
  clearError: () => void;
  pendingContact: SmsDraftContact | null;
  /** Domains visible to the operator (omitted = all, for legacy callers). */
  allowedKinds?: SmsEntityKind[];
  onReconsent?: () => Promise<void>;
  /** Read-only demo account: hide batch text and lock the thread composer. */
  isDemo?: boolean;
}

export function MessagesPresenter(props: MessagesPresenterProps) {
  const {
    conversations,
    conversationTotal,
    conversationPage,
    conversationPages,
    isLoading,
    onlyUnread,
    setOnlyUnread,
    kindFilter,
    setKindFilter,
    inboxFilter = '',
    setInboxFilter,
    assignConversation,
    operators = [],
    canFilterByRepresentative = false,
    setPage,
    selectedConversationId,
    selectedConversation,
    messages,
    messagesLoading,
    messagesError,
    selectConversation,
    closeThread,
    onOpenContact,
    sending,
    sendMessage,
    batchSending,
    sendBatch,
    unreadTotal,
    unreadByKind,
    error,
    clearError,
    markConversationRead,
    onReconsent,
    pendingContact,
    allowedKinds,
    isDemo = false,
  } = props;

  const batchComposer = useDisclosure();

  // A deep link to a contact with no thread yet (e.g. the agent details
  // modal's Text button on a never-texted agent) has no conversation to
  // select — render a draft thread so the composer is reachable and the
  // first send creates the conversation server-side (useSmsThreads.sendMessage
  // already handles the pendingContact path).
  const draftConversation: SmsConversation | null =
    !selectedConversation && !selectedConversationId && pendingContact
      ? {
          id: '',
          entity_kind: pendingContact.kind,
          entity_id: pendingContact.entity_id,
          contact_name: pendingContact.name ?? null,
          contact_phone: pendingContact.phone ?? '',
          status: 'open',
          unread_count: 0,
          last_message_at: '',
          last_message_body: null,
          last_message_direction: null,
          opted_out_at: null,
        }
      : null;
  const threadConversation = selectedConversation ?? draftConversation;
  const showThread = !!threadConversation || !!selectedConversationId;

  const handleSelect = (id: string) => {
    selectConversation(id);
    // Opening a thread is the explicit read action (never implied by
    // navigation — the backend read endpoint is POST-only).
    void markConversationRead(id);
  };

  // Domain kind tabs are filtered by the operator's scopes (mirrors backend
  // conversation scoping); 'All' and 'Unknown' always remain.
  const allKindTabs: Array<{ kind: SmsEntityKind | null; label: string; unread: number }> = [
    { kind: null, label: 'All', unread: unreadTotal },
    { kind: 'prospect', label: 'Prospects', unread: unreadByKind.prospect },
    { kind: 'agent', label: 'Agents', unread: unreadByKind.agent },
    { kind: 'buyer', label: 'Buyers', unread: unreadByKind.buyer },
    { kind: 'unknown', label: 'Unknown', unread: unreadByKind.unknown },
  ];
  const kindTabs = allKindTabs.filter(
    (tab) => tab.kind === null || !allowedKinds || allowedKinds.includes(tab.kind),
  );

  return (
    <div class="flex flex-col h-[calc(100dvh-9rem)] lg:h-[calc(100vh-9rem)] min-h-[28rem] gap-2" data-testid="messages-page">
      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 class="text-xl font-bold">Messages</h1>
          <p class="text-sm text-base-content/60">
            {unreadTotal > 0 ? `${unreadTotal} unread` : 'All caught up'}
          </p>
        </div>
        {!isDemo && (
          <Button variant="primary" size="sm" onClick={batchComposer.open} data-testid="open-batch-button">
            Batch Text
          </Button>
        )}
      </div>

      {error && (
        <Alert variant="error" className="text-sm" role="alert">
          {error}
          <button type="button" class="btn btn-ghost btn-xs ml-2" onClick={clearError} aria-label="Dismiss">
            ✕
          </button>
        </Alert>
      )}

      <div class="flex flex-1 min-h-0 gap-2">
        {/* ── Contacts rail ─────────────────────────────────────────────── */}
        <aside
          class={`w-full lg:w-72 lg:flex-shrink-0 bg-base-100 border border-base-300 rounded-box flex-col min-h-0 ${
            showThread ? 'hidden lg:flex' : 'flex'
          }`}
          data-testid="sms-rail"
        >
          <div class="px-3 py-2 border-b border-base-300 flex items-center justify-between gap-2">
            <Toggle
              label="Unread only"
              checked={onlyUnread}
              onChange={setOnlyUnread}
              size="sm"
              className="min-h-0"
            />
            <span class="text-xs text-base-content/50 tabular-nums" data-testid="conversation-total">
              {conversationTotal} conv.
            </span>
          </div>
          <div class="px-2 py-1 border-b border-base-300" data-testid="inbox-filter-bar">
            <select
              class="select select-bordered select-xs w-full"
              aria-label="Inbox filter"
              data-testid="inbox-filter-select"
              value={inboxFilter}
              onChange={(e: any) => setInboxFilter?.(e.currentTarget.value)}
            >
              <option value="">All Conversations</option>
              <option value="mine">My Inbox</option>
              <option value="unassigned">Unassigned</option>
              {canFilterByRepresentative &&
                operators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.display_name || op.username}
                  </option>
                ))}
            </select>
          </div>
          <div class="px-2 py-1 border-b border-base-300 flex flex-wrap gap-1">
            {kindTabs.map((tab) => (
              <button
                key={tab.kind ?? 'all'}
                type="button"
                class={`badge badge-sm gap-1 ${kindFilter === tab.kind ? 'badge-primary' : 'badge-outline'}`}
                onClick={() => setKindFilter(tab.kind)}
                data-testid={`kind-tab-${tab.kind ?? 'all'}`}
              >
                {tab.label}
                {tab.unread > 0 && <span class="badge badge-xs badge-error">{tab.unread}</span>}
              </button>
            ))}
          </div>

          <div class="flex-1 overflow-y-auto p-2">
            {isLoading ? (
              <LoadingBlock testId="sms-rail-loading" />
            ) : conversations.length === 0 ? (
              <p class="text-sm text-base-content/50 text-center py-8 italic">
                No conversations{onlyUnread ? ' with unread messages' : ''} yet.
              </p>
            ) : (
              conversations.map((conversation) => {
                const kindMeta = smsKindMeta(conversation.entity_kind);
                const isSelected = conversation.id === selectedConversationId;
                const canOpenDetails =
                  conversation.entity_kind === 'prospect' ||
                  conversation.entity_kind === 'agent' ||
                  conversation.entity_kind === 'buyer';
                return (
                  <div
                    key={conversation.id}
                    role="button"
                    tabIndex={0}
                    class={`w-full text-left rounded-box px-2 py-2 flex items-start gap-2 transition-colors cursor-pointer ${
                      isSelected ? 'bg-primary/10 border border-primary/40' : 'hover:bg-base-200 border border-transparent'
                    }`}
                    onClick={() => handleSelect(conversation.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelect(conversation.id);
                      }
                    }}
                    data-testid={`conversation-${conversation.id}`}
                  >
                    <div class="avatar placeholder flex-shrink-0">
                      <div class="bg-neutral text-neutral-content rounded-full w-9">
                        <span class="text-xs font-semibold">{smsInitials(conversation)}</span>
                      </div>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        {canOpenDetails ? (
                          <button
                            type="button"
                            class="font-semibold text-sm truncate link-hover text-left"
                            title="Open details"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenContact(conversation);
                            }}
                            data-testid={`open-contact-${conversation.id}`}
                          >
                            {conversation.contact_name || conversation.contact_phone}
                          </button>
                        ) : (
                          <span class="font-semibold text-sm truncate">
                            {conversation.contact_name || conversation.contact_phone}
                          </span>
                        )}
                        <Badge variant={kindMeta.badgeVariant} size="xs">
                          {kindMeta.icon} {kindMeta.label}
                        </Badge>
                        {conversation.status === 'closed' && (
                          <span
                            class="w-2 h-2 rounded-full bg-error inline-block flex-shrink-0"
                            title="Opted out"
                            data-testid="dnc-dot"
                          ></span>
                        )}
                      </div>
                      <p class="text-xs text-base-content/60 truncate">
                        {conversation.last_message_body || 'No messages yet'}
                      </p>
                      <div class="flex items-center justify-between mt-0.5">
                        <span class="text-[10px] text-base-content/40">
                          {conversation.last_message_at
                            ? formatDateTimeShort(conversation.last_message_at)
                            : ''}
                        </span>
                        <span
                          class={`text-[10px] truncate max-w-[9rem] ${conversation.assigned_operator_name ? 'text-base-content/60' : 'text-base-content/35 italic'}`}
                          data-testid={`conversation-owner-${conversation.id}`}
                          title={
                            conversation.assignment_source === 'conversation'
                              ? 'Conversation responsibility'
                              : 'Relationship owner'
                          }
                        >
                          {conversation.assigned_operator_name
                            ? `Owner: ${conversation.assigned_operator_name}`
                            : 'Unassigned'}
                        </span>
                        {conversation.unread_count > 0 && (
                          <Badge variant="primary" size="xs" testId={`unread-${conversation.id}`}>
                            {conversation.unread_count}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {conversationPages > 1 && (
            <div class="border-t border-base-300 p-2">
              <Pagination
                page={conversationPage}
                totalPages={conversationPages}
                onPageChange={setPage}
              />
            </div>
          )}
        </aside>

        {/* ── Thread panel ──────────────────────────────────────────────── */}
        <section
          class={`flex-1 min-w-0 bg-base-100 border border-base-300 rounded-box min-h-0 ${
            showThread ? 'block' : 'hidden lg:block'
          }`}
          data-testid="sms-thread-panel"
        >
          {!threadConversation && !selectedConversationId ? (
            <EmptyState testId="sms-empty-thread">
              {isDemo
                ? 'Select a sample conversation from the rail to view it. Sending is disabled in the demo account.'
                : 'Select a conversation from the rail, or use Batch Text to start a new one.'}
            </EmptyState>
          ) : (
            <SmsThread
              conversation={threadConversation}
              messages={messages}
              isLoading={messagesLoading}
              sending={sending}
              error={messagesError}
              onSend={sendMessage}
              onReconsent={isDemo ? undefined : onReconsent}
              composerDisabledReason={
                isDemo
                  ? 'Sending text messages is disabled in the demo account. You can still read sample conversations.'
                  : null
              }
              onOpenContact={onOpenContact}
              onBack={closeThread}
              assignableOperators={operators}
              onAssignConversation={
                assignConversation && threadConversation?.id
                  ? (operatorId) => assignConversation(threadConversation.id, operatorId)
                  : undefined
              }
            />
          )}
        </section>
      </div>

      {!isDemo && (
        <SmsBatchComposer
          open={batchComposer.isOpen}
          onClose={batchComposer.close}
          busy={batchSending}
          onSend={sendBatch}
        />
      )}
    </div>
  );
}
