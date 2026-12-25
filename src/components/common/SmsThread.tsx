/**
 * frontend/src/components/common/SmsThread.tsx
 *
 * Reusable 1:1 SMS thread widget: header (kind badge + icon + identity),
 * the message-bubble scroll area (inbound left, outbound right, kind label
 * on every bubble meta so a scrolled thread never loses source identity),
 * and a composer with a live character countdown + campaign template picker.
 *
 * Used by MessagesPresenter now; designed for embed in page drawers/modals
 * later. Pure UI — all state lives in the owning hook (useSmsThreads).
 *
 * DNC handling: when conversation.status === 'closed' the composer is
 * disabled with an inline Alert plus a "Send START re-consent" quick action
 * that nudges the contact to reply START/YES (the backend allows opt-in
 * keyword nudges through even to closed threads).
 */

import { useRef, useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  LoadingBlock,
  TextArea,
} from '../ui';
import { formatTime } from '../../lib/format';
import {
  SMS_BODY_MAX,
  SMS_MEDIA_ACCEPT,
  SMS_MEDIA_ALLOWED_TYPES,
  SMS_MEDIA_MAX_ATTACHMENTS,
  SMS_MEDIA_MAX_BYTES,
} from '../../lib/smsLimits';
import { smsConversationSecondary, smsInitials, smsKindMeta } from '../../lib/smsMeta';
import { smsTemplatesForAudience, type SmsTemplateSource } from '../../lib/smsTemplates';
import { SmsMessageMedia } from './SmsMessageMedia';
import type { SmsConversation, SmsMessage } from '../../lib/types';
import type { OrgOperator } from '../../api/client';

export const SMS_COMPOSER_MAX = SMS_BODY_MAX;

export interface SmsThreadProps {
  conversation: SmsConversation | null;
  messages: SmsMessage[];
  isLoading?: boolean;
  sending?: boolean;
  error?: string | null;
  onSend: (body: string, files: File[]) => Promise<void>;
  onReconsent?: () => Promise<void>;
  /** When set, the composer is locked with this notice instead of rendering
   *  the input (demo/read-only accounts: outbound SMS disabled). */
  composerDisabledReason?: string | null;
  /** Opens the contact's detail page (prospect/agent); when omitted the
   *  header name renders as plain text. */
  onOpenContact?: (conversation: SmsConversation) => void;
  /** Mobile-only back affordance (the rail and thread are separate panes). */
  onBack?: () => void;
  /** Representatives for conversation responsibility assignment. */
  assignableOperators?: OrgOperator[];
  onAssignConversation?: (operatorId: string | null) => void | Promise<void>;
  className?: string;
}

