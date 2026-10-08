/**
 * frontend/src/hooks/useOfferDocumentEditor.ts
 *
 * Per-generation document editor state for the offer modal. Loads the
 * UNTOUCHED base template for the selected contract type (via
 * apiGetOfferTemplateSource), isolates the editable body from the static
 * <head> (styles/meta), and exposes a readable, reformatted body for a plain
 * textarea.
 *
 * The edited copy is never saved anywhere: it rides along on the single next
 * draft/send/preview request as `custom_html` and is rendered for that one
 * document only. The base template file stays the original. Manager/admin
 * capability — the caller decides whether to expose it.
 *
 * Reformatting is display-only (lib/documentTemplate.ts): the head is retained
 * verbatim and the body is re-indented without changing the rendered text, so
 * the generated PDF is unaffected.
 */

import { useCallback, useMemo, useState } from 'preact/hooks';
import {
  apiGetOfferTemplateSource,
  type OfferTemplateSourceRequest,
} from '../api/client';
import {
  buildOutline,
  prettyPrintBody,
  recombine,
  splitTemplate,
  type DocumentSection,
  type TemplateParts,
} from '../lib/documentTemplate';

export interface UseOfferDocumentEditorResult {
  /** Whether the editor panel should be shown (operator opened it). */
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** True while the base template source is being fetched. */
  isLoading: boolean;
  /** Resolved contract_templates.template_key of the loaded base. */
  templateKey: string;
  error: string | null;
  /** Fetch the base template for the given deal configuration and open. */
  load: (body: OfferTemplateSourceRequest) => Promise<void>;
  /** Discard edits and restore the (reformatted) base body. */
  reset: () => void;
  /** True when the working body differs from the base body. */
  isCustomized: boolean;
  /** Editable body HTML (base reformatted on load; the operator's copy after). */
  bodyHtml: string;
  setBodyHtml: (html: string) => void;
  /** Jump-to-section list derived from the body headings. */
  sections: DocumentSection[];
  /** Static, read-only <head> (page setup + styles), retained verbatim. */
  headHtml: string;
  /** Full document (head + body + tail) sent as custom_html. */
  customHtml: string;
}

export function useOfferDocumentEditor(): UseOfferDocumentEditorResult {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [parts, setParts] = useState<TemplateParts | null>(null);
  const [baseBody, setBaseBody] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (body: OfferTemplateSourceRequest) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiGetOfferTemplateSource(body);
      const split = splitTemplate(res.html_content);
      const pretty = prettyPrintBody(split.body);
      setParts(split);
      setBaseBody(pretty);
      setBodyHtml(pretty);
      setTemplateKey(res.template_key);
      setIsOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load the base template.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setBodyHtml(baseBody);
  }, [baseBody]);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const customHtml = useMemo(
    () => (parts ? recombine(parts, bodyHtml) : ''),
    [parts, bodyHtml],
  );

  const sections = useMemo(() => (bodyHtml ? buildOutline(bodyHtml) : []), [bodyHtml]);

  return {
    isOpen,
    open,
    close,
    isLoading,
    templateKey,
    error,
    load,
    reset,
    isCustomized: baseBody !== '' && bodyHtml !== baseBody,
    bodyHtml,
    setBodyHtml,
    sections,
    headHtml: parts ? parts.head : '',
    customHtml,
  };
}
