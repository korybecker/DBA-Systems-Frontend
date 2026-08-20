/**
 * frontend/src/lib/smsMeta.ts
 *
 * Central identity metadata for SMS conversations so a thread NEVER relies
 * on color alone to distinguish source type (spec §8 distinguishability
 * requirement). Every consumer — the Messages rail, thread headers, and
 * message-bubble meta lines — renders label text + icon together.
 */

import type { SmsConversation, SmsEntityKind } from './types';

export interface SmsKindMeta {
  label: 'Prospect' | 'Agent' | 'Buyer' | 'Unknown';
  /** DaisyUI badge variant — semantic token only, never a raw color. */
  badgeVariant: 'ghost' | 'secondary' | 'accent' | 'warning';
  icon: string;
}

const KIND_META: Record<SmsEntityKind, SmsKindMeta> = {
  prospect: { label: 'Prospect', badgeVariant: 'ghost', icon: '🏠' },
  agent: { label: 'Agent', badgeVariant: 'secondary', icon: '🤝' },
  buyer: { label: 'Buyer', badgeVariant: 'accent', icon: '💼' },
  unknown: { label: 'Unknown', badgeVariant: 'warning', icon: '❓' },
};

export function smsKindMeta(kind: SmsEntityKind): SmsKindMeta {
  return KIND_META[kind] ?? KIND_META.unknown;
}

/**
 * The secondary detail line for a conversation row / thread header:
 *   Prospect -> "owner_name • address"
 *   Agent    -> "full_name • connection_status"
 *   Buyer    -> "full_name • markets (City, ST)"
 *   Unknown  -> the phone number itself
 * Falls back gracefully when the backend data is sparse (defensive
 * normalization at the display boundary).
 */
export function smsConversationSecondary(conversation: SmsConversation): string {
  const name = conversation.contact_name ?? conversation.contact_phone;
  switch (conversation.entity_kind) {
    case 'prospect':
      return `${name} • ${conversation.contact_phone}`;
    case 'agent':
      return `${name} • ${conversation.contact_phone}`;
    case 'buyer':
      return `${name} • ${conversation.contact_phone}`;
    case 'unknown':
    default:
      return conversation.contact_phone;
  }
}

/** Initials for the rail avatar (defensive: falls back to a single glyph). */
export function smsInitials(conversation: SmsConversation): string {
  const name = (conversation.contact_name ?? '').trim();
  if (!name) return '?';
  const parts = name.split(/\s+/);
  const initials = parts
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();
  return initials || '?';
}