export function SmsThread({
  conversation,
  messages,
  isLoading = false,
  sending = false,
  error = null,
  onSend,
  onReconsent,
  composerDisabledReason = null,
  onOpenContact,
  onBack,
  assignableOperators = [],
  onAssignConversation,
  className = '',
}: SmsThreadProps) {
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isClosed = conversation?.status === 'closed';
  const kindMeta = smsKindMeta(conversation?.entity_kind ?? 'unknown');
  // Filter the picker to copy written for this thread's recipient kind.
  const templates = smsTemplatesForAudience(conversation?.entity_kind ?? null);
  const disabled = isClosed || sending || !!composerDisabledReason;
  const hasContent = draft.trim().length > 0 || files.length > 0;

  const send = () => {
    const text = draft.trim();
    if (!hasContent || disabled) return;
    const outgoing = files;
    setDraft('');
    setFiles([]);
    setFileError(null);
    void onSend(text, outgoing);
  };

  const pickFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const next = [...files];
    let problem: string | null = null;
    for (const file of Array.from(list)) {
      if (!(SMS_MEDIA_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
        problem = `"${file.name}" is not a supported image (JPEG, PNG, or GIF).`;
        continue;
      }
      if (file.size > SMS_MEDIA_MAX_BYTES) {
        problem = `"${file.name}" is larger than 5 MB.`;
        continue;
      }
      if (next.length >= SMS_MEDIA_MAX_ATTACHMENTS) {
        problem = `Up to ${SMS_MEDIA_MAX_ATTACHMENTS} images per message.`;
        break;
      }
      next.push(file);
    }
    setFiles(next);
    setFileError(problem);
  };

  const removeFile = (index: number) => {
    setFiles((current) => current.filter((_, i) => i !== index));
    setFileError(null);
  };

  const applyTemplate = (source: SmsTemplateSource | null) => {
    if (source) {
      setDraft(source.body);
    }
  };

  return (
    <div class={`flex flex-col h-full min-h-0 ${className}`} data-testid="sms-thread">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      {conversation && (
        <div class="px-2 py-3 sm:px-4 border-b border-base-300 flex items-center gap-2 sm:gap-3 flex-shrink-0">
          {onBack && (
            <button
              type="button"
              class="btn btn-ghost btn-sm btn-square -ml-1 shrink-0 lg:hidden"
              aria-label="Back to conversations"
              data-testid="sms-thread-back"
              onClick={onBack}
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <div class="avatar placeholder">
            <div class="bg-neutral text-neutral-content rounded-full w-10">
              <span class="text-sm font-semibold">{smsInitials(conversation)}</span>
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              {onOpenContact ? (
                <button
                  type="button"
                  class="font-bold truncate text-left link-hover hover:text-primary cursor-pointer"
                  title="Open details"
                  onClick={() => onOpenContact(conversation)}
                  data-testid="thread-open-contact"
                >
                  {conversation.contact_name || conversation.contact_phone}
                </button>
              ) : (
                <span class="font-bold truncate">
                  {conversation.contact_name || conversation.contact_phone}
                </span>
              )}
              <Badge variant={kindMeta.badgeVariant} size="sm">
                {kindMeta.icon} {kindMeta.label}
              </Badge>
              {isClosed && (
                <span
                  class="w-2.5 h-2.5 rounded-full bg-error inline-block"
                  title="Opted out — texting and calling are blocked"
                  data-testid="dnc-dot"
                ></span>
              )}
            </div>
            <p class="text-xs text-base-content/60 truncate">
              {smsConversationSecondary(conversation)}
            </p>
            <div class="flex flex-wrap items-center gap-1.5 mt-1">
              <span
                class={`badge badge-xs ${conversation.assigned_operator_name ? 'badge-ghost' : 'badge-outline text-base-content/40'}`}
                data-testid="thread-owner-indicator"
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
              {conversation.assignment_source === 'conversation' && (
                <span class="text-[10px] text-base-content/40">conversation assignment</span>
              )}
              {conversation.assignment_source === 'relationship' && (
                <span class="text-[10px] text-base-content/40">relationship owner</span>
              )}
              {onAssignConversation && assignableOperators.length > 0 && (
                <select
                  class="select select-bordered select-xs h-6 min-h-0 py-0"
                  value=""
                  aria-label="Assign conversation responsibility"
                  data-testid="conversation-assign-select"
                  onChange={(e: any) => {
                    const value = e.currentTarget.value;
                    if (value === '__clear__') void onAssignConversation(null);
                    else if (value) void onAssignConversation(value);
                    e.currentTarget.value = '';
                  }}
                >
                  <option value="">Assign conversation…</option>
                  {assignableOperators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.display_name || op.username}
                    </option>
                  ))}
                  <option value="__clear__">Unassigned (relationship owner)</option>
                </select>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Messages ───────────────────────────────────────────────────── */}
      <div class="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-base-200/40" data-testid="sms-messages">
        {isLoading ? (
          <LoadingBlock testId="sms-messages-loading" />
        ) : messages.length === 0 ? (
          <p class="text-center text-sm text-base-content/50 py-8 italic">
            {conversation ? 'No messages yet — say hello.' : 'Select a conversation to begin.'}
          </p>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              class={`flex ${message.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}
              data-testid={`sms-bubble-${message.direction}`}
            >
              <div
                class={`max-w-[75%] rounded-box px-3 py-2 ${
                  message.direction === 'outbound'
                    ? 'bg-primary text-primary-content'
                    : 'bg-base-200 border border-base-300'
                }`}
              >
                <SmsMessageMedia message={message} />
                {message.body && (
                  <p
                    class={`text-sm whitespace-pre-wrap break-words ${
                      message.media.length > 0 || message.num_media > 0 ? 'mt-1' : ''
                    }`}
                  >
                    {message.body}
                  </p>
                )}
                <p
                  class={`text-[11px] mt-0.5 ${
                    message.direction === 'outbound'
                      ? 'text-primary-content/70'
                      : 'text-base-content/50'
                  }`}
                  data-testid={`sms-bubble-meta-${message.id}`}
                >
                  {kindMeta.label} ·{' '}
                  {message.direction === 'outbound'
                    ? `Sent by ${message.operator_name || message.operator_id || 'Unknown operator'}`
                    : `From ${conversation?.contact_name || conversation?.contact_phone || 'contact'}`}{' '}
                  · {formatTime(message.created_at)}
                  {message.direction === 'outbound' &&
                    message.status === 'failed' && (
                      <span class="ml-1 text-error font-semibold">(failed)</span>
                    )}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ── Composer ───────────────────────────────────────────────────── */}
      <div class="border-t border-base-300 px-4 py-3 flex-shrink-0">
        {error && (
          <Alert variant="error" className="mb-2 text-sm" role="alert">
            {error}
          </Alert>
        )}
        {composerDisabledReason ? (
          <Alert variant="warning" className="text-sm" role="alert" testId="sms-composer-disabled">
            {composerDisabledReason}
          </Alert>
        ) : isClosed && conversation ? (
          <div class="flex flex-col gap-2">
            <Alert variant="error" className="text-sm" role="alert" testId="dnc-alert">
              This contact opted out — texting and calling are blocked (reply
              START/YES to re-enable).
            </Alert>
            {onReconsent && (
              <Button
                variant="primary"
                size="sm"
                className="self-start"
                onClick={() => void onReconsent()}
                data-testid="reconsent-button"
              >
                Send START re-consent
              </Button>
            )}
          </div>
        ) : (
          <div class="flex flex-col gap-2">
            <div class="flex items-center gap-2">
              <select
                class="select select-bordered select-sm max-w-[16rem] flex-shrink-0"
                value=""
                onChange={(e: any) => applyTemplate(templates.find((t) => t.key === e.currentTarget.value) ?? null)}
                aria-label="Insert campaign template"
                data-testid="template-picker"
              >
                <option value="">Insert template…</option>
                {templates.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
              <span
                class={`text-xs ml-auto tabular-nums ${
                  draft.length > SMS_COMPOSER_MAX ? 'text-error font-semibold' : 'text-base-content/50'
                }`}
                data-testid="char-counter"
              >
                {draft.length}/{SMS_COMPOSER_MAX}
              </span>
            </div>
            {fileError && (
              <p class="text-xs text-error" role="alert" data-testid="sms-media-error">
                {fileError}
              </p>
            )}
            {files.length > 0 && (
              <div class="flex flex-wrap gap-1" data-testid="sms-attachment-chips">
                {files.map((file, i) => (
                  <span key={`${file.name}-${i}`} class="badge badge-ghost gap-1 max-w-[12rem]">
                    <span class="truncate">{file.name}</span>
                    <button
                      type="button"
                      class="cursor-pointer"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => removeFile(i)}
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
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || files.length >= SMS_MEDIA_MAX_ATTACHMENTS}
                title="Attach image"
                aria-label="Attach image"
                data-testid="sms-attach-button"
              >
                Attach
              </Button>
              <TextArea
                rows={2}
                placeholder="Type a message…"
                value={draft}
                maxLength={SMS_COMPOSER_MAX}
                onInput={(e: any) => setDraft(e.currentTarget.value)}
                onKeyDown={(e: any) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                className="textarea-sm"
                data-testid="sms-composer"
              />
              <Button
                variant="primary"
                disabled={!hasContent || sending}
                loading={sending}
                onClick={send}
                data-testid="send-button"
              >
                Send
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
