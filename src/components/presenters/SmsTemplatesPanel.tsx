/**
 * frontend/src/components/presenters/SmsTemplatesPanel.tsx
 *
 * Presenter for the campaign text template registry (sms_templates). Driven by
 * Account Settings → Organization (ADMIN only). Lists every template with its
 * audience and a body preview, and opens a modal editor with a live render
 * preview, variable-insertion chips, a character counter, and an opt-out
 * compliance warning. All I/O lives in hooks/useSmsTemplates.ts.
 */

import { useRef, useState } from 'preact/hooks';
import type { SmsTemplate } from '../../api/client';
import type { UseSmsTemplatesResult } from '../../hooks/useSmsTemplates';
import { SMS_BODY_MAX } from '../../lib/smsLimits';
import {
  renderTemplatePreview,
  templateHasOptOut,
  TEMPLATE_VARIABLES,
} from '../../lib/smsPreview';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  FormField,
  Modal,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextArea,
  TextInput,
} from '../ui';

type Audience = 'agent' | 'prospect' | 'buyer';

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'agent', label: 'Agent' },
  { value: 'prospect', label: 'Prospect' },
  { value: 'buyer', label: 'Buyer' },
];

const KEY_PATTERN = /^[a-z0-9_]{2,64}$/;

function audienceBadgeVariant(audience: string): 'info' | 'success' | 'warning' | 'neutral' {
  if (audience === 'agent') return 'info';
  if (audience === 'prospect') return 'success';
  if (audience === 'buyer') return 'warning';
  return 'neutral';
}

interface EditorState {
  mode: 'create' | 'edit';
  originalKey: string;
  template_key: string;
  label: string;
  audience: Audience;
  body: string;
}

