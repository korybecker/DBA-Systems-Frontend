/**
 * frontend/src/lib/smsTemplates.ts
 *
 * The campaign template registry. The backend DB (sms_templates, managed via
 * /api/sms/templates) is the source of truth at runtime; SMS_TEMPLATE_SOURCES
 * is the pre-fetch fallback so the pickers in SmsThread and SmsBatchComposer
 * render instantly, and the global `smsTemplatesState` signal is refreshed from
 * the API on login (see loadSmsTemplates in hooks/useSmsTemplates.ts).
 *
 * Variables substitute BEFORE spintax on the backend, per recipient. Placeholder
 * tokens use DOUBLE braces ({{homeowner_name}}) — single braces are spintax.
 *
 * Each template carries an `audience` so the pickers can filter to the
 * recipient kind (a prospect never sees agent/buyer copy).
 */

import { signal } from '@preact/signals';
import type { SmsTemplate, SmsTemplateKey } from '../api/client';

/** Recipient kinds a template is written for (mirrors backend entity kinds). */
export type SmsTemplateAudience = 'prospect' | 'agent' | 'buyer';

export interface SmsTemplateSource {
  key: SmsTemplateKey;
  label: string;
  /** Recipient kind this copy is written for (picker filter). */
  audience: SmsTemplateAudience;
  /** Spintax source with {{ variable }} tokens, as stored server-side. */
  body: string;
}

export const SMS_TEMPLATE_SOURCES: SmsTemplateSource[] = [
  {
    key: 'agent_missed_call',
    label: 'Agent missed-call follow-up',
    audience: 'agent',
    body: '{Hi|Hello|Hey} {{agent_name}}, {this is|it\'s} {{operator_name}} with Driven By Assets {following up on|reaching out about} our missed call {regarding|about} {{property_address}}. Are you the primary listing agent? Reply STOP to opt out.',
  },
  {
    key: 'homeowner_offer',
    label: 'Homeowner offer inquiry',
    audience: 'prospect',
    body: '{Hi|Hello} {{homeowner_name}}, Driven By Assets {here|checking in} regarding your cash offer inquiry for {{property_address}}. {Are you available for|Do you have time for} a brief 5-minute call today? Reply STOP to unsubscribe.',
  },
  {
    key: 'buyer_deal',
    label: 'Buyer network deal notification',
    audience: 'buyer',
    body: 'Driven By Assets: {We have|We\'ve got} a new off-market property {available|listed} in {{city_state}} matching your buy box ({{beds}}/{{baths}}, {{price}}). {View details here|More info}: https://drivenbyassets.com. Reply STOP to opt out.',
  },
  {
    key: 'meta_lead_no_pickup',
    label: 'Meta lead — no pickup follow-up',
    audience: 'prospect',
    body: '{Good morning|Good afternoon|Hi} {{homeowner_name}}, {this is|it\'s} Diego with Swiftly Sell Homebuyers. I was calling about a form you submitted {looking to|to} receive a cash offer for your property? Reply STOP to end.',
  },
  {
    key: 'agent_missed_appointment',
    label: 'Agent missed appointment',
    audience: 'agent',
    body: '{Hey|Hi} {{agent_name}}, it\'s Diego. I was following up about our call we planned to talk about some of your properties. {When\'s|When is} a good time to reconnect? Reply STOP to opt-out.',
  },
  {
    key: 'agent_initial_no_answer',
    label: 'Agent — no answer to first call',
    audience: 'agent',
    body: '{Hey|Hi} {{agent_name}}, Diego Britt here. I was calling about a listing. {Was wondering|Wondering} if you ever worked with investors before on your properties? {Would love to|Love to} connect. Reply STOP to end.',
  },
  {
    key: 'buyer_market_deal',
    label: 'Buyer — contract in their market',
    audience: 'buyer',
    body: 'Diego Britt reaching out. {New deal|New property} under contract in {{city_state}}. Still buying there? Reply YES for details. Reply STOP to end.',
  },
  {
    key: 'buyer_outreach',
    label: 'Buyer prospect outreach',
    audience: 'prospect',
    body: '{Hi|Hello} {{homeowner_name}}, {this is|it\'s} {{operator_name}} with Driven By Assets. We\'re {looking for|seeking} buyers for off-market properties in {{city_state}}. {Are you currently buying|Are you actively buying} there? Reply STOP to opt out.',
  },
];

/**
 * Live registry. Seeded with the static fallback so pickers render before the
 * GET settles; replaced wholesale by loadSmsTemplates() (hooks/useSmsTemplates)
 * and after every admin CRUD mutation.
 */
export const smsTemplatesState = signal<SmsTemplateSource[]>(SMS_TEMPLATE_SOURCES);

/** Replace the live registry from an API response (SmsTemplate[]). */
export function setSmsTemplates(templates: SmsTemplate[]): void {
  smsTemplatesState.value = templates.map((t) => ({
    key: t.template_key,
    label: t.label,
    audience: t.audience,
    body: t.body,
  }));
}

/** The current registry (reads the signal — call in render to subscribe). */
export function allSmsTemplates(): SmsTemplateSource[] {
  return smsTemplatesState.value;
}

export function smsTemplateByKey(key: SmsTemplateKey | string | null): SmsTemplateSource | null {
  if (!key) return null;
  return smsTemplatesState.value.find((t) => t.key === key) ?? null;
}

/**
 * Templates visible to a given recipient audience. An unknown/absent audience
 * (e.g. an unresolved thread) returns the full list so the picker stays usable.
 */
export function smsTemplatesForAudience(
  audience: SmsTemplateAudience | 'unknown' | null | undefined,
): SmsTemplateSource[] {
  const all = smsTemplatesState.value;
  if (!audience || audience === 'unknown') return all;
  return all.filter((t) => t.audience === audience);
}
