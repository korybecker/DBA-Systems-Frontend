/**
 * frontend/src/lib/documentTemplate.ts
 *
 * Display-only helpers for the per-generation document editor.
 *
 * The contract templates are trusted HTML/Jinja rendered server-side to a PDF.
 * Operators only ever need to tweak the *body* (the wording they can see);
 * the <head> is 100% static CSS/meta and is never edited. These helpers make
 * the body readable in a plain textarea without corrupting the output:
 *
 *   - splitTemplate / recombine: isolate the body and re-attach the untouched
 *     head + tail, so the base template file is never rewritten.
 *   - prettyPrintBody: a small, quote-aware parser that re-indents block-level
 *     structure and collapses insignificant whitespace between block elements.
 *     It NEVER splits text nodes, inline runs, or {% raw %}…{% endraw %} token
 *     blocks, so the rendered contract text is unchanged (HTML collapses the
 *     whitespace we introduce).
 *   - buildOutline: derive a jump-to-section list from the document headings.
 *
 * These are pure functions with no DOM/API access; the editor hook owns state
 * and the API, and OfferModal owns the UI.
 */

export interface TemplateParts {
  /** Everything up to and including the opening <body …> tag. */
  head: string;
  /** The inner HTML between <body> and </body>. */
  body: string;
  /** Everything from </body> to the end (</body></html>). */
  tail: string;
}

export interface DocumentSection {
  id: string;
  label: string;
  /** Character offset of the section within the rendered body text. */
  index: number;
}

// Block-level elements whose boundaries are safe to break/re-indent. Inline
// elements (span/b/u/i/a/strong/em) are deliberately excluded: breaking
// between adjacent inline elements can change rendered spacing.
const BLOCK_TAGS = new Set([
  'p', 'div', 'ol', 'ul', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr',
  'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'section',
  'article', 'header', 'footer', 'nav', 'aside', 'figure', 'figcaption',
  'dl', 'dt', 'dd', 'hr', 'pre', 'form', 'fieldset', 'address', 'main',
]);
const VOID_TAGS = new Set([
  'br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col',
  'embed', 'source', 'track', 'wbr',
]);

// Jinja statement classification for indentation depth. Unlisted statements
// are treated as neutral (emitted on their own line but not changing depth).
const OPENERS = new Set(['if', 'for', 'block', 'macro', 'with', 'filter', 'autoescape']);
const MIDDLES = new Set(['else', 'elif']);
const CLOSERS = new Set(['endif', 'endfor', 'endblock', 'endmacro', 'endwith', 'endfilter', 'endautoescape']);

// ─────────────────────────────────────────────────────────────────────────────
// head / body / tail split
// ─────────────────────────────────────────────────────────────────────────────

export function splitTemplate(source: string): TemplateParts {
  const openMatch = /<body[^>]*>/i.exec(source);
  if (!openMatch || openMatch.index === undefined) {
    return { head: source, body: '', tail: '' };
  }
  const headEnd = openMatch.index + openMatch[0].length;
  const head = source.slice(0, headEnd);
  const rest = source.slice(headEnd);
  const closeIdx = rest.toLowerCase().lastIndexOf('</body>');
  if (closeIdx === -1) {
    return { head, body: rest, tail: '' };
  }
  return { head, body: rest.slice(0, closeIdx), tail: rest.slice(closeIdx) };
}

export function recombine(parts: TemplateParts, body: string): string {
  return parts.head + body + parts.tail;
}

// ─────────────────────────────────────────────────────────────────────────────
// tokenizer
// ─────────────────────────────────────────────────────────────────────────────

type TokenKind = 'text' | 'tag' | 'jinjaStmt' | 'jinjaExpr' | 'jinjaComment' | 'raw' | 'comment';

interface Token {
  kind: TokenKind;
  value: string;
}

