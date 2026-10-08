/**
 * frontend/src/hooks/useOfferDocumentEditor.ts
 *
 * Per-generation document editor state for the offer modal. Loads the
 * UNTOUCHED base template for the selected contract type (via
 * apiGetOfferTemplateSource) and tracks the operator's edited copy.
 *
 * The edited copy is never saved anywhere: it rides along on the single
 * next draft/send/preview request as `custom_html` and is rendered for that
 * one document only. The base template file stays the original. Manager/admin
 * capability — the caller decides whether to expose it.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiGetOfferTemplateSource,
  type OfferTemplateSourceRequest,
} from '../api/client';

export interface UseOfferDocumentEditorResult {
  /** Whether the editor panel should be shown (operator opened it). */
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** True while the base template source is being fetched. */
  isLoading: boolean;
  /** Untouched base template source (for "reset to original"). */
  baseHtml: string;
  /** The operator's working copy; what gets sent as custom_html. */
  customHtml: string;
  setCustomHtml: (html: string) => void;
  /** Resolved contract_templates.template_key of the loaded base. */
  templateKey: string;
  error: string | null;
  /** Fetch the base template for the given deal configuration and open. */
  load: (body: OfferTemplateSourceRequest) => Promise<void>;
  /** Discard edits and restore the base template. */
  reset: () => void;
  /** True when the working copy differs from the base template. */
  isCustomized: boolean;
}

export function useOfferDocumentEditor(): UseOfferDocumentEditorResult {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [baseHtml, setBaseHtml] = useState('');
  const [customHtml, setCustomHtml] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (body: OfferTemplateSourceRequest) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiGetOfferTemplateSource(body);
      setBaseHtml(res.html_content);
      setCustomHtml(res.html_content);
      setTemplateKey(res.template_key);
      setIsOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load the base template.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setCustomHtml(baseHtml);
  }, [baseHtml]);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  return {
    isOpen,
    open,
    close,
    isLoading,
    baseHtml,
    customHtml,
    setCustomHtml,
    templateKey,
    error,
    load,
    reset,
    isCustomized: baseHtml !== '' && customHtml !== baseHtml,
  };
}
