/**
 * frontend/src/components/containers/CalendarContainer.tsx
 *
 * Calendar container — wires useCalendar() to the calendar presenters
 * and modals. All state and API calls live in hooks/useCalendar.ts.
 */

import { CalendarPresenter } from '../presenters/CalendarPresenter';
import { DayLeadsModal } from '../presenters/DayLeadsModal';
import { AddEventModal, type EventOwnerType } from '../presenters/AddEventModal';
import { EventCompletionModal } from '../presenters/EventCompletionModal';
import { canAccessAgents, canAccessBuyers, canAccessProspects, authState } from '../../lib/auth';
import { FollowUpModal } from '../presenters/FollowUpModal';
import { OfferModal } from '../presenters/OfferModal';
import { useCalendar } from '../../hooks/useCalendar';
import { useOfferModalTarget } from '../../hooks/useOfferModalTarget';
import { apiCreateHandoff, apiGetEligibleHandoffRecipients, apiSearchAgents, apiSearchBuyers, apiSearchLeads } from '../../api/client';
import { Alert } from '../ui';
import { useLocation, useSearch } from 'wouter-preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { CalendarDayItem, EligibleHandoffRecipient } from '../../lib/types';
import type { EventStatus } from '../../lib/types';

export function CalendarContainer() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const {
    year,
    month,
    data,
    selectedDayDate,
    selectedDayLeads,
    addEventDate,
    followUpEventId,
    followUpAgentId,
    followUpBuyerId,
    followUpInitialDate,
    followUpInitialTime,
    followUpInitialNotes,
    followUpAssignedOperatorId,
    followUpAssignedOperatorName,
    orgOperators,
    currentOperatorId,
    currentUsername,
    viewValue,
    setViewValue,
    canFilterCalendar,
    calendarViewOptions,
    offerTarget,
    setOfferTarget,
    offerSuccessMessage,
    actionError,
    onPrevMonth,
    onNextMonth,
    onDayClick,
    onCloseDayModal,
    openDate,
    handleOpenAddEvent,
    handleCloseAddEvent,
    handleAddEvent,
    handleCancelRecurring,
    handleReschedule,
    handleFollowUpSchedule,
    handleFollowUpClose,
    handleDeleteEvent,
    handleSetEventStatus,
    handleCompleteEvent,
    handleOfferSuccess,
    refresh,
  } = useCalendar();

  const [handoffRecipients, setHandoffRecipients] = useState<EligibleHandoffRecipient[]>([]);
  useEffect(() => {
    if (addEventDate === null || !canAccessProspects.value) return;
    let cancelled = false;
    apiGetEligibleHandoffRecipients()
      .then((res) => {
        if (!cancelled) setHandoffRecipients(res.items || []);
      })
      .catch(() => {
        if (!cancelled) setHandoffRecipients([]);
      });
    return () => {
      cancelled = true;
    };
  }, [addEventDate]);

  const handleAddEventWithHandoff = useCallback(
    async (
      leadId: string,
      eventTime: string,
      appointmentNotes: string,
      toOperatorId: string,
      requestNote: string,
    ): Promise<boolean> => {
      try {
        await apiCreateHandoff({
          lead_id: leadId,
          to_operator_id: toOperatorId,
          appointment_event_time: eventTime,
          appointment_notes: appointmentNotes,
          request_note: requestNote || null,
        });
        handleCloseAddEvent();
        await refresh();
        return true;
      } catch {
        return false;
      }
    },
    [handleCloseAddEvent, refresh],
  );

  const [completionTarget, setCompletionTarget] = useState<{ item: CalendarDayItem; status: 'Completed' | 'No Show' } | null>(null);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [completionSaving, setCompletionSaving] = useState(false);
  const completionTargetRef = useRef<{ item: CalendarDayItem; status: 'Completed' | 'No Show' } | null>(null);
  completionTargetRef.current = completionTarget;
  const completionRequestRef = useRef(0);

  // Timeline event deep links: /calendar?event=<id>&date=YYYY-MM-DD.
  // Managers/admins switch to their all-appointments view so a team event is
  // visible; the server still enforces Calendar visibility and permission.
  useEffect(() => {
    const params = new URLSearchParams(search || '');
    const eventId = params.get('event');
    const dateStr = params.get('date');
    if (!eventId || !dateStr) return;
    if (canFilterCalendar) setViewValue('all');
    openDate(dateStr);
  }, [search, canFilterCalendar, setViewValue, openDate]);

  // Team Oversight deep link: /calendar?scope=all selects the authorized
  // team/company all-appointments view; unauthorized/unknown scope params
  // safely fall back to the caller's own appointments (server still enforces).
  useEffect(() => {
    const params = new URLSearchParams(search || '');
    const scope = params.get('scope');
    const profileLoaded = Boolean(authState.value.profile);
    const stripScopeParam = () => {
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      if (!url.searchParams.has('scope')) return;
      url.searchParams.delete('scope');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    };
    if (scope === 'all' && canFilterCalendar) {
      setViewValue('all');
    } else if (scope === 'mine') {
      setViewValue('mine');
    } else if (scope) {
      setViewValue('mine');
      if (profileLoaded) stripScopeParam();
    }
  }, [search, canFilterCalendar, setViewValue]);

  // Authorization failures, reporting-scope revocations, or authoritative
  // refreshes that no longer contain the appointment must close restricted
  // completion detail and invalidate any in-flight confirmation callback.
  useEffect(() => {
    if (!completionTarget) return;
    let stillPresent = false;
    if (data) {
      for (const items of Object.values(data.days || {})) {
        if ((items || []).some((item) => item.id === completionTarget.item.id)) {
          stillPresent = true;
          break;
        }
      }
    }
    if (stillPresent) return;
    completionRequestRef.current += 1;
    setCompletionTarget(null);
    setCompletionError(null);
    setCompletionSaving(false);
  }, [data, completionTarget]);

  const handleViewChange = useCallback((value: string) => {
    setViewValue(value);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (value === 'all' && canFilterCalendar) url.searchParams.set('scope', 'all');
    else url.searchParams.delete('scope');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [setViewValue, canFilterCalendar]);

  const handleRequestStatus = useCallback((eventId: string, status: EventStatus) => {
    if (status === 'Completed' || status === 'No Show') {
      const item = selectedDayLeads.find((ev) => ev.id === eventId);
      if (item) {
        setCompletionError(null);
        setCompletionTarget({ item, status });
      }
      return;
    }
    handleSetEventStatus(eventId, status);
  }, [selectedDayLeads, handleSetEventStatus]);

  // Open the event's entity details: lead events go to the LeadDetail page
  // (/leads/:id); agent/buyer events deep-link to /agents?agent=<id> or
  // /buyers?buyer=<id>, where that page opens the entity's details modal
  // (neither has a dedicated detail route).
  const handleViewDetails = useCallback(
    (item: CalendarDayItem) => {
      if (item.buyer_id != null) {
        navigate(`/buyers?buyer=${encodeURIComponent(item.buyer_id)}`);
      } else if (item.agent_id != null) {
        navigate(`/agents?agent=${encodeURIComponent(item.agent_id)}`);
      } else if (item.lead_id) {
        navigate(`/leads/${encodeURIComponent(item.lead_id)}`);
      }
    },
    [navigate],
  );

  // Shared OfferModal prop-bag (PR 4 §8.4). A calendar event's owner is either
  // a lead (prospects flow) or an agent (agents flow); identity prefills from
  // the joined event data.
  const offerModalTarget = useOfferModalTarget(
    offerTarget
      ? {
          id:
            offerTarget.agent_id != null
              ? offerTarget.agent_id
              : offerTarget.lead_id || undefined,
          source: offerTarget.agent_id != null ? 'agents' : 'prospects',
          email: offerTarget.owner_email,
          sellerName: offerTarget.owner_name,
          agentName: offerTarget.agent_name,
          agentEmail: offerTarget.agent_email,
        }
      : null,
  );

  return (
    <div>
      <CalendarPresenter
        year={year}
        month={month}
        totalCount={data?.total_count ?? 0}
        dayCounts={data?.day_counts ?? {}}
        onPrevMonth={onPrevMonth}
        onNextMonth={onNextMonth}
        onDayClick={onDayClick}
        canFilter={canFilterCalendar}
        viewValue={viewValue}
        viewOptions={calendarViewOptions}
        onViewChange={handleViewChange}
        commitments={data?.commitments ?? []}
        commitmentsError={data?.commitments_error ?? null}
      />

      {selectedDayLeads.length > 0 && (
        <DayLeadsModal
          date={selectedDayDate!}
          leads={selectedDayLeads}
          onClose={onCloseDayModal}
          onReschedule={handleReschedule}
          onDeleteEvent={handleDeleteEvent}
          onSetEventStatus={handleRequestStatus}
          onCancelRecurring={handleCancelRecurring}
          onSendOffer={setOfferTarget}
          onAddEvent={() => handleOpenAddEvent(selectedDayDate!)}
          onViewDetails={handleViewDetails}
          currentOperatorId={currentOperatorId}
          currentUsername={currentUsername}
        />
      )}

      {completionTarget && (
        <EventCompletionModal
          item={completionTarget.item}
          status={completionTarget.status}
          assignees={orgOperators}
          defaultConductorId={currentOperatorId}
          saving={completionSaving}
          error={completionError}
          allowHandoffAfterComplete={canAccessProspects.value}
          onClose={() => {
            if (!completionSaving) {
              setCompletionTarget(null);
              setCompletionError(null);
            }
          }}
          onConfirm={async (payload) => {
            const target = completionTarget;
            if (!target) return;
            const requestId = ++completionRequestRef.current;
            setCompletionSaving(true);
            setCompletionError(null);
            const { open_handoff_after, ...completionPayload } = payload;
            const err = await handleCompleteEvent(target.item.id, target.status, completionPayload);
            if (requestId !== completionRequestRef.current) return;
            const stillCurrent = completionTargetRef.current?.item.id === target.item.id;
            setCompletionSaving(false);
            if (err) {
              if (stillCurrent) setCompletionError(err);
            } else if (stillCurrent) {
              const leadId = target.item.lead_id;
              setCompletionTarget(null);
              if (open_handoff_after && leadId) {
                navigate(`/leads/${encodeURIComponent(leadId)}?handoff=new`);
              }
            }
          }}
        />
      )}

      <AddEventModal
        isOpen={addEventDate !== null}
        date={addEventDate ?? ''}
        searchLeads={apiSearchLeads}
        searchAgents={apiSearchAgents}
        searchBuyers={apiSearchBuyers}
        allowedOwnerTypes={[
          ...(canAccessProspects.value ? (['lead'] as EventOwnerType[]) : []),
          ...(canAccessAgents.value ? (['agent'] as EventOwnerType[]) : []),
          ...(canAccessBuyers.value ? (['buyer'] as EventOwnerType[]) : []),
        ]}
        assignees={orgOperators}
        defaultAssigneeId={currentOperatorId}
        handoffRecipients={canAccessProspects.value ? handoffRecipients : []}
        onHandoffSubmit={canAccessProspects.value ? handleAddEventWithHandoff : undefined}
        onClose={handleCloseAddEvent}
        onSubmit={handleAddEvent}
      />

      {/* Rescheduling edits one existing occurrence — weekly recurrence is not
          offered here (the per-instance reschedule becomes an exception to the
          series pattern; whole-series cancel lives in the day modal). The
          assignee is immutable after creation (shown read-only). */}
      <FollowUpModal
        isOpen={followUpEventId !== null}
        leadId={followUpBuyerId || followUpAgentId ? null : followUpEventId}
        agentId={followUpAgentId}
        buyerId={followUpBuyerId}
        initialDate={followUpInitialDate}
        initialTime={followUpInitialTime}
        initialNotes={followUpInitialNotes}
        editingEventId={followUpEventId}
        allowRecurring={false}
        assignees={orgOperators}
        defaultAssigneeId={currentOperatorId}
        initialAssigneeId={followUpAssignedOperatorId}
        initialAssigneeName={followUpAssignedOperatorName}
        onClose={handleFollowUpClose}
        onSchedule={handleFollowUpSchedule}
      />

      {/* Send Offer straight from a calendar event. Lead events resolve the
          lead directly (prospects flow); agent events pass the agent id and
          use the backend's agents flow (find-or-create lead from the agent
          record). Identity fields prefill from the event's joined data and
          remain manually editable in the modal. */}
      <OfferModal
        isOpen={offerTarget !== null}
        {...offerModalTarget}
        agentId={offerTarget?.agent_id != null ? String(offerTarget.agent_id) : undefined}
        onClose={() => setOfferTarget(null)}
        onSuccess={handleOfferSuccess}
      />

      {/* Offer success toast */}
      {offerSuccessMessage && (
        <div class="toast toast-bottom toast-end z-50">
          <Alert variant="success" className="shadow-lg">
            {offerSuccessMessage}
          </Alert>
        </div>
      )}

      {/* Action failure toast (e.g. a failed whole-series cancel) */}
      {actionError && (
        <div class="toast toast-bottom toast-end z-50">
          <Alert variant="error" className="shadow-lg">
            {actionError}
          </Alert>
        </div>
      )}
    </div>
  );
}
