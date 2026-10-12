/**
 * frontend/src/lib/smsTemplates.ts
 *
 * The registered campaign templates (spintax sources). The backend is the
 * source of truth (templates/sms_campaigns.json); these frontend copies drive
 * the template pickers in SmsThread and SmsBatchComposer so operators see the
 * template text without an API call.
 *
 * Variables substitute BEFORE spintax on the backend, per recipient. Placeholder
 * tokens use DOUBLE braces ({{homeowner_name}}) — single braces are spintax.
 *
 * Each template carries an `audience` so the pickers can filter to the
 * recipient kind (a prospect never sees agent/buyer copy).
 */

import type { SmsTemplateKey } from '../api/client';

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
];

export function smsTemplateByKey(key: SmsTemplateKey | string | null): SmsTemplateSource | null {
  if (!key) return null;
  return SMS_TEMPLATE_SOURCES.find((t) => t.key === key) ?? null;
}

/**
 * Templates visible to a given recipient audience. An unknown/absent audience
 * (e.g. an unresolved thread) returns the full list so the picker stays usable.
 */
export function smsTemplatesForAudience(
  audience: SmsTemplateAudience | 'unknown' | null | undefined,
): SmsTemplateSource[] {
  if (!audience || audience === 'unknown') return SMS_TEMPLATE_SOURCES;
  return SMS_TEMPLATE_SOURCES.filter((t) => t.audience === audience);
}
