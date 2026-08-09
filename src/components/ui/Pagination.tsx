/**
 * frontend/src/components/ui/Pagination.tsx
 *
 * Standardized pagination control wrapping DaisyUI `join` classes.
 * Renders nothing when there is only one page (matching prior behavior).
 */

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
  class?: string;
}

export function Pagination({ page, totalPages, onPageChange, className = '', class: classAttr = '' }: PaginationProps) {
  if (totalPages <= 1) return null;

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
      <span class="join-item btn btn-sm btn-disabled">
        Page {page} of {totalPages}
      </span>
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
