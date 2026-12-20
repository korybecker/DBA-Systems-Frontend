/**
 * frontend/src/components/common/SmsBatchComposer.tsx
 *
 * Reusable batch-text modal: audience checkboxes (Prospects / Agents /
 * Buyers) each with a source picker (campaign list for prospect/agent,
 * market/state for buyers), the registered campaign templates (filtered to
 * the selected audiences), a variable preview, a live recipient count
 * (<= 1000) and custom-body character count (<= SMS_BODY_MAX), and a
 * Confirm & Send that surfaces the 202 result (queued/skipped table).
 *
 * Used by the Messages page and by the No-Answer-list "Batch Text" buttons
 * (Prospects / Agents / Buyers pages), which prefill audience + list_id +
 * template. Pure UI — the send call comes from the owning hook.
 */

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
  apiGetAgents,
  apiGetBuyers,
  apiGetCampaignLists,
  apiGetLeadsFiltered,
  apiGetMarkets,
  type CampaignList,
  type SmsBatchRecipient,
  type SmsBatchResult,
  type SmsTemplateKey,
} from '../../api/client';
import type { Agent, Buyer, Lead, Market } from '../../lib/types';
import { SMS_BODY_MAX } from '../../lib/smsLimits';
import { allSmsTemplates } from '../../lib/smsTemplates';
import {
  Alert,
  Badge,
  Button,
  Modal,
  Toggle,
} from '../ui';

export const BATCH_RECIPIENT_CAP = 1000;

export interface SmsBatchComposerProps {
  open: boolean;
  onClose: () => void;
  onSend: (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
    listIds?: string[],
  ) => Promise<SmsBatchResult>;
  busy?: boolean;
  /** External send error (set by the owning hook on thrown sends). */
  error?: string | null;
  /** Prefill from the No-Answer-list buttons / Buyers page toolbar. */
  prefill?: {
    audience?: 'prospect' | 'agent' | 'buyer';
    listId?: string;
    templateKey?: SmsTemplateKey;
  };
}

type AudienceKind = 'prospect' | 'agent' | 'buyer';

const LIST_FETCH_PAGE = 100;

/** Safe explanation for a skipped recipient reason (never includes PII). */
export function skipReasonExplanation(reason: string): string {
  switch (reason) {
    case 'dnc':
      return 'opted out — texting and calling are blocked';
    case 'suppressed':
      return 'suppressed or on the do-not-contact list';
    case 'no_phone':
      return 'no valid phone number on file';
    case 'not_found':
      return 'contact not available to your organization';
    case 'scope':
      return 'outside your dialer scope';
    default:
      return 'not eligible for this campaign';
  }
}

