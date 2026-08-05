/**
 * frontend/src/pages/Calendar.tsx
 *
 * Calendar page component.
 * Delegates to CalendarContainer for data fetching and state management.
 */

import { CalendarContainer } from '../components/containers/CalendarContainer';

export function CalendarPage() {
  return <CalendarContainer />;
}
