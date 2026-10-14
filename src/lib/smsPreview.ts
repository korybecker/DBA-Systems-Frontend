/**
 * frontend/src/lib/smsPreview.ts
 *
 * Client-side preview helpers for the template editor. The backend is the real
 * renderer (variables substituted BEFORE spintax, in sms/service.py); these
 * mirror that order so an admin sees a faithful sample of the outgoing text.
 *
 * Preview is intentionally deterministic: each `{a|b|c}` block collapses to its
 * first option rather than a random draw, so the preview does not jitter.
 */

/** Sample values for the documented {{ variable }} tokens. */
export const SAMPLE_VARIABLES: Record<string, string> = {
  agent_name: 'Jane Broker',
  homeowner_name: 'John Smith',
  operator_name: 'Diego',
  property_address: '123 Main St, Nashville, TN',
  city_state: 'Nashville, TN',
  beds: '3',
  baths: '2',
  price: '$250,000',
};

/** The documented placeholders an admin may insert into a template body. */
export const TEMPLATE_VARIABLES: string[] = [
  'agent_name',
  'homeowner_name',
  'operator_name',
  'property_address',
  'city_state',
  'beds',
  'baths',
  'price',
];

/**
 * Render a template body for preview: substitute {{ tokens }} with sample
 * values, then collapse { spintax | options } to their first option.
 */
export function renderTemplatePreview(
  body: string,
  variables: Record<string, string> = SAMPLE_VARIABLES,
): string {
  // 1) Double-brace tokens first (matches the backend substitution pass).
  let out = body.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, rawKey) => {
    const key = String(rawKey).trim().toLowerCase();
    return variables[key] ?? match;
  });
  // 2) Collapse spintax blocks. Loop to settle any adjacent blocks; braces are
  //    non-nested in this template vocabulary, matching resolve_spintax().
  for (let i = 0; i < 8; i += 1) {
    const next = out.replace(/\{([^{}]*)\}/g, (_match, group: string) => {
      const options = String(group).split('|');
      return options[0].trim();
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

/** True when the body carries opt-out/compliance language (carrier guard). */
export function templateHasOptOut(body: string): boolean {
  return /\bSTOP\b/i.test(body);
}
