/**
 * frontend/src/components/common/AcademyMarkdown.tsx
 *
 * Lightweight, safe Markdown-subset renderer for DBA Academy text lessons.
 * Supports headings, paragraphs, lists, tables, images, links, blockquotes,
 * inline bold/code — rendered as Preact elements (zero innerHTML sinks) and
 * only http(s) URLs are allowed for links/images.
 */

import type { ComponentChildren } from 'preact';

function safeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!/^https?:\/\//i.test(value)) return null;
  return value;
}

function renderInline(text: string, keyPrefix: string): ComponentChildren[] {
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\))/g;
  const parts: ComponentChildren[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={key} class="bg-base-200 px-1 rounded">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('![')) {
      const m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      const url = m ? safeUrl(m[2]) : null;
      if (url) {
        parts.push(
          <img
            key={key}
            src={url}
            alt={m?.[1] || ''}
            class="my-3 rounded-box max-h-96 w-auto max-w-full"
            loading="lazy"
          />,
        );
      } else {
        parts.push(m?.[1] || token);
      }
    } else {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const url = m ? safeUrl(m[2]) : null;
      if (url && m) {
        parts.push(
          <a key={key} href={url} target="_blank" rel="noopener noreferrer" class="link link-primary">
            {m[1]}
          </a>,
        );
      } else {
        parts.push(m?.[1] || token);
      }
    }
    last = tokenRe.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function isBlockStart(line: string): boolean {
  return (
    /^#{1,4}\s+/.test(line) ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+\.\s+/.test(line) ||
    /^>\s?/.test(line) ||
    /^\|/.test(line) ||
    /^```/.test(line)
  );
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function AcademyMarkdown({
  content,
  className = '',
}: {
  content: string;
  className?: string;
}) {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: ComponentChildren[] = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const key = `h-${blockIdx++}`;
      const children = renderInline(heading[2], key);
      if (level === 1) blocks.push(<h1 key={key} class="text-2xl font-bold mt-6 mb-3">{children}</h1>);
      else if (level === 2) blocks.push(<h2 key={key} class="text-xl font-bold mt-6 mb-3">{children}</h2>);
      else if (level === 3) blocks.push(<h3 key={key} class="text-lg font-semibold mt-4 mb-2">{children}</h3>);
      else blocks.push(<h4 key={key} class="text-base font-semibold mt-3 mb-1">{children}</h4>);
      i++;
      continue;
    }

    if (/^```/.test(line)) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !/^```/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre key={`code-${blockIdx++}`} class="bg-base-200 rounded-box p-3 overflow-x-auto text-sm my-3">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`quote-${blockIdx++}`}
          class="border-l-4 border-primary/50 bg-base-200/60 rounded-r-box px-4 py-2 my-3 text-sm"
        >
          {renderInline(quoteLines.join(' '), `q-${blockIdx}`)}
        </blockquote>,
      );
      continue;
    }

    if (/^\|/.test(line)) {
      const tableLines: string[] = [];
      while (i < lines.length && /^\|/.test(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }
      const rows = tableLines.map(splitRow);
      const hasHeader = rows.length >= 2 && rows[1].every((cell) => /^:?-+:?$/.test(cell) || cell === '');
      const header = hasHeader ? rows[0] : null;
      const bodyRows = hasHeader ? rows.slice(2) : rows;
      blocks.push(
        <div key={`table-${blockIdx++}`} class="overflow-x-auto my-4">
          <table class="table table-sm">
            {header && (
              <thead>
                <tr>
                  {header.map((cell, ci) => (
                    <th key={ci}>{renderInline(cell, `th-${blockIdx}-${ci}`)}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderInline(cell, `td-${blockIdx}-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${blockIdx++}`} class="list-disc pl-6 my-3 space-y-1">
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item, `ul-${blockIdx}-${ii}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${blockIdx++}`} class="list-decimal pl-6 my-3 space-y-1">
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item, `ol-${blockIdx}-${ii}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length === 0) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`p-${blockIdx++}`} class="my-3 leading-relaxed">
        {renderInline(paraLines.join(' '), `p-${blockIdx}`)}
      </p>,
    );
  }

  return <div class={`academy-markdown ${className}`}>{blocks}</div>;
}
