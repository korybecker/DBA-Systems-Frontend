/**
 * frontend/src/pages/Documents.tsx
 *
 * Global Documents registry page (/documents): Execution → Documents.
 * Thin route entry — all state/fetch/pagination + filters live in
 * hooks/useDocuments.ts; pure UI lives in presenters/DocumentsPresenter.tsx.
 */

import { DocumentsPresenter } from '../components/presenters/DocumentsPresenter';
import { useDocuments } from '../hooks/useDocuments';

export function Documents() {
  const docs = useDocuments();
  return <DocumentsPresenter {...docs} />;
}
