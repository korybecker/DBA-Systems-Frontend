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
