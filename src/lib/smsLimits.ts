/**
 * frontend/src/lib/smsLimits.ts
 *
 * Shared outbound-SMS body length ceiling for the 1:1 thread composer and the
 * batch composer's custom body. Mirrors backend/sms/schemas.py SMS_BODY_MAX
 * (the Pydantic max_length on both send bodies) so a composer can never submit
 * a body the API would reject with a 422 — change both copies together (root
 * AGENTS.md vocabulary-mirror rule).
 */

export const SMS_BODY_MAX = 2000;

/**
 * Outbound image MMS rules. Mirrors backend/sms/schemas.py
 * (OUTBOUND_IMAGE_TYPES / SMS_MEDIA_MAX_BYTES / SMS_MEDIA_MAX_ATTACHMENTS) so
 * the composer rejects a bad file client-side with a friendly message instead
 * of round-tripping to a 422. Inbound media is not restricted to this set — the
 * backend accepts and converts other formats (e.g. HEIC).
 */
export const SMS_MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const SMS_MEDIA_MAX_ATTACHMENTS = 10;
export const SMS_MEDIA_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif'] as const;
export const SMS_MEDIA_ACCEPT = SMS_MEDIA_ALLOWED_TYPES.join(',');
