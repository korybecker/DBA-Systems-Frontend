/**
 * frontend/src/components/presenters/ContractDefaultsPanel.tsx
 *
 * Presenters for per-org contract defaults (earnest money, closing terms,
 * due-diligence days, flip window) stored in contract_templates.defaults_json.
 * ADMIN-only; reached via Account Settings' Contract Defaults tab or the
 * Team page's adjacent admin section. Pure presenter — all I/O in
 * hooks/useContractTemplates.ts.
 */

import { useEffect, useState } from 'preact/hooks';
import type { ContractTemplate } from '../../api/client';
import type { UseContractTemplatesResult } from '../../hooks/useContractTemplates';
import { useDisclosure } from '../../hooks/useDisclosure';
import { formatPrice } from '../../lib/format';
import { Alert, Badge, Button, Card, CardBody, CardTitle, DataTable, FormField, Modal, TableEmptyRow, TableLoadingRow, TextInput } from '../ui';

function parseDefaults(t: ContractTemplate): Record<string, unknown> {
  try {
    const v = t.defaults_json ? JSON.parse(t.defaults_json) : {};
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function displayDefaults(t: ContractTemplate): string {
  const d = parseDefaults(t);
  const parts: string[] = [];
  if (d.earnest_money != null) parts.push(`Earnest ${formatPrice(Number(d.earnest_money))}`);
  if (d.closing_days != null) parts.push(`Close ${d.closing_days}d`);
  if (d.due_diligence_days != null) parts.push(`DD ${d.due_diligence_days}d`);
  if (d.flip_days != null) parts.push(`Flip ${d.flip_days}d`);
  return parts.length ? parts.join(' · ') : '—';
}

interface EditorState {
  template: ContractTemplate;
  earnest_money: string;
  closing_days: string;
  due_diligence_days: string;
  flip_days: string;
}

function EditorModal({
  open,
  state,
  setState,
  onSave,
  onClose,
  isSaving,
  saveError,
}: {
  open: boolean;
  state: EditorState | null;
  setState: (s: EditorState | null) => void;
  onSave: () => Promise<void>;
  onClose: () => void;
  isSaving: boolean;
  saveError: string | null;
}) {
  if (!open || !state) return null;
  const requiredFlip = state.template.template_key === 'novation_agreement';
  return (
    <Modal open={open} onClose={onClose} title={`Contract Defaults — ${state.template.label}`} lockClose={isSaving}>
      {saveError && <Alert variant="error" className="mb-3">{saveError}</Alert>}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="Earnest money ($)" hint="Default earnest deposit for offers using this contract.">
          <TextInput
            type="number"
            min="0"
            step="1"
            value={state.earnest_money}
            onInput={(e) => setState({ ...state, earnest_money: (e.target as HTMLInputElement).value })}
            placeholder="1000"
          />
        </FormField>
        <FormField label="Closing window (days)">
          <TextInput
            type="number"
            min="1"
            max="365"
            value={state.closing_days}
            onInput={(e) => setState({ ...state, closing_days: (e.target as HTMLInputElement).value })}
            placeholder="30"
          />
        </FormField>
        <FormField label="Due-diligence days" hint="Set per template; blank = use prior default.">
          <TextInput
            type="number"
            min="1"
            max="90"
            value={state.due_diligence_days}
            onInput={(e) => setState({ ...state, due_diligence_days: (e.target as HTMLInputElement).value })}
            placeholder="14"
          />
        </FormField>
        <FormField label="Flip window (days)" hint={requiredFlip ? 'Used by the Novation contract.' : 'Only applies to Novation; leave blank otherwise.'}>
          <TextInput
            type="number"
            min="1"
            max="365"
            value={state.flip_days}
            onInput={(e) => setState({ ...state, flip_days: (e.target as HTMLInputElement).value })}
            placeholder="120"
          />
        </FormField>
      </div>
      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
        <Button onClick={onSave} loading={isSaving}>Save Defaults</Button>
      </div>
    </Modal>
  );
}

export function ContractDefaultsPanel(props: UseContractTemplatesResult) {
  const { templates, isLoading, error, isSaving, saveError, savingKey, saveTemplate } = props;
  const [editor, setEditor] = useState<EditorState | null>(null);
  const editorModal = useDisclosure();

  const openEditor = (tpl: ContractTemplate) => {
    const d = parseDefaults(tpl);
    setEditor({
      template: tpl,
      earnest_money: d.earnest_money != null ? String(d.earnest_money) : '',
      closing_days: d.closing_days != null ? String(d.closing_days) : '',
      due_diligence_days: d.due_diligence_days != null ? String(d.due_diligence_days) : '',
      flip_days: d.flip_days != null ? String(d.flip_days) : '',
    });
    editorModal.open();
  };

  const handleSave = async () => {
    if (!editor) return;
    const patch: Record<string, number> = {};
    const em = editor.earnest_money.trim();
    const cd = editor.closing_days.trim();
    const dd = editor.due_diligence_days.trim();
    const fd = editor.flip_days.trim();
    if (em !== '') patch.earnest_money = Number(em);
    if (cd !== '') patch.closing_days = Number(cd);
    if (dd !== '') patch.due_diligence_days = Number(dd);
    if (fd !== '') patch.flip_days = Number(fd);
    await saveTemplate(editor.template.template_key, patch);
    if (!saveError) editorModal.close();
  };

  useEffect(() => {
    if (!editorModal.isOpen) setEditor(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorModal.isOpen]);

  return (
    <Card>
      <CardBody>
        <div class="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle>Contract Defaults</CardTitle>
            <p class="text-sm text-base-content/60 mt-1">
              Per-organization overrides for earnest money, closing window, due-diligence days, and the novation flip window.
              These shadow the seeded global defaults and are stored in <code class="text-xs">contract_templates.defaults_json</code>.
            </p>
          </div>
          {savingKey && <span class="loading loading-spinner loading-sm" aria-hidden="true" />}
        </div>

        {error && <div class="mt-3"><Alert variant="error">{error}</Alert></div>}
        {saveError && !editorModal.isOpen && <div class="mt-3"><Alert variant="error">{saveError}</Alert></div>}

        <div class="mt-4">
          <DataTable
            framed
            testId="contract-defaults-table"
            head={
              <>
                <th>Template</th>
                <th>Key</th>
                <th>Defaults</th>
                <th>Version</th>
                <th class="text-right">Actions</th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={5} />
            ) : templates.length === 0 ? (
              <TableEmptyRow colSpan={5} message="No contract templates found — the migration seed may not have run." />
            ) : (
              templates.map((tpl) => (
                <tr key={tpl.id} class="hover">
                  <td class="font-semibold">{tpl.label}</td>
                  <td><code class="text-xs">{tpl.template_key}</code></td>
                  <td class="text-sm">{displayDefaults(tpl)}</td>
                  <td><Badge variant="ghost" size="sm">v{tpl.version}</Badge></td>
                  <td class="text-right">
                    <Button size="xs" variant="ghost" outline onClick={() => openEditor(tpl)} disabled={isSaving}>
                      Edit defaults
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </DataTable>
        </div>
      </CardBody>

      <EditorModal
        open={editorModal.isOpen}
        state={editor}
        setState={setEditor}
        onSave={handleSave}
        onClose={editorModal.close}
        isSaving={isSaving}
        saveError={saveError}
      />
    </Card>
  );
}
