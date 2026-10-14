/**
 * frontend/src/lib/smsPreview.test.ts
 *
 * Contract for the template preview helpers: {{ tokens }} substitute with
 * sample values, { spintax | options } collapse to the first option (mirroring
 * the backend's variables-before-spintax order), and opt-out detection flags a
 * body with no STOP language.
 */
import { describe, expect, it } from 'vitest';

import {
  renderTemplatePreview,
  SAMPLE_VARIABLES,
  templateHasOptOut,
} from './smsPreview';

describe('renderTemplatePreview', () => {
  it('substitutes {{ variables }} with sample values', () => {
    const out = renderTemplatePreview(
      'Hi {{homeowner_name}}, about {{property_address}}. Reply STOP.',
    );
    expect(out).toBe(
      `Hi ${SAMPLE_VARIABLES.homeowner_name}, about ${SAMPLE_VARIABLES.property_address}. Reply STOP.`,
    );
    expect(out).not.toContain('{{');
  });

  it('collapses spintax to the first option (deterministic)', () => {
    const out = renderTemplatePreview('{Hi|Hello|Hey} there {friend|buddy}.');
    expect(out).toBe('Hi there friend.');
  });

  it('substitutes before collapsing spintax', () => {
    // A variable inside a spintax-free region still resolves; the surrounding
    // brace block is collapsed afterwards without eating the parsed value.
    const out = renderTemplatePreview('{Hi|Hey} {{agent_name}} — listing.');
    expect(out).toBe(`Hi ${SAMPLE_VARIABLES.agent_name} — listing.`);
  });
});

describe('templateHasOptOut', () => {
  it('detects the STOP compliance line', () => {
    expect(templateHasOptOut('Hi there. Reply STOP to opt out.')).toBe(true);
    expect(templateHasOptOut('Hi there.')).toBe(false);
  });
});
