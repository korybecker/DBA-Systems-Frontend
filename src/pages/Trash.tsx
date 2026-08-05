import { useEffect, useState } from 'preact/hooks';
import {
  apiGetTrashedLeads,
  apiRestoreLead,
  apiPermanentDeleteLead,
  apiGetTrashedAgents,
  apiRestoreAgent,
  apiPermanentDeleteAgent,
  apiGetTrashedEvents,
  apiRestoreEvent,
  apiPermanentDeleteEvent,
} from '../api/client';
import type { Lead, Agent, TrashEvent } from '../lib/types';

type Section = 'leads' | 'prospects' | 'agents' | 'events';

export function Trash() {
  const [activeSection, setActiveSection] = useState<Section>('leads');

  return (
    <div class="space-y-4">
      <h1 class="text-3xl font-bold">Trash</h1>

      {/* Section Tabs */}
      <div class="tabs tabs-box">
        <button
          type="button"
          class={`tab ${activeSection === 'leads' ? 'tab-active' : ''}`}
          onClick={() => setActiveSection('leads')}
        >
          Leads
        </button>
        <button
          type="button"
          class={`tab ${activeSection === 'prospects' ? 'tab-active' : ''}`}
          onClick={() => setActiveSection('prospects')}
        >
          Prospects
        </button>
        <button
          type="button"
          class={`tab ${activeSection === 'agents' ? 'tab-active' : ''}`}
          onClick={() => setActiveSection('agents')}
        >
          Agents
        </button>
        <button
          type="button"
          class={`tab ${activeSection === 'events' ? 'tab-active' : ''}`}
          onClick={() => setActiveSection('events')}
        >
          Events
        </button>
      </div>

      {activeSection === 'leads' && <TrashedLeads showProspects={false} />}
      {activeSection === 'prospects' && <TrashedLeads showProspects={true} />}
      {activeSection === 'agents' && <TrashedAgents />}
      {activeSection === 'events' && <TrashedEvents />}
    </div>
  );
}

function TrashedLeads({ showProspects }: { showProspects: boolean }) {
  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const leads = allLeads.filter((l) =>
    showProspects ? l.kanban_stage === 'Prospect' : l.kanban_stage !== 'Prospect',
  );

  const fetchLeads = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGetTrashedLeads();
      setAllLeads(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch trashed leads');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeads();
  }, []);

  const handleRestore = async (id: string) => {
    try {
      await apiRestoreLead(id);
      setAllLeads((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore lead');
    }
  };

  const handlePermanentDelete = async (id: string) => {
    if (!confirm('Permanently delete this lead? This action cannot be undone.')) return;
    try {
      await apiPermanentDeleteLead(id);
      setAllLeads((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to permanently delete lead');
    }
  };

  if (loading) {
    return <div class="flex justify-center py-8"><span class="loading loading-spinner loading-lg"></span></div>;
  }

  if (error) {
    return <div class="alert alert-error"><span>{error}</span></div>;
  }

  if (leads.length === 0) {
    return <div class="text-center py-8 text-base-content/50">No trashed {showProspects ? 'prospects' : 'leads'}.</div>;
  }

  return (
    <div class="overflow-x-auto">
      <table class="table table-zebra">
        <thead>
          <tr>
            <th>Address</th>
            <th>Price</th>
            <th>Stage</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id}>
              <td>{lead.address}</td>
              <td>{lead.listed_price ? `$${lead.listed_price.toLocaleString()}` : '-'}</td>
              <td><span class="badge badge-ghost">{lead.kanban_stage}</span></td>
              <td class="flex gap-2">
                <button
                  type="button"
                  class="btn btn-success btn-xs"
                  onClick={() => handleRestore(lead.id)}
                >
                  Restore
                </button>
                <button
                  type="button"
                  class="btn btn-error btn-xs"
                  onClick={() => handlePermanentDelete(lead.id)}
                >
                  Delete Forever
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrashedAgents() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAgents = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGetTrashedAgents();
      setAgents(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch trashed agents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAgents();
  }, []);

  const handleRestore = async (id: string) => {
    try {
      await apiRestoreAgent(id);
      setAgents((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore agent');
    }
  };

  const handlePermanentDelete = async (id: string) => {
    if (!confirm('Permanently delete this agent? This action cannot be undone.')) return;
    try {
      await apiPermanentDeleteAgent(id);
      setAgents((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to permanently delete agent');
    }
  };

  if (loading) {
    return <div class="flex justify-center py-8"><span class="loading loading-spinner loading-lg"></span></div>;
  }

  if (error) {
    return <div class="alert alert-error"><span>{error}</span></div>;
  }

  if (agents.length === 0) {
    return <div class="text-center py-8 text-base-content/50">No trashed agents.</div>;
  }

  return (
    <div class="overflow-x-auto">
      <table class="table table-zebra">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <td>{agent.full_name}</td>
              <td>{agent.email}</td>
              <td>{agent.phone}</td>
              <td class="flex gap-2">
                <button
                  type="button"
                  class="btn btn-success btn-xs"
                  onClick={() => handleRestore(agent.id)}
                >
                  Restore
                </button>
                <button
                  type="button"
                  class="btn btn-error btn-xs"
                  onClick={() => handlePermanentDelete(agent.id)}
                >
                  Delete Forever
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrashedEvents() {
  const [events, setEvents] = useState<TrashEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEvents = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGetTrashedEvents();
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch trashed events');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const handleRestore = async (id: string) => {
    try {
      await apiRestoreEvent(id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore event');
    }
  };

  const handlePermanentDelete = async (id: string) => {
    if (!confirm('Permanently delete this event? This action cannot be undone.')) return;
    try {
      await apiPermanentDeleteEvent(id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to permanently delete event');
    }
  };

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    const h = String(d.getUTCHours()).padStart(2, '0');
    const m = String(d.getUTCMinutes()).padStart(2, '0');
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${h}:${m}`;
  };

  if (loading) {
    return <div class="flex justify-center py-8"><span class="loading loading-spinner loading-lg"></span></div>;
  }

  if (error) {
    return <div class="alert alert-error"><span>{error}</span></div>;
  }

  if (events.length === 0) {
    return <div class="text-center py-8 text-base-content/50">No trashed events.</div>;
  }

  return (
    <div class="overflow-x-auto">
      <table class="table table-zebra">
        <thead>
          <tr>
            <th>Date/Time</th>
            <th>Notes</th>
            <th>Type</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>{formatDateTime(event.event_time)}</td>
              <td>{event.notes}</td>
              <td>
                {event.lead_id ? (
                  <span class="badge badge-outline badge-sm">Lead Follow-up</span>
                ) : (
                  <span class="badge badge-outline badge-sm">Agent Meeting</span>
                )}
              </td>
              <td class="flex gap-2">
                <button
                  type="button"
                  class="btn btn-success btn-xs"
                  onClick={() => handleRestore(event.id)}
                >
                  Restore
                </button>
                <button
                  type="button"
                  class="btn btn-error btn-xs"
                  onClick={() => handlePermanentDelete(event.id)}
                >
                  Delete Forever
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
