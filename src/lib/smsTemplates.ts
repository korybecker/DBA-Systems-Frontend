/**
 * frontend/src/lib/smsTemplates.ts
 *
 * The three Twilio-registered campaign templates (spintax sources). The
 * backend is the source of truth (templates/sms_campaigns.json); these
 * frontend copies drive the template pickers in SmsThread and
 * SmsBatchComposer so operators see the template text without an API call.
 *
 * Variables substitute BEFORE spintax on the backend, per recipient.
 */

import type { SmsTemplateKey } from '../api/client';

export interface SmsTemplateSource {
  key: SmsTemplateKey;
  label: string;
  /** Spintax source with {{ variable }} tokens, as stored server-side. */
  body: string;
}

export const SMS_TEMPLATE_SOURCES: SmsTemplateSource[] = [
  {
    key: 'agent_missed_call',
    label: 'Agent missed-call follow-up',
    body: '{Hi|Hello|Hey} {{agent_name}}, {this is|it\'s} {{operator_name}} with Driven By Assets {following up on|reaching out about} our missed call {regarding|about} {{property_address}}. Are you the primary listing agent? Reply STOP to opt out.',
  },
  {
    key: 'homeowner_offer',
    label: 'Homeowner offer inquiry',
    body: '{Hi|Hello} {{homeowner_name}}, Driven By Assets {here|checking in} regarding your cash offer inquiry for {{property_address}}. {Are you available for|Do you have time for} a brief 5-minute call today? Reply STOP to unsubscribe.',
  },
  {
    key: 'buyer_deal',
    label: 'Buyer network deal notification',
    body: 'Driven By Assets: {We have|We\'ve got} a new off-market property {available|listed} in {{city_state}} matching your buy box ({{beds}}/{{baths}}, {{price}}). {View details here|More info}: https://drivenbyassets.com. Reply STOP to opt out.',
  },
];

export function smsTemplateByKey(key: SmsTemplateKey | string | null): SmsTemplateSource | null {
  if (!key) return null;
  return SMS_TEMPLATE_SOURCES.find((t) => t.key === key) ?? null;
}