export function SmsBatchComposer({
  open,
  onClose,
  onSend,
  busy = false,
  error = null,
  prefill,
}: SmsBatchComposerProps) {
  // ── Audience selection ─────────────────────────────────────────────────
  const [selectedKinds, setSelectedKinds] = useState<Record<AudienceKind, boolean>>({
    prospect: false,
    agent: false,
    buyer: false,
  });
  const [prospectListId, setProspectListId] = useState<string>('');
  const [agentListId, setAgentListId] = useState<string>('');
  const [buyerMarket, setBuyerMarket] = useState<string>('');

  // ── Source data ────────────────────────────────────────────────────────
  const [prospectLists, setProspectLists] = useState<CampaignList[]>([]);
  const [agentLists, setAgentLists] = useState<CampaignList[]>([]);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [prospects, setProspects] = useState<Lead[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ── Template / body ────────────────────────────────────────────────────
  const [templateKey, setTemplateKey] = useState<SmsTemplateKey | null>(
    prefill?.templateKey ?? 'homeowner_offer',
  );
  const [useCustomBody, setUseCustomBody] = useState(false);
  const [customBody, setCustomBody] = useState('');

  // ── Result surface ─────────────────────────────────────────────────────
  const [result, setResult] = useState<SmsBatchResult | null>(null);

  // Live registry (signal read in render → re-renders when an admin edits a
  // template). Falls back to the static seed until the first fetch settles.
  const templates = allSmsTemplates();

  const fetchListMembers = useCallback(
    async (kind: AudienceKind, listId: string): Promise<Array<{ id: string }>> => {
      const members: Array<{ id: string }> = [];
      for (let page = 1; page <= 10; page += 1) {
        if (kind === 'prospect') {
          const data = await apiGetLeadsFiltered({ list_id: listId, page, per_page: LIST_FETCH_PAGE });
          members.push(...data.items);
          if (members.length >= data.total) break;
        } else {
          const data = await apiGetAgents({ list_id: listId, page, per_page: LIST_FETCH_PAGE });
          members.push(...data.items);
          if (members.length >= data.total) break;
        }
      }
      return members;
    },
    [],
  );

  // Load source pickers on open + apply the prefill.
  useEffect(() => {
    if (!open) return;
    setLoadError(null);
    setResult(null);
    setSelectedKinds({
      prospect: prefill?.audience === 'prospect',
      agent: prefill?.audience === 'agent',
      buyer: prefill?.audience === 'buyer',
    });
    if (prefill?.listId) {
      if (prefill.audience === 'prospect') setProspectListId(prefill.listId);
      if (prefill.audience === 'agent') setAgentListId(prefill.listId);
    }
    setTemplateKey(prefill?.templateKey ?? 'homeowner_offer');

    const load = async () => {
      try {
        const [plists, alists, mkt] = await Promise.all([
          apiGetCampaignLists('PROSPECT').catch(() => []),
          apiGetCampaignLists('AGENT').catch(() => []),
          apiGetMarkets().catch(() => []),
        ]);
        setProspectLists(plists ?? []);
        setAgentLists(alists ?? []);
        setMarkets(mkt ?? []);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load audience sources.');
      }
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Load recipients for the selected sources.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const loadRecipients = async () => {
      setLoadError(null);
      try {
        if (selectedKinds.prospect && prospectListId) {
          const members = await fetchListMembers('prospect', prospectListId);
          if (!cancelled) setProspects(members as Lead[]);
        } else if (!cancelled) {
          setProspects([]);
        }
        if (selectedKinds.agent && agentListId) {
          const members = await fetchListMembers('agent', agentListId);
          if (!cancelled) setAgents(members as Agent[]);
        } else if (!cancelled) {
          setAgents([]);
        }
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Failed to load recipients.');
      }
    };
    void loadRecipients();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKinds.prospect, selectedKinds.agent, prospectListId, agentListId]);

  // Buyers load once on open (admin page sizes are small); market filter
  // applied client-side against buyer_markets.
  useEffect(() => {
    if (!open || !selectedKinds.buyer) return;
    let cancelled = false;
    apiGetBuyers({ per_page: BATCH_RECIPIENT_CAP })
      .then((data) => {
        if (!cancelled) setBuyers(data.items ?? []);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Failed to load buyers.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKinds.buyer]);

  // ── Derived recipient list (deduped, capped) ───────────────────────────
  const recipients = useMemo<SmsBatchRecipient[]>(() => {
    const out: SmsBatchRecipient[] = [];
    const seen = new Set<string>();
    const push = (kind: AudienceKind, id: string) => {
      const key = `${kind}:${id}`;
      if (seen.has(key) || out.length >= BATCH_RECIPIENT_CAP) return;
      seen.add(key);
      out.push({ kind, entity_id: id });
    };

    if (selectedKinds.prospect) {
      for (const p of prospects) push('prospect', p.id);
    }
    if (selectedKinds.agent) {
      for (const a of agents) push('agent', a.id);
    }
    if (selectedKinds.buyer) {
      const filtered = buyerMarket
        ? buyers.filter((b) =>
            (b.markets ?? []).some(
              (m) =>
                (m.city ? `${m.city}, ${m.state}` : m.state) === buyerMarket ||
                m.state === buyerMarket,
            ),
          )
        : buyers;
      for (const b of filtered) push('buyer', b.id);
    }
    return out;
  }, [selectedKinds, prospects, agents, buyers, buyerMarket]);

  // ── Template filtering by selected audience ────────────────────────────
  // Only copy written for a selected recipient kind is offered; with no
  // audience chosen the full set stays visible (so the operator can preview).
  const visibleTemplates = useMemo(() => {
    const kinds = (Object.keys(selectedKinds) as AudienceKind[]).filter(
      (k) => selectedKinds[k],
    );
    if (kinds.length === 0) return templates;
    return templates.filter((t) => kinds.includes(t.audience));
  }, [selectedKinds, templates]);

  // Keep the selected template valid for the audience: when the current key is
  // filtered out (audience toggled), fall back to the first visible template.
  useEffect(() => {
    if (useCustomBody) return;
    if (templateKey && visibleTemplates.some((t) => t.key === templateKey)) return;
    setTemplateKey(visibleTemplates[0]?.key ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTemplates, useCustomBody]);

  const selectedTemplate = templates.find((t) => t.key === templateKey) ?? null;
  const templateKeyLabel = templateKey
    ? templates.find((t) => t.key === templateKey)?.label
    : null;

  const confirmSend = async () => {
    if (recipients.length === 0 || busy) return;
    try {
      // The source lists back the "Texted" tag: the backend stamps them
      // last_texted_at when the batch queues.
      const listIds = [prospectListId, agentListId].filter(Boolean);
      const res = await onSend(
        useCustomBody ? null : templateKey,
        recipients,
        useCustomBody ? customBody : undefined,
        listIds,
      );
      setResult(res);
    } catch {
      // Error surfaced by the owning hook.
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Batch Text"
      maxWidth="lg"
      lockClose={busy}
      testId="sms-batch-composer"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={recipients.length === 0 || busy}
            loading={busy}
            onClick={confirmSend}
            data-testid="batch-confirm-button"
          >
            Confirm & Send ({recipients.length})
          </Button>
        </>
      }
    >
      <div class="flex flex-col gap-4">
        {(loadError || error) && (
          <Alert variant="error" className="text-sm" role="alert">
            {error ?? loadError}
          </Alert>
        )}

        {/* ── Audience picker ─────────────────────────────────────────── */}
        <section>
          <h4 class="font-semibold text-sm text-base-content/80 mb-2">Audience</h4>
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <Toggle
                label="Prospects"
                checked={selectedKinds.prospect}
                onChange={(v) => setSelectedKinds((s) => ({ ...s, prospect: v }))}
                size="sm"
                testId="audience-prospect-toggle"
              />
              {selectedKinds.prospect && (
                <select
                  class="select select-bordered select-sm min-w-56"
                  value={prospectListId}
                  onChange={(e: any) => setProspectListId(e.currentTarget.value)}
                  aria-label="Prospect campaign list"
                  data-testid="audience-prospect-list"
                >
                  <option value="">Select a list…</option>
                  {prospectLists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <Toggle
                label="Agents"
                checked={selectedKinds.agent}
                onChange={(v) => setSelectedKinds((s) => ({ ...s, agent: v }))}
                size="sm"
                testId="audience-agent-toggle"
              />
              {selectedKinds.agent && (
                <select
                  class="select select-bordered select-sm min-w-56"
                  value={agentListId}
                  onChange={(e: any) => setAgentListId(e.currentTarget.value)}
                  aria-label="Agent campaign list"
                  data-testid="audience-agent-list"
                >
                  <option value="">Select a list…</option>
                  {agentLists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <Toggle
                label="Buyers"
                checked={selectedKinds.buyer}
                onChange={(v) => setSelectedKinds((s) => ({ ...s, buyer: v }))}
                size="sm"
                testId="audience-buyer-toggle"
              />
              {selectedKinds.buyer && (
                <select
                  class="select select-bordered select-sm min-w-56"
                  value={buyerMarket}
                  onChange={(e: any) => setBuyerMarket(e.currentTarget.value)}
                  aria-label="Buyer market"
                  data-testid="audience-buyer-market"
                >
                  <option value="">All markets</option>
                  {[...markets]
                    .sort((a, b) => a.city.localeCompare(b.city))
                    .map((m) => (
                      <option key={m.id} value={`${m.city}, ${m.state}`}>
                        {m.city}, {m.state}
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>
        </section>

        {/* ── Template / body ─────────────────────────────────────────── */}
        <section>
          <h4 class="font-semibold text-sm text-base-content/80 mb-2">Message</h4>
          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <Toggle
                label="Use custom text"
                checked={useCustomBody}
                onChange={setUseCustomBody}
                size="sm"
                testId="custom-body-toggle"
              />
              {!useCustomBody && (
                <select
                  class="select select-bordered select-sm min-w-64 flex-1"
                  value={templateKey ?? ''}
                  onChange={(e: any) => setTemplateKey(e.currentTarget.value as SmsTemplateKey)}
                  aria-label="Campaign template"
                  data-testid="batch-template-picker"
                >
                  {visibleTemplates.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {useCustomBody ? (
              <div class="flex flex-col gap-1">
                <textarea
                  class="textarea textarea-bordered textarea-sm w-full"
                  rows={3}
                  maxLength={SMS_BODY_MAX}
                  value={customBody}
                  onInput={(e: any) => setCustomBody(e.currentTarget.value)}
                  placeholder="Type the batch message (per-recipient spintax allowed)…"
                  data-testid="batch-custom-body"
                ></textarea>
                <span
                  class="text-xs self-end tabular-nums text-base-content/50"
                  data-testid="batch-custom-body-counter"
                >
                  {customBody.length}/{SMS_BODY_MAX}
                </span>
              </div>
            ) : (
              selectedTemplate && (
                <div class="rounded-box border border-base-300 bg-base-200/50 p-3 text-xs text-base-content/80" data-testid="template-preview">
                  <p class="font-semibold text-base-content/90 mb-1">{templateKeyLabel}</p>
                  <p class="whitespace-pre-wrap">{selectedTemplate.body}</p>
                  <p class="text-base-content/50 mt-1">
                    {'Variables ({{agent_name}}, {{property_address}}, …) are substituted per recipient before spintax on the server.'}
                  </p>
                </div>
              )
            )}
          </div>
        </section>

        {/* ── Recipient count + result ────────────────────────────────── */}
        <div class="flex items-center gap-2 text-sm">
          <Badge variant={recipients.length > BATCH_RECIPIENT_CAP ? 'error' : 'neutral'}>
            {recipients.length} recipient{recipients.length !== 1 ? 's' : ''}
          </Badge>
          <span class="text-xs text-base-content/50">(max {BATCH_RECIPIENT_CAP})</span>
        </div>

        {result && (
          <Alert variant={result.skipped_count > 0 ? 'warning' : 'success'} className="text-sm" testId="batch-result">
            Queued {result.queued_count} text{result.queued_count !== 1 ? 's' : ''}.
            {result.skipped_count > 0 && (
              <div class="mt-2">
                <p class="font-semibold">{result.skipped_count} skipped:</p>
                <ul class="list-disc ml-5 text-xs">
                  {result.skipped.map((s) => (
                    <li key={`${s.kind}:${s.entity_id}`}>
                      {s.kind}: {s.entity_id} — {s.reason} ({skipReasonExplanation(s.reason)})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
