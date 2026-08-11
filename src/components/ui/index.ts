/**
 * frontend/src/components/ui/index.ts
 *
 * Barrel export for the unified design-system primitives.
 * Import from '../ui' (or './ui') rather than individual files.
 */

export { Button, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button';
export { Card, CardBody, CardTitle, CardActions, type CardProps } from './Card';
export { Modal, type ModalProps } from './Modal';
export {
  FormField,
  TextInput,
  SelectInput,
  TextArea,
  Toggle,
  type FormFieldProps,
  type TextInputProps,
  type SelectInputProps,
  type TextAreaProps,
  type ToggleProps,
} from './FormField';
export { DataTable, TableLoadingRow, TableEmptyRow, type DataTableProps } from './DataTable';
export { Alert, type AlertProps, type AlertVariant } from './Alert';
export { Badge, type BadgeProps, type BadgeVariant } from './Badge';
export { Stats, StatItem, type StatsProps, type StatItemProps } from './Stat';
export { PageHeader, type PageHeaderProps } from './PageHeader';
export { Spinner, LoadingBlock, type SpinnerProps, type LoadingBlockProps } from './Spinner';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { Pagination, type PaginationProps } from './Pagination';
export { ButtonGroup, type ButtonGroupProps, type ButtonGroupOption } from './ButtonGroup';
export { ThemeSelector, ThemeMenuList, type ThemeMenuListProps } from './ThemeSelector';
