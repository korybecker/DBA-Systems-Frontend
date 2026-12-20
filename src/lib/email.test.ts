/**
 * frontend/src/lib/email.test.ts
 *
 * Task 0.7: synthetic @scraped.com placeholders are never presented as real
 * agent emails; missing addresses render "Email not provided".
 */
import { describe, expect, it } from 'vitest';

import {
  AGENT_EMAIL_STATUS_LABELS,
  agentEmailDisplay,
  isSyntheticPlaceholderEmail,
  resolveAgentEmailStatus,
  usableAgentEmail,
  validateAgentEmailInput,
} from './email';

describe('agent email helpers', () => {
  it('detects legacy @scraped.com placeholders', () => {
    expect(isSyntheticPlaceholderEmail('jane.doe.3145551234@scraped.com')).toBe(true);
    expect(isSyntheticPlaceholderEmail('  JANE@SCRAPED.COM ')).toBe(true);
    expect(isSyntheticPlaceholderEmail('jane@example.com')).toBe(false);
    expect(isSyntheticPlaceholderEmail(null)).toBe(false);
    expect(isSyntheticPlaceholderEmail('')).toBe(false);
  });

  it('renders missing and legacy placeholder emails as Email not provided', () => {
    expect(usableAgentEmail(null)).toBeNull();
    expect(usableAgentEmail('')).toBeNull();
    expect(usableAgentEmail('jane.doe.3145551234@scraped.com')).toBeNull();
    expect(agentEmailDisplay(null)).toBe('Email not provided');
    expect(agentEmailDisplay('jane.doe.3145551234@scraped.com')).toBe('Email not provided');
    expect(agentEmailDisplay(' jane@example.com ')).toBe('jane@example.com');
  });

  it('maps email statuses and tolerates older payloads', () => {
    expect(AGENT_EMAIL_STATUS_LABELS.unknown).toBe('Email not provided');
    expect(resolveAgentEmailStatus({ email: null })).toBe('unknown');
    expect(resolveAgentEmailStatus({ email: 'jane@example.com' })).toBe('unverified');
    expect(
      resolveAgentEmailStatus({ email: 'jane@example.com', email_status: 'verified' }),
    ).toBe('verified');
    expect(
      resolveAgentEmailStatus({ email: 'jane@example.com', email_status: 'bounced' }),
    ).toBe('bounced');
  });

  it('validates operator email input while allowing blank', () => {
    expect(validateAgentEmailInput('')).toBeNull();
    expect(validateAgentEmailInput('jane@example.com')).toBeNull();
    expect(validateAgentEmailInput('not-an-email')).toBeTruthy();
    expect(
      validateAgentEmailInput('jane.doe.3145551234@scraped.com'),
    ).toContain('placeholder');
  });
});
