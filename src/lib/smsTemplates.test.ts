/**
 * frontend/src/lib/smsTemplates.test.ts
 *
 * Contract for the campaign-template registry: the full key set is exposed,
 * templates carry an audience so the pickers can filter by recipient kind,
 * and every body keeps its STOP compliance line. Mirrors the backend registry
 * (templates/sms_campaigns.json).
 */
import { describe, expect, it } from 'vitest';

import {
  SMS_TEMPLATE_SOURCES,
  smsTemplateByKey,
  smsTemplatesForAudience,
} from './smsTemplates';

describe('smsTemplates registry', () => {
  it('exposes the full registered key set', () => {
    expect(SMS_TEMPLATE_SOURCES.map((t) => t.key).sort()).toEqual(
      [
        'agent_initial_no_answer',
        'agent_missed_appointment',
        'agent_missed_call',
        'buyer_deal',
        'buyer_market_deal',
        'buyer_outreach',
        'homeowner_offer',
        'meta_lead_no_pickup',
      ].sort(),
    );
  });

  it('keeps a STOP compliance line on every template', () => {
    for (const t of SMS_TEMPLATE_SOURCES) {
      expect(t.body).toContain('Reply STOP');
    }
  });

  it('uses double-brace variable tokens, never single-brace placeholders', () => {
    // A single-brace {token} would be consumed by the spintax pass as a
    // one-option block — placeholders must be {{token}}. Match a token in a
    // single brace only when the opening brace is not itself preceded by one.
    const singleBraceToken = /(^|[^{])\{(homeowner_name|agent_name|operator_name|city_state)\}/;
    for (const t of SMS_TEMPLATE_SOURCES) {
      expect(t.body).not.toMatch(singleBraceToken);
    }
  });
});

describe('smsTemplatesForAudience', () => {
  it('filters to copy written for the recipient kind', () => {
    expect(smsTemplatesForAudience('agent').map((t) => t.key).sort()).toEqual(
      ['agent_initial_no_answer', 'agent_missed_appointment', 'agent_missed_call'].sort(),
    );
    expect(smsTemplatesForAudience('prospect').map((t) => t.key).sort()).toEqual(
      ['buyer_outreach', 'homeowner_offer', 'meta_lead_no_pickup'].sort(),
    );
    expect(smsTemplatesForAudience('buyer').map((t) => t.key).sort()).toEqual(
      ['buyer_deal', 'buyer_market_deal'].sort(),
    );
  });

  it('returns the full list for an unknown/absent audience', () => {
    expect(smsTemplatesForAudience(null)).toHaveLength(SMS_TEMPLATE_SOURCES.length);
    expect(smsTemplatesForAudience('unknown')).toHaveLength(SMS_TEMPLATE_SOURCES.length);
  });
});

describe('smsTemplateByKey', () => {
  it('resolves the new templates', () => {
    expect(smsTemplateByKey('meta_lead_no_pickup')?.audience).toBe('prospect');
    expect(smsTemplateByKey('buyer_market_deal')?.audience).toBe('buyer');
    expect(smsTemplateByKey('nope')).toBeNull();
  });
});
