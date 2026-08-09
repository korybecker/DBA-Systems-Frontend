/**
 * frontend/src/components/ui/DataTable.tsx
 *
 * Standardized data-table primitives wrapping DaisyUI `table` classes.
 * DataTable enforces the canonical zebra/pin-rows styling and optional
 * framed (rounded-box shadow) container; TableLoadingRow / TableEmptyRow
 * standardize the two non-data body states used across the app.
 */

import type { ComponentChildren } from 'preact';

export interface DataTableProps {
  /** Contents of the header row (the <th> cells). */
  head: ComponentChildren;
  /** Body rows. */
  children: ComponentChildren;
  /** Wrap the table in the canonical bg-base-100 rounded-box shadow frame. */
  framed?: boolean;
  /** Pin the header row while scrolling. */
  pinRows?: boolean;
  /** Zebra striping (default true). */
  zebra?: boolean;
  className?: string;
  class?: string;
  testId?: string;
}

export function DataTable({
  head,
  children,
  framed = false,
  pinRows = false,
  zebra = true,
  className = '',
  class: classAttr = '',
  testId,
}: DataTableProps) {
  const table = (
    <table
      class={`table ${zebra ? 'table-zebra' : ''} ${pinRows ? 'table-pin-rows' : ''} w-full ${className} ${classAttr}`}
    >
      <thead>
        <tr>{head}</tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );

  if (framed) {
    return (
      <div class="bg-base-100 rounded-box shadow overflow-x-auto w-full" data-testid={testId}>
        {table}
      </div>
    );
  }
  return (
    <div class="overflow-x-auto" data-testid={testId}>
      {table}
    </div>
  );
}

export function TableLoadingRow({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} class="text-center py-12">
        <span class="loading loading-spinner loading-md"></span>
      </td>
    </tr>
  );
}

export function TableEmptyRow({
  colSpan,
  message,
}: {
  colSpan: number;
  message: ComponentChildren;
}) {
  return (
    <tr>
      <td colSpan={colSpan} class="text-center py-12 text-base-content/50">
        {message}
      </td>
    </tr>
  );
}
