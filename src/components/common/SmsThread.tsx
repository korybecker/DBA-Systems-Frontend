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

import { useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  LoadingBlock,
  TextArea,
} from '../ui';
import { formatTime } from '../../lib/format';
import { SMS_BODY_MAX } from '../../lib/smsLimits';
import { smsConversationSecondary, smsInitials, smsKindMeta } from '../../lib/smsMeta';
import { smsTemplatesForAudience, type SmsTemplateSource } from '../../lib/smsTemplates';
import type { SmsConversation, SmsMessage } from '../../lib/types';

export const SMS_COMPOSER_MAX = SMS_BODY_MAX;

export interface SmsThreadProps {
  conversation: SmsConversation | null;
  messages: SmsMessage[];
  isLoading?: boolean;
  sending?: boolean;
  error?: string | null;
  onSend: (body: string) => Promise<void>;
  onReconsent?: () => Promise<void>;
  /** Opens the contact's detail page (prospect/agent); when omitted the
   *  header name renders as plain text. */
  onOpenContact?: (conversation: SmsConversation) => void;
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
  onOpenContact,
  className = '',
}: SmsThreadProps) {
  const [draft, setDraft] = useState('');
  const isClosed = conversation?.status === 'closed';
  const kindMeta = smsKindMeta(conversation?.entity_kind ?? 'unknown');
  // Filter the picker to copy written for this thread's recipient kind.
  const templates = smsTemplatesForAudience(conversation?.entity_kind ?? null);
  const disabled = isClosed || sending;

  const send = () => {
    const text = draft.trim();
    if (!text || disabled) return;
    setDraft('');
    void onSend(text);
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
        <div class="px-4 py-3 border-b border-base-300 flex items-center gap-3 flex-shrink-0">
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
                <p class="text-sm whitespace-pre-wrap break-words">{message.body}</p>
                <p
                  class={`text-[11px] mt-0.5 ${
                    message.direction === 'outbound'
                      ? 'text-primary-content/70'
                      : 'text-base-content/50'
                  }`}
                >
                  {kindMeta.label} · {formatTime(message.created_at)}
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
        {isClosed && conversation ? (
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
            <div class="flex items-end gap-2">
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
                disabled={!draft.trim() || sending}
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
