/**
 * frontend/src/components/containers/ContactTimelineContainer.tsx
 *
 * Wires useContactTimeline to the shared ContactTimeline presenter. Embedded
 * inside existing contact detail surfaces (AgentDetailsModal,
 * BuyerDetailsModal, BuyerProfile, LeadDetail) so no global activity feed or
 * duplicate contact lookup is introduced.
 */

import { useContactTimeline } from '../../hooks/useContactTimeline';
import type { ContactType } from '../../lib/timeline';
import { ContactTimeline } from '../presenters/ContactTimeline';

interface ContactTimelineContainerProps {
  contactType: ContactType;
  contactId: string | null | undefined;
  testId?: string;
}

export function ContactTimelineContainer({
  contactType,
  contactId,
  testId,
}: ContactTimelineContainerProps) {
  const timeline = useContactTimeline(contactType, contactId);
  if (!contactId) return null;
  return <ContactTimeline timeline={timeline} testId={testId} />;
}
