/**
 * frontend/src/lib/email.ts
 *
 * Agent email display and validation helpers (Task 0.7).
 *
 * Older bookmarklet builds fabricated deterministic @scraped.com addresses
 * when a listing exposed no email. Those are never genuine contact data, so
 * every UI surface renders them as "Email not provided" and offer-email
 * inputs never prefill them.
 */
import type { AgentEmailStatus } from './types';

export const SYNTHETIC_EMAIL_DOMAIN = 'scraped.com';

/** True for any legacy generated placeholder address under @scraped.com. */
export function isSyntheticPlaceholderEmail(value?: string | null): boolean {
  const cleaned = (value ?? '').trim().toLowerCase();
  const at = cleaned.lastIndexOf('@');
  return at >= 0 && cleaned.slice(at + 1) === SYNTHETIC_EMAIL_DOMAIN;
}

/** Returns the trimmed address when usable, or null for blank/placeholder. */
export function usableAgentEmail(value?: string | null): string | null {
  const cleaned = (value ?? '').trim();
  if (!cleaned || isSyntheticPlaceholderEmail(cleaned)) return null;
  return cleaned;
}

/** Human-readable table/detail text for an agent email field. */
export function agentEmailDisplay(value?: string | null): string {
  return usableAgentEmail(value) ?? 'Email not provided';
}

export const AGENT_EMAIL_STATUS_LABELS: Record<AgentEmailStatus, string> = {
  unknown: 'Email not provided',
  unverified: 'Unverified',
  verified: 'Verified',
  bounced: 'Bounced',
};

/** Resolve a display status, tolerating older backend responses. */
export function resolveAgentEmailStatus(agent: {
  email?: string | null;
  email_status?: AgentEmailStatus | null;
}): AgentEmailStatus {
  if (agent.email_status) return agent.email_status;
  return usableAgentEmail(agent.email) ? 'unverified' : 'unknown';
}

/** Client-side validation for operator-entered agent emails. */
export function validateAgentEmailInput(value: string): string | null {
  const cleaned = (value ?? '').trim();
  if (!cleaned) return null;
  if (isSyntheticPlaceholderEmail(cleaned)) {
    return 'Enter a real email address — generated placeholder addresses cannot be used.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
    return 'Enter a valid email address';
  }
  return null;
}
