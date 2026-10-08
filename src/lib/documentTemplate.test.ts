/**
 * frontend/src/lib/documentTemplate.test.ts
 *
 * Contract tests for the display-only document parser. The critical invariant:
 * prettyPrintBody must NOT change the rendered contract text — it may only
 * rewrite insignificant whitespace between block-level elements. We prove this
 * by comparing the extracted text (tags/Jinja stripped, whitespace collapsed)
 * before and after reformatting, and by asserting {% raw %} token blocks and
 * inline adjacencies survive byte-for-byte.
 *
 * When the backend templates are present (local dev / CI with both repos), the
 * same invariants run against all five real templates.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  buildOutline,
  prettyPrintBody,
  recombine,
  splitTemplate,
} from './documentTemplate';

// ── helpers ────────────────────────────────────────────────────────────────

/** Extract the visible text: strip comments/Jinja tags/HTML, collapse space. */
function textOf(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\{#[\s\S]*?#\}/g, ' ')
    .replace(/\{%[\s\S]*?%\}/g, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function rawTokens(html: string): string[] {
  return html.match(/\{%-?\s*raw\s*-?%\}[\s\S]*?\{%-?\s*endraw\s*-?%\}/g) ?? [];
}

const FIXTURE_BODY = [
  '<p>This agreement is made on this <span class="underline"><b>{{ offer_date }}</b></span>, by and between',
  '    {% if seller_name %}',
  '        <span class="underline"><b>{{ seller_name }}</b></span>',
  '    {% elif is_draft %}',
  '        <u>_______________________________</u>',
  '    {% else %}',
  '        <u>{% raw %}{{text, r2}}{% endraw %}</u>',
  '    {% endif %}, hereinafter called Seller(s).</p>',
  '<ol>',
  '    <li><b>Close of escrow</b> shall be on or before <span class="underline"><b>{{ closing_date }}</b></span>.</li>',
  "    <li><b>Additional Terms:</b> {{ additional_terms or 'None.' }}</li>",
  '</ol>',
  '<div class="doc-title">AUTHORIZATION TO SIGN</div>',
  '<p><b>II. PURCHASE PRICE</b><br>The Seller agrees to convey property.</p>',
  '<div class="sig-line"><b>a</b><b>b</b></div>',
  '<div class="sig-line">{% raw %}{{signature, r1}}{% endraw %}</div>',
].join('\n');

const FIXTURE = `<!DOCTYPE html>\n<html lang="en">\n<head>\n    <title>Contract</title>\n    <style>\n        body { color: #000; }\n    </style>\n</head>\n<body>\n${FIXTURE_BODY}\n</body>\n</html>\n`;

// ── split / recombine ──────────────────────────────────────────────────────

describe('splitTemplate / recombine', () => {
  it('isolates the static head, editable body, and tail', () => {
    const parts = splitTemplate(FIXTURE);
    expect(parts.head).toContain('<style>');
    expect(parts.head.trimEnd().endsWith('<body>')).toBe(true);
    expect(parts.body).toContain('This agreement is made');
    expect(parts.body).not.toContain('<style>');
    expect(parts.tail).toBe('</body>\n</html>\n');
  });

  it('round-trips to the original when the body is unchanged', () => {
    const parts = splitTemplate(FIXTURE);
    expect(recombine(parts, parts.body)).toBe(FIXTURE);
  });
});

// ── pretty printing ────────────────────────────────────────────────────────

describe('prettyPrintBody', () => {
  it('re-indents block structure and expands nested tags onto lines', () => {
    const out = prettyPrintBody(FIXTURE_BODY);
    // Nested <li> under <ol> is indented; the <ol> sits at the root.
    expect(out).toMatch(/\n<ol>\n {2}<li>/);
  });

  it('is idempotent', () => {
    const once = prettyPrintBody(FIXTURE_BODY);
    expect(prettyPrintBody(once)).toBe(once);
  });

  it('never inserts whitespace between adjacent inline content', () => {
    const out = prettyPrintBody(FIXTURE_BODY);
    // `</b></span>,` must stay glued — a newline there would render " … ,".
    expect(out).toContain('</b></span>,');
    // Adjacent inline elements with no source whitespace stay adjacent.
    expect(out).toContain('<b>a</b><b>b</b>');
  });

  it('preserves {% raw %} token blocks byte-for-byte', () => {
    const out = prettyPrintBody(FIXTURE_BODY);
    expect(rawTokens(out)).toEqual(rawTokens(FIXTURE_BODY));
    expect(out).toContain('{% raw %}{{signature, r1}}{% endraw %}');
  });

  it('does not change the rendered text content', () => {
    const out = prettyPrintBody(FIXTURE_BODY);
    expect(textOf(out)).toBe(textOf(FIXTURE_BODY));
  });
});

// ── outline ────────────────────────────────────────────────────────────────

describe('buildOutline', () => {
  it('lists section titles and roman-numeral headings in document order', () => {
    const sections = buildOutline(prettyPrintBody(FIXTURE_BODY));
    const labels = sections.map((s) => s.label);
    expect(labels).toContain('AUTHORIZATION TO SIGN');
    expect(labels.some((l) => l.startsWith('II. PURCHASE PRICE'))).toBe(true);
    const indices = sections.map((s) => s.index);
    expect([...indices].sort((a, b) => a - b)).toEqual(indices);
  });
});

// ── real templates (when the backend repo is present) ───────────────────────

// vitest runs with cwd = frontend/, so the sibling backend repo is ../backend.
const TEMPLATE_DIR = resolve(process.cwd(), '..', 'backend', 'templates', 'contracts');
const hasTemplates = existsSync(TEMPLATE_DIR);

describe.skipIf(!hasTemplates)('real contract templates', () => {
  const files = hasTemplates ? readdirSync(TEMPLATE_DIR).filter((f) => f.endsWith('.html')) : [];

  it('has all five templates to exercise', () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
  });

  for (const file of files) {
    it(`reformats ${file} without changing rendered text`, () => {
      const source = readFileSync(`${TEMPLATE_DIR}/${file}`, 'utf-8');
      const parts = splitTemplate(source);
      const pretty = prettyPrintBody(parts.body);

      // Text content is identical (only inter-block whitespace changed).
      expect(textOf(pretty)).toBe(textOf(parts.body));
      // Signature/date token blocks survive byte-for-byte.
      expect(rawTokens(pretty)).toEqual(rawTokens(parts.body));
      // Reformatting is stable and the head/tail are re-attached verbatim.
      expect(prettyPrintBody(pretty)).toBe(pretty);
      const rebuilt = recombine(parts, pretty);
      expect(rebuilt.startsWith(parts.head)).toBe(true);
      expect(rebuilt.endsWith(parts.tail)).toBe(true);
    });
  }
});
