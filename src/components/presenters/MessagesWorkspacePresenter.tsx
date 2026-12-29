/**
 * frontend/src/components/presenters/MessagesWorkspacePresenter.tsx
 *
 * Phase 2E three-pane Messages workspace UI: operational views/search/filter
 * sidebar, attribution-rich thread with drafts/templates/media/notes/retry,
 * and collapsible relationship/response context panel. Pure presentation over
 * useMessagesWorkspace; all mutations arrive through the hook prop-bag.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Link } from 'wouter-preact';
import type {
  SmsMessage,
  SmsResponseState,
  SmsWorkspaceConversation,
  SmsWorkspaceView,
} from '../../api/client';
import type { UseMessagesWorkspaceResult } from '../../hooks/useMessagesWorkspace';
import { CallButton } from '../common/CallButton';
import { SmsBatchComposer } from '../common/SmsBatchComposer';
import { SmsMessageMedia } from '../common/SmsMessageMedia';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  LoadingBlock,
  Pagination,
  TextArea,
} from '../ui';
import { formatDateTimeShort, formatTime } from '../../lib/format';
import {
  DISMISS_REASON_LABELS,
  deliveryLabel,
  PRIMARY_MESSAGES_VIEWS,
  RESPONSE_STATE_LABELS,
  responseBadgeVariant,
  SCHEDULE_TYPE_LABELS,
  SECONDARY_MESSAGES_VIEWS,
} from '../../lib/messages';
import {
  SMS_BODY_MAX,
  SMS_MEDIA_ACCEPT,
  SMS_MEDIA_ALLOWED_TYPES,
  SMS_MEDIA_MAX_ATTACHMENTS,
  SMS_MEDIA_MAX_BYTES,
} from '../../lib/smsLimits';
import { smsInitials, smsKindMeta } from '../../lib/smsMeta';
import { smsTemplatesForAudience, type SmsTemplateSource } from '../../lib/smsTemplates';
import { MessagesActionModals, type MessagesModal } from './MessagesActionModals';
import { isAdmin } from '../../lib/auth';

function ResponseBadge({ conversation }: { conversation: SmsWorkspaceConversation }) {
  const state = (conversation.response_state || 'none') as SmsResponseState;
  if (state === 'none') return null;
  return (
    <Badge variant={responseBadgeVariant(state)} size="xs">
      {RESPONSE_STATE_LABELS[state]}
    </Badge>
  );
}

function SectionTitle({ children }: { children: ComponentChildren }) {
  return (
    <h3 class="text-[11px] font-semibold uppercase tracking-wide text-base-content/50 mb-1.5">
      {children}
    </h3>
  );
}

function ConversationRow({
  conversation,
  selected,
  onSelect,
}: {
  conversation: SmsWorkspaceConversation;
  selected: boolean;
  onSelect: () => void;
}) {
  const meta = smsKindMeta(conversation.entity_kind);
  const isClosed = conversation.status === 'closed' || conversation.is_restricted;
  return (
    <div
      role="button"
      tabIndex={0}
      class={`w-full text-left rounded-box px-2 py-2 flex items-start gap-2 transition-colors cursor-pointer border ${
        selected ? 'bg-primary/10 border-primary/40' : 'hover:bg-base-200 border-transparent'
      }`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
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
          <span class="font-semibold text-sm truncate max-w-[11rem]">
            {conversation.contact_name || conversation.contact_phone}
          </span>
          <Badge variant={meta.badgeVariant} size="xs">
            {meta.icon} {meta.label}
          </Badge>
          {conversation.is_unknown && (
            <Badge variant="outline" size="xs">Unknown</Badge>
          )}
          {isClosed && (
            <span
              class="w-2 h-2 rounded-full bg-error inline-block flex-shrink-0"
              title={conversation.is_restricted ? 'Restricted / Do Not Contact' : 'Opted out'}
              data-testid="dnc-dot"
            />
          )}
        </div>
        <p class="text-xs text-base-content/60 truncate">
          {conversation.last_message_body || 'No messages yet'}
        </p>
        <div class="flex items-center gap-1.5 flex-wrap mt-1">
          <ResponseBadge conversation={conversation} />
          {conversation.is_overdue && (
            <Badge variant="error" size="xs">Overdue</Badge>
          )}
          {conversation.is_scheduled && !conversation.is_overdue && (
            <Badge variant="info" size="xs">
              {conversation.next_commitment_type
                ? SCHEDULE_TYPE_LABELS[conversation.next_commitment_type as keyof typeof SCHEDULE_TYPE_LABELS] || 'Scheduled'
                : 'Scheduled'}
            </Badge>
          )}
          {conversation.unread_count > 0 && (
            <Badge variant="primary" size="xs" testId={`unread-${conversation.id}`}>
              {conversation.unread_count} unread
            </Badge>
          )}
        </div>
        <div class="flex items-center justify-between gap-2 mt-1">
          <span class="text-[10px] text-base-content/45 truncate">
            {conversation.last_message_at ? formatDateTimeShort(conversation.last_message_at) : ''}
          </span>
          <span
            class={`text-[10px] truncate max-w-[10rem] ${conversation.assigned_operator_name ? 'text-base-content/60' : 'text-base-content/40 italic'}`}
            title={
              conversation.assignment_source === 'conversation'
                ? 'Conversation assignee (explicit)'
                : conversation.assignment_source === 'relationship'
                  ? 'Relationship owner / assigned representative'
                  : 'Unassigned shared queue'
            }
          >
            {conversation.assigned_operator_name
              ? `${conversation.assignment_source === 'conversation' ? 'Assigned' : 'Owner'}: ${conversation.assigned_operator_name}`
              : 'Unassigned'}
          </span>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  canRetry,
  retrying,
  onRetry,
}: {
  message: SmsMessage;
  canRetry: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const outbound = message.direction === 'outbound';
  const failed = message.status === 'failed' || message.status === 'undelivered' || message.provider_status === 'failed' || message.provider_status === 'undelivered';
  const delivery = deliveryLabel(message.status, message.provider_status);
  const origin = message.origin || (message.is_batch ? 'batch' : outbound ? 'manual' : 'inbound');
  const isAutomated = origin === 'automated' || origin === 'system';
  const isBatch = origin === 'batch' || message.is_batch;
  return (
    <div
      class={`flex ${outbound ? 'justify-end' : 'justify-start'}`}
      data-testid={`sms-bubble-${message.direction}`}
    >
      <div
        class={`max-w-[82%] sm:max-w-[72%] rounded-box px-3 py-2 border ${
          outbound
            ? failed
              ? 'bg-error/10 border-error/50 text-base-content'
              : 'bg-primary text-primary-content border-primary'
            : 'bg-base-100 border-base-300 text-base-content'
        }`}
      >
        <SmsMessageMedia message={message} />
        {message.body && (
          <p class="text-sm whitespace-pre-wrap break-words">
            {message.body}
          </p>
        )}
        <div
          class={`text-[11px] mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${
            outbound && !failed ? 'text-primary-content/75' : 'text-base-content/55'
          }`}
          data-testid={`sms-bubble-meta-${message.id}`}
        >
          {outbound ? (
            <span class="font-medium">
              {isAutomated ? 'Automated' : `Sent by ${message.operator_name || message.operator_id || 'Unknown employee'}`}
            </span>
          ) : (
            <span>Received</span>
          )}
          {isBatch && <span class="badge badge-xs badge-ghost">Campaign</span>}
          {isAutomated && <span class="badge badge-xs badge-outline">Automated</span>}
          <span>{formatTime(message.created_at)}</span>
          {outbound && (
            <span
              class={`font-medium ${failed ? 'text-error' : ''}`}
              data-testid={`delivery-${message.id}`}
            >
              {failed ? `Delivery: ${delivery}` : delivery}
            </span>
          )}
          {outbound && message.company_number && (
            <span title="Company sending number">via {message.company_number}</span>
          )}
          {!outbound && message.to_phone && (
            <span title="Company receiving number">to {message.to_phone}</span>
          )}
        </div>
        {failed && message.error_code && (
          <p class="text-[11px] mt-0.5 text-error/80">Reason: {message.error_code}</p>
        )}
        {outbound && failed && canRetry && (
          <div class="mt-1.5">
            <Button
              variant="error"
              outline
              size="xs"
              onClick={onRetry}
              loading={retrying}
              testId={`retry-message-${message.id}`}
            >
              Retry as new message
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function ThreadComposer({
  workspace,
  draftKey,
  conversation,
  contextPhones,
  disabledReason,
  defaultContactPhone,
  preferredFrom,
  isClosed,
  isDemo,
}: {
  workspace: UseMessagesWorkspaceResult;
  draftKey: string;
  conversation: SmsWorkspaceConversation | null;
  contextPhones: Array<{ label: string; phone: string }>;
  disabledReason: string | null;
  defaultContactPhone: string;
  preferredFrom: string | null;
  isClosed: boolean;
  isDemo: boolean;
}) {
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draft = workspace.getDraft(draftKey);
  const templates = smsTemplatesForAudience(conversation?.entity_kind ?? null);
  const disabled = !!disabledReason || workspace.sending || isDemo;
  const hasContent = draft.body.trim().length > 0 || draft.files.length > 0;
  const selectedPhone = draft.contactPhone || defaultContactPhone;

  const pickFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const next = [...draft.files];
    for (const file of Array.from(list)) {
      if (!(SMS_MEDIA_ALLOWED_TYPES as readonly string[]).includes(file.type)) continue;
      if (file.size > SMS_MEDIA_MAX_BYTES) continue;
      if (next.length >= SMS_MEDIA_MAX_ATTACHMENTS) break;
      next.push(file);
    }
    workspace.updateDraft(draftKey, { files: next });
  };

  const sendReply = () => {
    if (disabled || !hasContent) return;
    void workspace.sendMessage(draftKey, draft.body, draft.files);
  };

  const saveNote = async () => {
    if (!noteDraft.trim() || noteBusy || !conversation) return;
    setNoteBusy(true);
    try {
      await workspace.addNote(noteDraft.trim());
      setNoteDraft('');
    } catch {
      // hook error displayed at workspace top
    } finally {
      setNoteBusy(false);
    }
  };

  if (mode === 'note') {
    return (
      <div class="border-t border-base-300 bg-warning/5 px-3 py-3 flex-shrink-0" data-testid="messages-note-composer">
        <div class="flex items-center justify-between gap-2 mb-2">
          <div class="flex items-center gap-2">
            <div role="tablist" class="tabs tabs-boxed tabs-xs">
              <button type="button" role="tab" class="tab" onClick={() => setMode('reply')}>Customer reply</button>
              <button type="button" role="tab" class="tab tab-active">Internal note</button>
            </div>
            <Badge variant="warning" size="xs">Not sent to contact</Badge>
          </div>
        </div>
        <div class="flex items-end gap-2">
          <TextArea
            rows={2}
            value={noteDraft}
            placeholder="Internal note for your team (never sent by SMS)…"
            onInput={(e: any) => setNoteDraft(e.currentTarget.value)}
            className="textarea-sm bg-base-100"
            data-testid="messages-note-input"
          />
          <Button
            variant="warning"
            disabled={!conversation || !noteDraft.trim() || noteBusy}
            loading={noteBusy}
            onClick={() => void saveNote()}
            data-testid="messages-note-save"
          >
            Save note
          </Button>
        </div>
      </div>
    );
  }

  if (disabledReason) {
    return (
      <div class="border-t border-base-300 px-3 py-3 flex-shrink-0">
        <Alert variant="warning" className="text-sm" testId="messages-composer-disabled">{disabledReason}</Alert>
        {conversation && (
          <Button variant="ghost" size="xs" className="mt-2" onClick={() => setMode('note')} data-testid="messages-note-tab">
            Add internal note instead
          </Button>
        )}
      </div>
    );
  }

  if (isClosed && conversation) {
    return (
      <div class="border-t border-base-300 px-3 py-3 flex-shrink-0 flex flex-col gap-2">
        <Alert variant="error" className="text-sm" testId="dnc-alert">
          This conversation is restricted / opted out. Texting and calling are blocked; inbound history is preserved.
        </Alert>
        <div class="flex flex-wrap gap-2">
          {!isDemo && (
            <Button variant="primary" size="sm" onClick={() => void workspace.sendReconsent()} loading={workspace.sending} data-testid="reconsent-button">
              Send START re-consent
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setMode('note')} data-testid="messages-note-tab">Add internal note</Button>
        </div>
      </div>
    );
  }

  return (
    <div class="border-t border-base-300 px-3 py-3 flex-shrink-0 bg-base-100" data-testid="messages-composer-wrap">
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <div role="tablist" class="tabs tabs-boxed tabs-xs">
          <button type="button" role="tab" class="tab tab-active">Customer reply</button>
          <button type="button" role="tab" class="tab" onClick={() => setMode('note')} data-testid="messages-note-tab">
            Internal note
          </button>
        </div>
        <span class="text-[11px] text-base-content/55 ml-auto">
          To: <strong class="text-base-content/80">{selectedPhone || 'contact phone'}</strong>
          {' · '}From: <strong class="text-base-content/80">{preferredFrom || 'Company Messaging Service'}</strong>
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <select
          class="select select-bordered select-xs max-w-[13rem]"
          aria-label="Contact number to text"
          value={draft.contactPhone || defaultContactPhone}
          onChange={(e: any) => workspace.updateDraft(draftKey, { contactPhone: e.currentTarget.value })}
          data-testid="messages-to-phone-select"
        >
          {(contextPhones.length > 0 ? contextPhones : [{ label: 'Primary', phone: defaultContactPhone }])
            .filter((p) => p.phone)
            .map((entry) => (
              <option key={`${entry.label}-${entry.phone}`} value={entry.phone}>
                {entry.label}: {entry.phone}
              </option>
            ))}
        </select>
        <select
          class="select select-bordered select-xs max-w-[13rem]"
          aria-label="Insert campaign template"
          value=""
          onChange={(e: any) => {
            const source = templates.find((t) => t.key === e.currentTarget.value) as SmsTemplateSource | undefined;
            if (source) workspace.updateDraft(draftKey, { body: source.body });
            e.currentTarget.value = '';
          }}
          data-testid="template-picker"
        >
          <option value="">Insert template…</option>
          {templates.map((t) => (
            <option key={t.key} value={t.key}>{t.label}</option>
          ))}
        </select>
        <span class="text-[11px] text-base-content/50 ml-auto tabular-nums">
          {draft.body.length}/{SMS_BODY_MAX}
        </span>
      </div>
      {draft.files.length > 0 && (
        <div class="flex flex-wrap gap-1 mb-2" data-testid="sms-attachment-chips">
          {draft.files.map((file, i) => (
            <span key={`${file.name}-${i}`} class="badge badge-ghost gap-1 max-w-[12rem]">
              <span class="truncate">{file.name}</span>
              <button
                type="button"
                class="cursor-pointer"
                aria-label={`Remove ${file.name}`}
                onClick={() => workspace.updateDraft(draftKey, { files: draft.files.filter((_, idx) => idx !== i) })}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <div class="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept={SMS_MEDIA_ACCEPT}
          multiple
          class="hidden"
          data-testid="sms-file-input"
          onChange={(e: any) => {
            pickFiles(e.currentTarget.files);
            e.currentTarget.value = '';
          }}
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || draft.files.length >= SMS_MEDIA_MAX_ATTACHMENTS}
          title="Attach image"
          data-testid="sms-attach-button"
        >
          Attach
        </Button>
        <TextArea
          rows={2}
          value={draft.body}
          maxLength={SMS_BODY_MAX}
          placeholder="Reply to contact…"
          onInput={(e: any) => workspace.updateDraft(draftKey, { body: e.currentTarget.value })}
          onKeyDown={(e: any) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendReply();
            }
          }}
          className="textarea-sm"
          data-testid="sms-composer"
        />
        <Button
          variant="primary"
          disabled={!hasContent || workspace.sending}
          loading={workspace.sending}
          onClick={sendReply}
          data-testid="send-button"
        >
          Send
        </Button>
      </div>
    </div>
  );
}

function ThreadPanel({
  workspace,
  pendingKey,
  isDemo,
  onOpenContext,
  onModal,
}: {
  workspace: UseMessagesWorkspaceResult;
  pendingKey: string;
  isDemo: boolean;
  onOpenContext: () => void;
  onModal: (modal: MessagesModal) => void;
}) {
  const conversation = workspace.selectedConversation;
  const pending = workspace.pendingContact;
  const showDraft = !conversation && !!pending;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const wasNearBottomRef = useRef(true);
  const lastConversationRef = useRef<string | null>(null);
  const lastMessageCountRef = useRef(0);

  useEffect(() => {
    const convId = conversation?.id || (pending ? pendingKey : null);
    if (lastConversationRef.current !== convId) {
      lastConversationRef.current = convId;
      lastMessageCountRef.current = workspace.messages.length;
      wasNearBottomRef.current = true;
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      return;
    }
    if (workspace.messages.length > lastMessageCountRef.current) {
      lastMessageCountRef.current = workspace.messages.length;
      // Only auto-scroll when the employee is already reading the latest
      // messages; scrolling earlier history must never be interrupted by poll.
      if (wasNearBottomRef.current) {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      }
    } else {
      lastMessageCountRef.current = workspace.messages.length;
    }
  }, [conversation?.id, pending, pendingKey, workspace.messages.length]);

  if (!conversation && !pending) {
    return (
      <section class="flex-1 min-w-0 bg-base-100 border border-base-300 rounded-box min-h-0 hidden lg:flex items-center justify-center p-6" data-testid="messages-empty-thread">
        <EmptyState testId="messages-empty-thread-state">
          Select a conversation from the list, or use Batch Text to start outreach.
        </EmptyState>
      </section>
    );
  }

  const meta = smsKindMeta(conversation?.entity_kind ?? pending?.kind ?? 'unknown');
  const phone = conversation?.preferred_reply_phone || conversation?.contact_phone || pending?.phone || '';
  const name = conversation?.contact_name || pending?.name || phone || 'New conversation';
  const permissions = workspace.context?.permissions;
  const canReply = showDraft ? true : (permissions?.can_reply ?? false);
  const restricted = conversation?.is_restricted || conversation?.status === 'closed';
  const isUnknown = (conversation?.is_unknown || conversation?.entity_kind === 'unknown') && !showDraft;
  const disabledReason = isDemo
    ? 'Sending text messages is disabled in the demo account. You can still read conversations.'
    : isUnknown
      ? 'Associate this unknown sender with a contact before replying. Use the context panel to create or associate a contact.'
      : !canReply
        ? `This conversation is assigned to ${conversation?.assigned_operator_name || 'another employee'}. A manager or administrator can reply as coverage or transfer it.`
        : null;
  const draftKey = showDraft ? pendingKey : conversation!.id;
  const contextPhones = workspace.context?.contact?.phones?.length
    ? workspace.context.contact.phones
    : [{ label: 'Primary', phone }];
  const canRetry = !isDemo && canReply && !restricted && !isUnknown;

  return (
    <section class="flex-1 min-w-0 bg-base-100 border border-base-300 rounded-box min-h-0 flex flex-col" data-testid="sms-thread-panel">
      <div class="px-2 sm:px-3 py-2.5 border-b border-base-300 flex-shrink-0">
        <div class="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            class="btn btn-ghost btn-sm btn-square lg:hidden"
            aria-label="Back to conversations"
            data-testid="sms-thread-back"
            onClick={workspace.closeThread}
          >
            ←
          </button>
          <div class="avatar placeholder flex-shrink-0">
            <div class="bg-neutral text-neutral-content rounded-full w-9">
              <span class="text-xs font-semibold">{smsInitials(conversation || { contact_name: name, contact_phone: phone } as any)}</span>
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <h2 class="font-bold text-base truncate max-w-[18rem]" data-testid="thread-contact-name">{name}</h2>
              <Badge variant={meta.badgeVariant} size="xs">{meta.icon} {meta.label}</Badge>
              {!showDraft && <ResponseBadge conversation={conversation!} />}
              {conversation?.is_overdue && <Badge variant="error" size="xs">Overdue</Badge>}
              {restricted && <Badge variant="error" size="xs">Restricted</Badge>}
              {isUnknown && <Badge variant="outline" size="xs">Unknown sender</Badge>}
            </div>
            <div class="text-xs text-base-content/60 flex flex-wrap gap-x-2 gap-y-0.5">
              <span data-testid="thread-contact-phone">{phone || 'No phone'}</span>
              {conversation?.due_at && conversation.response_state === 'needs_response' && (
                <span class={conversation.is_overdue ? 'text-error font-semibold' : ''}>
                  Due {formatDateTimeShort(conversation.due_at)}
                </span>
              )}
              {conversation?.assigned_operator_name && (
                <span data-testid="thread-assignee">
                  Assignee: {conversation.assigned_operator_name}
                  {conversation.assignment_source === 'relationship' ? ' (relationship owner)' : conversation.assignment_source === 'unassigned' ? ' (shared queue)' : ''}
                </span>
              )}
              {conversation?.relationship_owner_name && conversation.relationship_owner_name !== conversation.assigned_operator_name && (
                <span data-testid="thread-relationship-owner">Relationship owner: {conversation.relationship_owner_name}</span>
              )}
              {!conversation && pending && <span>New conversation — first send creates the thread</span>}
            </div>
          </div>
          <div class="flex items-center gap-1 flex-wrap">
            {phone && !isDemo && !restricted && (
              <CallButton
                phoneNumber={phone}
                label="Call"
                size="sm"
                metadata={{ source: 'messages', conversation_id: conversation?.id }}
              />
            )}
            {conversation?.entity_id && conversation.entity_kind !== 'unknown' && (
              <Button variant="ghost" size="sm" onClick={() => workspace.openContact(conversation)} data-testid="messages-open-contact">
                Open Contact
              </Button>
            )}
            {conversation && (
              <Link href="/calls" class="btn btn-ghost btn-sm">Calls history</Link>
            )}
            {conversation && !isDemo && !restricted && conversation.response_state === 'needs_response' && (
              <Button variant="primary" size="sm" onClick={() => onModal({ type: 'resolve' })} data-testid="messages-mark-addressed">
                Mark addressed
              </Button>
            )}
            {conversation && !isDemo && !restricted && (
              <Button variant="secondary" size="sm" onClick={() => onModal({ type: 'schedule' })} data-testid="messages-schedule-button">
                Schedule
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onOpenContext} data-testid="messages-context-toggle">
              Context
            </Button>
          </div>
        </div>
        {conversation && (conversation.response_state === 'awaiting_reply' || conversation.response_state === 'resolved' || conversation.response_state === 'dismissed') && !isDemo && (
          <div class="flex flex-wrap items-center gap-2 mt-2 text-xs">
            <span class="text-base-content/60">
              {conversation.response_state === 'awaiting_reply'
                ? 'Addressed by reply — waiting on the customer. No further action is required unless they reply.'
                : conversation.response_state === 'resolved'
                  ? 'Communication work resolved.'
                  : `Dismissed${conversation.dismissal_reason ? `: ${DISMISS_REASON_LABELS[conversation.dismissal_reason] || conversation.dismissal_reason}` : ''}.`}
            </span>
            <Button variant="ghost" size="xs" onClick={() => void workspace.reopenObligation()} loading={workspace.actionBusy} data-testid="messages-reopen-button">
              Reopen
            </Button>
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        class="flex-1 overflow-y-auto px-3 py-4 space-y-2.5 bg-base-200/40"
        data-testid="sms-messages"
        onScroll={(e: any) => {
          const el = e.currentTarget as HTMLDivElement;
          wasNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        }}
      >
        {workspace.messagesError && (
          <Alert variant="error" className="text-sm mb-2">{workspace.messagesError}</Alert>
        )}
        {workspace.messagesLoading && workspace.messages.length === 0 ? (
          <LoadingBlock testId="sms-messages-loading" />
        ) : workspace.messages.length === 0 ? (
          <p class="text-center text-sm text-base-content/50 py-8 italic" data-testid="messages-thread-empty">
            {showDraft ? 'No messages yet — send the first text below.' : 'No messages in this conversation yet.'}
          </p>
        ) : (
          workspace.messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              canRetry={
                canRetry &&
                !workspace.messages.some((other) => other.retry_of_message_id === message.id)
              }
              retrying={workspace.sending}
              onRetry={() => void workspace.retryMessage(message.id)}
            />
          ))
        )}
      </div>

      <ThreadComposer
        workspace={workspace}
        draftKey={draftKey}
        conversation={conversation}
        contextPhones={contextPhones}
        disabledReason={disabledReason}
        defaultContactPhone={phone}
        preferredFrom={conversation?.preferred_from_number || null}
        isClosed={!!restricted}
        isDemo={isDemo}
      />
    </section>
  );
}

function ContextPanel({
  workspace,
  open,
  onClose,
  onModal,
  isDemo,
}: {
  workspace: UseMessagesWorkspaceResult;
  open: boolean;
  onClose: () => void;
  onModal: (modal: MessagesModal) => void;
  isDemo: boolean;
}) {
  const conversation = workspace.selectedConversation;
  const context = workspace.context;
  if (!open || !conversation) return null;
  const permissions = context?.permissions;
  const contact = context?.contact;
  const restricted = conversation.is_restricted || conversation.status === 'closed';
  const canManageIdentity = permissions?.can_manage_identity ?? false;
  const assignable = workspace.operators;
  const currentAssignee = conversation.assigned_operator_id || '';

  return (
    <aside
      class="flex flex-col bg-base-100 border border-base-300 rounded-box min-h-0 w-[min(22rem,92vw)] xl:w-[20rem] 2xl:w-[22rem] shrink-0 fixed xl:static right-2 top-16 bottom-2 xl:top-auto xl:bottom-auto xl:right-auto z-40 shadow-xl xl:shadow-none"
      data-testid="messages-context-panel"
    >
      <div class="px-3 py-2 border-b border-base-300 flex items-center justify-between gap-2 flex-shrink-0">
        <h3 class="font-semibold text-sm">Conversation context</h3>
        <button type="button" class="btn btn-ghost btn-xs" onClick={onClose} data-testid="messages-context-close">Close</button>
      </div>
      <div class="flex-1 overflow-y-auto p-3 space-y-4">
        {workspace.contextLoading && !context ? (
          <LoadingBlock testId="messages-context-loading" />
        ) : (
          <>
            <section>
              <SectionTitle>Contact &amp; relationship</SectionTitle>
              <div class="rounded-box bg-base-200/50 p-2.5 text-sm space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-semibold">{contact?.name || conversation.contact_name || conversation.contact_phone}</span>
                  <Badge variant="outline" size="xs">{contact?.type || conversation.entity_kind}</Badge>
                  {restricted && <Badge variant="error" size="xs">Restricted</Badge>}
                </div>
                <div class="text-xs text-base-content/65">{contact?.phone || conversation.contact_phone}</div>
                {(contact?.phones || []).length > 1 && (
                  <div class="text-xs text-base-content/55">
                    Saved numbers: {(contact?.phones || []).map((p: any) => p.phone).join(', ')}
                  </div>
                )}
                {contact?.relationship_status && (
                  <div class="text-xs">Status: {String(contact.relationship_status)}</div>
                )}
                <div class="text-xs" data-testid="context-relationship-owner">
                  Relationship owner / assigned rep:{' '}
                  <strong>{contact?.owner_name || conversation.relationship_owner_name || 'Unassigned'}</strong>
                </div>
                {contact?.property_address && (
                  <div class="text-xs">Property: {String(contact.property_address)}</div>
                )}
                {contact?.opportunity_summary && (
                  <div class="text-xs text-base-content/70">{String(contact.opportunity_summary)}</div>
                )}
                {contact?.brokerage && <div class="text-xs">Brokerage: {String(contact.brokerage)}</div>}
                {contact?.company_name && <div class="text-xs">Company: {String(contact.company_name)}</div>}
                {contact?.qualification_status && <div class="text-xs">Qualification: {String(contact.qualification_status)}</div>}
              </div>
            </section>

            <section>
              <SectionTitle>Conversation responsibility</SectionTitle>
              <div class="rounded-box bg-base-200/50 p-2.5 text-sm space-y-2">
                <div class="text-xs" data-testid="context-conversation-assignee">
                  Conversation assignee:{' '}
                  <strong>{conversation.assigned_operator_name || 'Shared unassigned queue'}</strong>
                  {conversation.assignment_source === 'relationship' && ' (relationship fallback)'}
                  {conversation.assignment_source === 'conversation' && ' (explicit)'}
                </div>
                {permissions?.can_assign ? (
                  <select
                    class="select select-bordered select-xs w-full"
                    value=""
                    aria-label="Assign conversation"
                    onChange={(e: any) => {
                      const value = e.currentTarget.value;
                      if (value === '__clear__') void workspace.assignConversation(null);
                      else if (value) void workspace.assignConversation(value);
                      e.currentTarget.value = '';
                    }}
                    data-testid="messages-assign-select"
                  >
                    <option value="">Assign conversation…</option>
                    {assignable.map((op) => (
                      <option key={op.id} value={op.id}>{op.display_name || op.username}</option>
                    ))}
                    {conversation.assignment_source === 'conversation' && (
                      <option value="__clear__">Release explicit assignment</option>
                    )}
                  </select>
                ) : (
                  <p class="text-[11px] text-base-content/55">
                    Employees can reply to their own or unassigned conversations. A manager/admin can assign or provide coverage.
                  </p>
                )}
                {currentAssignee && (
                  <div class="text-[11px] text-base-content/50">Explicitly assigned ID: {currentAssignee}</div>
                )}
              </div>
            </section>

            <section>
              <SectionTitle>Response obligation</SectionTitle>
              <div class="rounded-box bg-base-200/50 p-2.5 text-sm space-y-1.5">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <ResponseBadge conversation={conversation} />
                  {conversation.is_overdue && <Badge variant="error" size="xs">Overdue</Badge>}
                  {conversation.is_scheduled && <Badge variant="info" size="xs">Scheduled</Badge>}
                </div>
                {conversation.cycle_started_at && (
                  <div class="text-xs">Cycle started: {formatDateTimeShort(conversation.cycle_started_at)}</div>
                )}
                {conversation.due_at && (
                  <div class={`text-xs ${conversation.is_overdue ? 'text-error font-semibold' : ''}`}>
                    Response due: {formatDateTimeShort(conversation.due_at)}
                  </div>
                )}
                {conversation.first_addressed_at && (
                  <div class="text-xs">Addressed: {formatDateTimeShort(conversation.first_addressed_at)}</div>
                )}
                {conversation.next_commitment_at && (
                  <div class="text-xs">
                    Next {SCHEDULE_TYPE_LABELS[conversation.next_commitment_type as keyof typeof SCHEDULE_TYPE_LABELS] || 'commitment'}:{' '}
                    {formatDateTimeShort(conversation.next_commitment_at)}
                  </div>
                )}
                {conversation.overdue_commitment_at && (
                  <div class="text-xs text-error font-semibold">
                    Commitment overdue since {formatDateTimeShort(conversation.overdue_commitment_at)}
                  </div>
                )}
                {!isDemo && !restricted && (
                  <div class="flex flex-wrap gap-1.5 pt-1">
                    {conversation.response_state === 'needs_response' && (
                      <>
                        <Button variant="primary" size="xs" onClick={() => onModal({ type: 'resolve' })}>Mark addressed</Button>
                        <Button variant="ghost" size="xs" onClick={() => onModal({ type: 'dismiss' })} data-testid="messages-dismiss-button">Dismiss</Button>
                      </>
                    )}
                    <Button variant="ghost" size="xs" onClick={() => onModal({ type: 'schedule' })}>Schedule</Button>
                    {conversation.entity_kind !== 'unknown' && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => void workspace.logMeaningful()}
                        loading={workspace.actionBusy}
                        data-testid="messages-log-meaningful"
                      >
                        Log meaningful conversation
                      </Button>
                    )}
                    {['resolved', 'dismissed'].includes(conversation.response_state) && (
                      <Button variant="ghost" size="xs" onClick={() => void workspace.reopenObligation()}>Reopen</Button>
                    )}
                  </div>
                )}
              </div>
            </section>

            {(context?.commitments?.length ?? 0) > 0 && (
              <section>
                <SectionTitle>Upcoming &amp; past commitments</SectionTitle>
                <div class="space-y-1.5">
                  {context!.commitments.slice(0, 8).map((item: any) => {
                    const overdue = !!item.is_overdue || item.status === 'overdue';
                    return (
                      <div key={item.id} class="rounded-box bg-base-200/50 p-2 text-xs">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <Badge variant={overdue ? 'error' : item.status === 'completed' ? 'success' : 'info'} size="xs">
                            {SCHEDULE_TYPE_LABELS[item.commitment_type as keyof typeof SCHEDULE_TYPE_LABELS] || item.commitment_type}
                          </Badge>
                          <span class={overdue ? 'text-error font-semibold' : ''}>
                            {formatDateTimeShort(item.scheduled_for)}
                          </span>
                          <span class="text-base-content/50">{item.status}</span>
                        </div>
                        {item.notes && <p class="mt-1 text-base-content/65">{item.notes}</p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {(context?.recent_calls?.length ?? 0) > 0 && (
              <section>
                <SectionTitle>Recent calls</SectionTitle>
                <div class="space-y-1.5">
                  {context!.recent_calls.slice(0, 5).map((call: any) => {
                    const callConnected = Boolean(call.answered_at) || Number(call.duration || 0) > 0 || Boolean(call.meaningful_interaction);
                    const canResolveWithCall = callConnected && conversation.response_state === 'needs_response' && !restricted && !isDemo;
                    return (
                      <div key={call.id} class="rounded-box bg-base-200/50 p-2 text-xs space-y-1">
                        <div class="flex items-center justify-between gap-2">
                          <span>{call.direction === 'inbound' ? 'Inbound' : 'Outbound'} · {call.disposition || call.provider_status || 'Call'}</span>
                          <span class="text-base-content/50">{call.created_at ? formatDateTimeShort(call.created_at) : ''}</span>
                        </div>
                        {canResolveWithCall && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => onModal({
                              type: 'resolve',
                              evidence: {
                                source_type: 'call_log',
                                source_id: call.id,
                                label: `${call.direction === 'inbound' ? 'Inbound' : 'Outbound'} call · ${formatDateTimeShort(call.created_at)}`,
                              },
                              defaultReason: 'phone_call',
                              defaultChannel: 'call',
                            })}
                            data-testid={`resolve-with-call-${call.id}`}
                          >
                            Resolve text with this call
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section>
              <SectionTitle>Internal notes (never sent)</SectionTitle>
              <div class="space-y-1.5" data-testid="messages-context-notes">
                {(context?.notes?.length ?? 0) === 0 ? (
                  <p class="text-xs text-base-content/45 italic">No internal notes yet.</p>
                ) : (
                  context!.notes.slice(0, 10).map((note: any) => (
                    <div key={note.id} class="rounded-box border border-warning/30 bg-warning/5 p-2 text-xs">
                      <div class="flex items-center justify-between gap-2 text-[10px] text-base-content/50">
                        <span>{note.author_name || 'Team'}</span>
                        <span>{note.created_at ? formatDateTimeShort(note.created_at) : ''}</span>
                      </div>
                      <p class="mt-1 whitespace-pre-wrap">{note.body}</p>
                    </div>
                  ))
                )}
              </div>
            </section>

            {!isDemo && (
              <section>
                <SectionTitle>Sender &amp; safety actions</SectionTitle>
                <div class="flex flex-wrap gap-1.5">
                  {(conversation.is_unknown || conversation.entity_kind === 'unknown') && (
                    <Button variant="primary" size="xs" onClick={() => onModal({ type: 'associate' })} data-testid="messages-associate-button">
                      Associate / create contact
                    </Button>
                  )}
                  {canManageIdentity && conversation.entity_kind !== 'unknown' && (
                    <Button variant="ghost" size="xs" onClick={() => onModal({ type: 'associate' })}>
                      Change association
                    </Button>
                  )}
                  {canManageIdentity && conversation.entity_kind !== 'unknown' && (
                    <Button variant="ghost" size="xs" onClick={() => void workspace.detachContact('identity_correction')}>
                      Detach contact
                    </Button>
                  )}
                  <Button variant="ghost" size="xs" onClick={() => onModal({ type: 'classify' })} data-testid="messages-classify-button">
                    Classify sender
                  </Button>
                  {!restricted && (
                    <Button variant="error" outline size="xs" onClick={() => onModal({ type: 'dnc' })} data-testid="messages-dnc-button">
                      Apply DNC
                    </Button>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

export interface MessagesWorkspacePresenterProps {
  workspace: UseMessagesWorkspaceResult;
  isDemo?: boolean;
}

export function MessagesWorkspacePresenter({ workspace, isDemo = false }: MessagesWorkspacePresenterProps) {
  const [contextOpen, setContextOpen] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 1280px)').matches;
  });
  const [modal, setModal] = useState<MessagesModal>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const selected = workspace.selectedConversation;
  const hasThread = !!selected || !!workspace.pendingContact || !!workspace.selectedConversationId;
  const secondaryActive = SECONDARY_MESSAGES_VIEWS.find((v) => v.value === workspace.view);
  const quickValue = secondaryActive?.value ?? '';
  const counts = workspace.counts;
  const pendingKey = workspace.pendingContact
    ? `pending:${workspace.pendingContact.kind}:${workspace.pendingContact.entity_id}`
    : 'pending';

  const openContext = () => setContextOpen(true);
  const closeContext = () => setContextOpen(false);

  return (
    <div class="flex flex-col h-[calc(100dvh-8.75rem)] min-h-[28rem] gap-2" data-testid="messages-workspace">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <h1 class="text-xl font-bold">Messages</h1>
          <p class="text-sm text-base-content/60" data-testid="messages-summary-line">
            {counts.badge > 0
              ? `${counts.badge} conversation${counts.badge === 1 ? '' : 's'} ${counts.badge === 1 ? 'needs' : 'need'} attention`
              : 'No conversations need a response'}
            {counts.overdue > 0 ? ` · ${counts.overdue} overdue` : ''}
            {counts.unread_conversations > 0 ? ` · ${counts.unread_conversations} unread` : ''}
          </p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          {isAdmin.value && (
            <Button variant="ghost" size="sm" onClick={() => setModal({ type: 'settings' })} data-testid="messages-settings-button">
              Response deadlines
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={workspace.refreshAll} data-testid="messages-refresh-button">
            Refresh
          </Button>
          {!isDemo && (
            <Button variant="primary" size="sm" onClick={() => setBatchOpen(true)} data-testid="open-batch-button">
              Batch Text
            </Button>
          )}
        </div>
      </div>

      {workspace.error && (
        <Alert variant="error" className="text-sm py-2" role="alert" testId="messages-error">
          <span class="inline-flex items-center gap-2 flex-wrap">
            {workspace.error}
            <button type="button" class="btn btn-ghost btn-xs" onClick={workspace.clearError} aria-label="Dismiss">✕</button>
          </span>
        </Alert>
      )}
      {workspace.notice && (
        <Alert variant="success" className="text-sm py-2" testId="messages-notice">
          <span class="inline-flex items-center gap-2 flex-wrap">
            {workspace.notice}
            <button type="button" class="btn btn-ghost btn-xs" onClick={workspace.clearNotice} aria-label="Dismiss">✕</button>
          </span>
        </Alert>
      )}

      <div class="flex flex-1 min-h-0 gap-2 relative">
        <aside
          class={`w-full lg:w-[21rem] xl:w-[23rem] shrink-0 bg-base-100 border border-base-300 rounded-box flex-col min-h-0 ${
            hasThread ? 'hidden lg:flex' : 'flex'
          }`}
          data-testid="messages-list-pane"
        >
          <div class="p-2 border-b border-base-300 space-y-2 flex-shrink-0">
            <div class="flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Conversation views" data-testid="messages-view-tabs">
              {PRIMARY_MESSAGES_VIEWS.map((option) => {
                const active = workspace.view === option.value;
                const count = Number(counts[option.countKey] || 0);
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    class={`btn btn-xs shrink-0 ${active ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => workspace.setView(option.value)}
                    data-testid={`messages-view-${option.value}`}
                  >
                    {option.label}
                    {count > 0 && (
                      <span class={`badge badge-xs ${active ? 'badge-neutral' : option.value === 'overdue' ? 'badge-error' : 'badge-ghost'}`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <input
              type="search"
              class="input input-bordered input-sm w-full"
              placeholder="Search name, phone, or message…"
              value={workspace.q}
              onInput={(e: any) => workspace.setQ(e.currentTarget.value)}
              aria-label="Search conversations"
              data-testid="messages-search"
            />
            <div class="flex flex-wrap gap-1.5 items-center">
              <select
                class="select select-bordered select-xs max-w-[8.5rem]"
                aria-label="Filter by contact type"
                value={workspace.kindFilter || ''}
                onChange={(e: any) => workspace.setKindFilter(e.currentTarget.value || null)}
                data-testid="messages-kind-filter"
              >
                <option value="">All types</option>
                {workspace.allowedKinds.includes('prospect') && <option value="prospect">Seller prospects</option>}
                {workspace.allowedKinds.includes('agent') && <option value="agent">Agents</option>}
                {workspace.allowedKinds.includes('buyer') && <option value="buyer">Buyers</option>}
              </select>
              <select
                class="select select-bordered select-xs flex-1 min-w-[8rem]"
                aria-label="Quick views and filters"
                value={quickValue}
                onChange={(e: any) => {
                  const next = e.currentTarget.value as SmsWorkspaceView | '';
                  if (next) workspace.setView(next);
                  else if (workspace.view === 'unread' || workspace.view === 'unknown' || workspace.view === 'restricted' || workspace.view === 'resolved' || workspace.view === 'dismissed') {
                    workspace.setView('all');
                  }
                }}
                data-testid="messages-quick-view"
              >
                <option value="">More views…</option>
                {SECONDARY_MESSAGES_VIEWS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({Number(counts[option.countKey] || 0)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div class="flex-1 overflow-y-auto p-2 space-y-1" data-testid="messages-list">
            {workspace.isLoading && workspace.conversations.length === 0 ? (
              <LoadingBlock testId="messages-list-loading" />
            ) : workspace.conversations.length === 0 ? (
              <div class="py-8 text-center text-sm text-base-content/50">
                <p class="italic">No conversations in this view.</p>
                {workspace.onlyUnread && <p class="mt-1 text-xs">Unread filter is active.</p>}
              </div>
            ) : (
              workspace.conversations.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  selected={conversation.id === workspace.selectedConversationId}
                  onSelect={() => workspace.selectConversation(conversation.id)}
                />
              ))
            )}
          </div>
          {workspace.conversationData.pages > 1 && (
            <div class="border-t border-base-300 p-2 flex-shrink-0">
              <Pagination
                page={workspace.conversationData.page}
                totalPages={workspace.conversationData.pages}
                onPageChange={workspace.setPage}
              />
            </div>
          )}
        </aside>

        <div class={`min-w-0 flex-1 flex min-h-0 ${hasThread ? '' : 'hidden lg:flex'}`}>
          <ThreadPanel
            workspace={workspace}
            pendingKey={pendingKey}
            isDemo={isDemo}
            onOpenContext={openContext}
            onModal={setModal}
          />
        </div>

        {contextOpen && selected && (
          <div
            class="fixed inset-0 bg-neutral/40 z-30 xl:hidden"
            onClick={closeContext}
            aria-hidden="true"
          />
        )}
        <ContextPanel
          workspace={workspace}
          open={contextOpen}
          onClose={closeContext}
          onModal={setModal}
          isDemo={isDemo}
        />
      </div>

      {!isDemo && (
        <SmsBatchComposer
          open={batchOpen}
          onClose={() => setBatchOpen(false)}
          busy={workspace.batchSending}
          onSend={workspace.sendBatch}
        />
      )}
      <MessagesActionModals modal={modal} workspace={workspace} onClose={() => setModal(null)} />
      {isDemo && (
        <p class="text-xs text-base-content/50" data-testid="messages-demo-note">
          Demo account: sample conversations are read-only.
        </p>
      )}
    </div>
  );
}