function EditorModal({
  editor,
  onClose,
  onSave,
  isSaving,
  saveError,
}: {
  editor: EditorState;
  onClose: () => void;
  onSave: (state: EditorState) => Promise<boolean>;
  isSaving: boolean;
  saveError: string | null;
}) {
  const [state, setState] = useState<EditorState>(editor);
  const [keyError, setKeyError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const isCreate = state.mode === 'create';
  const preview = renderTemplatePreview(state.body);
  const missingOptOut = state.body.trim().length > 0 && !templateHasOptOut(state.body);

  const insertVariable = (token: string) => {
    const el = bodyRef.current;
    const snippet = `{{${token}}}`;
    if (!el) {
      setState((s) => ({ ...s, body: s.body + snippet }));
      return;
    }
    const start = el.selectionStart ?? state.body.length;
    const end = el.selectionEnd ?? start;
    const next = state.body.slice(0, start) + snippet + state.body.slice(end);
    setState((s) => ({ ...s, body: next }));
    // Restore focus + caret after the inserted token.
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleSave = async () => {
    if (isCreate && !KEY_PATTERN.test(state.template_key)) {
      setKeyError('Key must be a lowercase slug (a-z, 0-9, _), 2–64 chars.');
      return;
    }
    if (!state.label.trim() || !state.body.trim()) return;
    const ok = await onSave(state);
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isCreate ? 'New Text Template' : `Edit — ${state.label}`}
      maxWidth="2xl"
      lockClose={isSaving}
      testId="sms-template-editor"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={isSaving}
            onClick={handleSave}
            data-testid="sms-template-save"
          >
            {isCreate ? 'Create Template' : 'Save Changes'}
          </Button>
        </>
      }
    >
      {saveError && (
        <div class="mb-3">
          <Alert variant="error">{saveError}</Alert>
        </div>
      )}

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* ── Left: fields ─────────────────────────────────────────────── */}
        <div class="flex flex-col gap-3">
          <FormField
            label="Label"
            hint="Shown in the template picker."
          >
            <TextInput
              value={state.label}
              maxLength={120}
              onInput={(e: any) =>
                setState((s) => ({ ...s, label: e.currentTarget.value }))
              }
              placeholder="Homeowner offer inquiry"
              data-testid="sms-template-label"
            />
          </FormField>

          <FormField
            label="Audience"
            hint="Which recipient kind this copy is written for."
          >
            <SelectInput
              value={state.audience}
              onChange={(e: any) =>
                setState((s) => ({ ...s, audience: e.currentTarget.value as Audience }))
              }
              data-testid="sms-template-audience"
            >
              {AUDIENCES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField
            label="Key"
            error={keyError ?? undefined}
            hint={
              isCreate
                ? 'Stable slug stored on sent messages. Immutable once created.'
                : 'The key is immutable — create a new template to change it.'
            }
          >
            <TextInput
              value={state.template_key}
              readOnly={!isCreate}
              class={!isCreate ? 'input-disabled' : ''}
              onInput={(e: any) => {
                setKeyError(null);
                setState((s) => ({ ...s, template_key: e.currentTarget.value }));
              }}
              placeholder="homeowner_offer"
              data-testid="sms-template-key"
            />
          </FormField>

          <div>
            <span class="label-text font-semibold text-sm">Variables</span>
            <div class="flex flex-wrap gap-1 mt-1">
              {TEMPLATE_VARIABLES.map((token) => (
                <button
                  type="button"
                  key={token}
                  class="btn btn-xs btn-ghost border border-base-300 font-mono"
                  onClick={() => insertVariable(token)}
                  title={`Insert {{${token}}}`}
                >
                  {`{{${token}}}`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Right: body + preview ────────────────────────────────────── */}
        <div class="flex flex-col gap-3">
          <FormField label="Message body" hint="Spintax allowed: {Hi|Hello}, {{variable}}.">
            <TextArea
              innerRef={bodyRef}
              rows={5}
              maxLength={SMS_BODY_MAX}
              value={state.body}
              onInput={(e: any) =>
                setState((s) => ({ ...s, body: e.currentTarget.value }))
              }
              placeholder="{Hi|Hello} {{homeowner_name}}, …"
              data-testid="sms-template-body"
            />
          </FormField>
          <span
            class={`text-xs self-end tabular-nums ${
              state.body.length > SMS_BODY_MAX ? 'text-error' : 'text-base-content/50'
            }`}
          >
            {state.body.length}/{SMS_BODY_MAX}
          </span>

          {missingOptOut && (
            <Alert variant="warning" className="text-xs">
              No opt-out language found. Add “Reply STOP to opt out” to avoid
              carrier filtering.
            </Alert>
          )}

          <div class="rounded-box border border-base-300 bg-base-200/50 p-3">
            <p class="text-xs font-semibold text-base-content/70 mb-1">
              Preview (sample variables, first spintax option)
            </p>
            <p class="whitespace-pre-wrap text-sm" data-testid="sms-template-preview">
              {preview || <span class="text-base-content/40">Nothing to preview yet.</span>}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function SmsTemplatesPanel(props: UseSmsTemplatesResult) {
  const {
    templates,
    isLoading,
    error,
    isSaving,
    saveError,
    savingKey,
    createTemplate,
    updateTemplate,
    deleteTemplate,
  } = props;

  const [editor, setEditor] = useState<EditorState | null>(null);

  const openCreate = () => {
    setEditor({
      mode: 'create',
      originalKey: '',
      template_key: '',
      label: '',
      audience: 'prospect',
      body: '',
    });
  };

  const openEdit = (tpl: SmsTemplate) => {
    setEditor({
      mode: 'edit',
      originalKey: tpl.template_key,
      template_key: tpl.template_key,
      label: tpl.label,
      audience: tpl.audience,
      body: tpl.body,
    });
  };

  const saveEditor = async (state: EditorState): Promise<boolean> => {
    if (state.mode === 'create') {
      return createTemplate({
        template_key: state.template_key.trim(),
        label: state.label.trim(),
        audience: state.audience,
        body: state.body.trim(),
      });
    }
    return updateTemplate(state.originalKey, {
      label: state.label.trim(),
      audience: state.audience,
      body: state.body.trim(),
    });
  };

  const retire = async (tpl: SmsTemplate) => {
    if (!confirm(`Retire the template "${tpl.label}"? It will no longer be offered in pickers.`)) {
      return;
    }
    await deleteTemplate(tpl.template_key);
  };

  return (
    <Card>
      <CardBody>
        <div class="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle>Text Message Templates</CardTitle>
            <p class="text-sm text-base-content/60 mt-1">
              Campaign copy for 1:1 and batch texts. Templates are filtered by
              recipient audience in the composer; variables are substituted per
              recipient before spintax on the server.
            </p>
          </div>
          <Button variant="primary" onClick={openCreate} disabled={isSaving} data-testid="sms-template-new">
            New Template
          </Button>
        </div>

        {error && (
          <div class="mt-3">
            <Alert variant="error">{error}</Alert>
          </div>
        )}
        {saveError && !editor && (
          <div class="mt-3">
            <Alert variant="error">{saveError}</Alert>
          </div>
        )}

        <div class="mt-4">
          <DataTable
            framed
            testId="sms-templates-table"
            head={
              <>
                <th>Label</th>
                <th>Key</th>
                <th>Audience</th>
                <th>Body</th>
                <th class="text-right">Actions</th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={5} />
            ) : templates.length === 0 ? (
              <TableEmptyRow
                colSpan={5}
                message="No templates yet — click New Template to create one."
              />
            ) : (
              templates.map((tpl) => (
                <tr key={tpl.id} class="hover align-top">
                  <td class="font-semibold">{tpl.label}</td>
                  <td>
                    <code class="text-xs">{tpl.template_key}</code>
                  </td>
                  <td>
                    <Badge variant={audienceBadgeVariant(tpl.audience)} size="sm">
                      {tpl.audience}
                    </Badge>
                  </td>
                  <td class="text-sm text-base-content/70 max-w-md">
                    <span class="line-clamp-2 whitespace-pre-wrap">{tpl.body}</span>
                  </td>
                  <td class="text-right whitespace-nowrap">
                    <Button
                      size="xs"
                      variant="ghost"
                      outline
                      onClick={() => openEdit(tpl)}
                      disabled={isSaving}
                      data-testid={`sms-template-edit-${tpl.template_key}`}
                    >
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      class="text-error ml-1"
                      onClick={() => retire(tpl)}
                      loading={savingKey === tpl.template_key}
                      disabled={isSaving}
                      data-testid={`sms-template-retire-${tpl.template_key}`}
                    >
                      Retire
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </DataTable>
        </div>
      </CardBody>

      {editor && (
        <EditorModal
          editor={editor}
          onClose={() => setEditor(null)}
          onSave={saveEditor}
          isSaving={isSaving}
          saveError={saveError}
        />
      )}
    </Card>
  );
}
