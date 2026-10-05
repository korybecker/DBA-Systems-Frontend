/**
 * frontend/src/components/ui/Pagination.tsx
 *
 * Standardized pagination control wrapping DaisyUI `join` classes.
 * Renders nothing when there is only one page (matching prior behavior).
 *
 * Includes a "jump to page" number input between the Prev/Next buttons: the
 * committed value is clamped to 1..totalPages, and Enter/blur both commit —
 * the familiar pattern for large result sets where stepping page-by-page is
 * impractical.
 */

import { useEffect, useState } from 'preact/hooks';

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
  class?: string;
}

export function Pagination({ page, totalPages, onPageChange, className = '', class: classAttr = '' }: PaginationProps) {
  const [pageInput, setPageInput] = useState(String(page));

  // Sync the input with the canonical page whenever it changes from outside
  // (Prev/Next, a list/filter switch resets to page 1) so the field never
  // shows a stale number.
  useEffect(() => {
    setPageInput(String(page));
  }, [page]);

  if (totalPages <= 1) return null;

  const commit = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(page));
      return;
    }
    const next = Math.min(Math.max(1, parsed), totalPages);
    setPageInput(String(next));
    if (next !== page) onPageChange(next);
  };

  return (
    <div class={`join ${className} ${classAttr}`}>
      <button
        type="button"
        class="join-item btn btn-sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Prev
      </button>
      <label class="join-item btn btn-sm gap-2 font-normal cursor-default" data-testid="page-jump">
        <span class="hidden sm:inline">Page</span>
        <input
          type="number"
          min={1}
          max={totalPages}
          inputMode="numeric"
          aria-label="Page number"
          data-testid="page-jump-input"
          class="input input-bordered input-xs w-14 text-center"
          value={pageInput}
          onInput={(e: any) => setPageInput(e.currentTarget.value)}
          onKeyDown={(e: any) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
          }}
          onBlur={commit}
        />
        <span class="text-xs opacity-60 whitespace-nowrap">of {totalPages}</span>
      </label>
      <button
        type="button"
        class="join-item btn btn-sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>
    </div>
  );
}