/** Find the closing '>' of a tag, ignoring '>' inside quoted attribute values. */
function findTagEnd(html: string, start: number): number {
  let quote: string | null = null;
  for (let i = start + 1; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  const n = html.length;
  let i = 0;

  while (i < n) {
    const ch = html[i];

    if (ch === '<') {
      if (html.startsWith('<!--', i)) {
        const end = html.indexOf('-->', i + 4);
        const stop = end === -1 ? n : end + 3;
        tokens.push({ kind: 'comment', value: html.slice(i, stop) });
        i = stop;
        continue;
      }
      // Raw-text elements: consume the whole element as one opaque token so
      // its contents are never reformatted. (None exist in the template body
      // today, but this keeps the parser safe if CSS/JS is ever inlined.)
      // The tag name comes from a fixed (script|style) alternation — no dynamic
      // RegExp is built, avoiding any ReDoS surface.
      const rawEl = /^<(script|style)\b/i.exec(html.slice(i));
      if (rawEl) {
        const closeTag = `</${rawEl[1].toLowerCase()}>`;
        const closeIdx = html.toLowerCase().indexOf(closeTag, i + rawEl[0].length);
        const stop = closeIdx === -1 ? n : closeIdx + closeTag.length;
        tokens.push({ kind: 'tag', value: html.slice(i, stop) });
        i = stop;
        continue;
      }
      const tagEnd = findTagEnd(html, i);
      const stop = tagEnd === -1 ? n : tagEnd + 1;
      tokens.push({ kind: 'tag', value: html.slice(i, stop) });
      i = stop;
      continue;
    }

    if (ch === '{') {
      if (html.startsWith('{%', i)) {
        const rawOpen = /^\{%-?\s*raw\s*-?%\}/.exec(html.slice(i));
        if (rawOpen) {
          const endRe = /\{%-?\s*endraw\s*-?%\}/g;
          endRe.lastIndex = i + rawOpen[0].length;
          const m = endRe.exec(html);
          const stop = m ? m.index + m[0].length : n;
          tokens.push({ kind: 'raw', value: html.slice(i, stop) });
          i = stop;
          continue;
        }
        const end = html.indexOf('%}', i + 2);
        const stop = end === -1 ? n : end + 2;
        tokens.push({ kind: 'jinjaStmt', value: html.slice(i, stop) });
        i = stop;
        continue;
      }
      if (html.startsWith('{#', i)) {
        const end = html.indexOf('#}', i + 2);
        const stop = end === -1 ? n : end + 2;
        tokens.push({ kind: 'jinjaComment', value: html.slice(i, stop) });
        i = stop;
        continue;
      }
      if (html.startsWith('{{', i)) {
        const end = html.indexOf('}}', i + 2);
        const stop = end === -1 ? n : end + 2;
        tokens.push({ kind: 'jinjaExpr', value: html.slice(i, stop) });
        i = stop;
        continue;
      }
    }

    // Text run: consume up to the next token start.
    let j = i + 1;
    while (j < n) {
      const c = html[j];
      if (c === '<' && /[a-zA-Z!/]/.test(html[j + 1] ?? '')) break;
      if (c === '{' && (html.startsWith('{%', j) || html.startsWith('{{', j) || html.startsWith('{#', j))) break;
      j += 1;
    }
    tokens.push({ kind: 'text', value: html.slice(i, j) });
    i = j;
  }

  return tokens;
}

// ─────────────────────────────────────────────────────────────────────────────
// block re-indent / whitespace normalization
// ─────────────────────────────────────────────────────────────────────────────

function tagInfo(tag: string): { name: string; closing: boolean; selfClosing: boolean; block: boolean; void: boolean } {
  const m = /^<\s*(\/?)\s*([a-zA-Z0-9]+)/.exec(tag);
  const name = m ? m[2].toLowerCase() : '';
  const closing = !!m && m[1] === '/';
  const selfClosing = /\/>\s*$/.test(tag) || VOID_TAGS.has(name);
  return { name, closing, selfClosing, block: BLOCK_TAGS.has(name), void: VOID_TAGS.has(name) };
}

function stmtWord(value: string): string {
  const m = /^\{%-?\s*([a-zA-Z_]+)/.exec(value);
  return m ? m[1] : '';
}

/**
 * Re-indent block-level structure and normalize inter-block whitespace.
 *
 * The transformation is intentionally conservative: it only rewrites
 * whitespace *between block-level elements* (which HTML collapses), and treats
 * text, inline runs and {% raw %} blocks as atomic. The emitted text content is
 * identical to the input (verified by tests), so the rendered PDF is unchanged.
 */
export function prettyPrintBody(body: string): string {
  const tokens = tokenize(body);
  const lines: string[] = [];
  const indentUnit = '  ';
  let depth = 0;
  let cur = '';
  let pendingSpace = false;

  const pushLine = (text: string) => {
    lines.push(indentUnit.repeat(Math.max(0, depth)) + text);
  };
  const flush = () => {
    if (cur !== '') {
      lines.push(indentUnit.repeat(Math.max(0, depth)) + cur.replace(/[ \t]+$/, ''));
      cur = '';
    }
  };
  const emitInline = (value: string, treatWhitespace: boolean) => {
    if (treatWhitespace && pendingSpace && cur !== '' && !cur.endsWith(' ')) {
      cur += ' ';
    }
    pendingSpace = false;
    cur += value;
  };

  const isOwnLine = (idx: number): boolean => {
    const prev = tokens[idx - 1];
    const next = tokens[idx + 1];
    const prevOk = !prev || (prev.kind === 'text' && /^\s*$/.test(prev.value) && prev.value.includes('\n'));
    const nextOk = !next || (next.kind === 'text' && /^\s*$/.test(next.value) && next.value.includes('\n'));
    return prevOk && nextOk;
  };

  tokens.forEach((tok, idx) => {
    if (tok.kind === 'text') {
      if (/^\s*$/.test(tok.value)) {
        pendingSpace = true; // buffered; dropped at block boundaries
        return;
      }
      const leading = /^\s/.test(tok.value);
      const trailing = /\s$/.test(tok.value);
      const content = tok.value.replace(/\s+/g, ' ').trim();
      if (leading) pendingSpace = true;
      if (content) emitInline(content, true);
      if (trailing) pendingSpace = true;
      return;
    }

    if (tok.kind === 'tag') {
      const info = tagInfo(tok.value);
      if (info.name === 'br') {
        cur += tok.value;
        flush();
        pendingSpace = false;
        return;
      }
      if (info.block && !info.closing) {
        flush();
        pushLine(tok.value);
        if (!info.selfClosing) depth += 1;
        pendingSpace = false;
        return;
      }
      if (info.block && info.closing) {
        flush();
        depth = Math.max(0, depth - 1);
        pushLine(tok.value);
        pendingSpace = false;
        return;
      }
      emitInline(tok.value, false);
      return;
    }

    if (tok.kind === 'jinjaStmt') {
      if (isOwnLine(idx)) {
        flush();
        const word = stmtWord(tok.value);
        if (MIDDLES.has(word) || CLOSERS.has(word)) depth = Math.max(0, depth - 1);
        pushLine(tok.value);
        if (MIDDLES.has(word) || OPENERS.has(word)) depth += 1;
      } else {
        emitInline(tok.value, true);
      }
      return;
    }

    if (tok.kind === 'comment' || tok.kind === 'jinjaComment') {
      if (isOwnLine(idx)) {
        flush();
        pushLine(tok.value);
      } else {
        emitInline(tok.value, true);
      }
      return;
    }

    // jinjaExpr and raw blocks are inline content, preserved verbatim.
    emitInline(tok.value, true);
  });

  flush();
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// ─────────────────────────────────────────────────────────────────────────────
// outline
// ─────────────────────────────────────────────────────────────────────────────

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\{\{[^}]*\}\}/g, ' ').replace(/\{%[^%]*%\}/g, ' ');
}

export function buildOutline(bodyHtml: string): DocumentSection[] {
  const found: DocumentSection[] = [];
  const push = (rawLabel: string, index: number) => {
    const label = stripTags(rawLabel).replace(/\s+/g, ' ').trim();
    if (label) found.push({ id: `s-${index}`, label, index });
  };

  const titleRe = /<div[^>]*\bdoc-title\b[^>]*>([\s\S]*?)<\/div>/gi;
  let m: RegExpExecArray | null;
  while ((m = titleRe.exec(bodyHtml)) !== null) push(m[1], m.index);

  const headingRe = /<p>\s*<b>\s*([IVXL]+\.\s*[^<]+?)\s*<\/b>/gi;
  while ((m = headingRe.exec(bodyHtml)) !== null) push(m[1], m.index);

  const seen = new Set<number>();
  return found
    .filter((s) => {
      if (seen.has(s.index)) return false;
      seen.add(s.index);
      return true;
    })
    .sort((a, b) => a.index - b.index);
}
