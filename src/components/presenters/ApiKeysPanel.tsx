/**
 * frontend/src/components/presenters/ApiKeysPanel.tsx
 *
 * Presenter for the API Keys tab of Account Settings (/settings).
 * Pure props-only UI — all state lives in hooks/useApiKeys.ts.
 *
 * Renders the key list (prefix + lifecycle timestamps only — the raw
 * secret is never shown here), the create-key modal, and the show-once
 * modal that displays a newly created key exactly one time.
 */

import { useState } from 'preact/hooks';
import type { ApiKeySummary } from '../../api/client';
import type { UseApiKeysResult } from '../../hooks/useApiKeys';
import { formatDateTime } from '../../lib/format';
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
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
} from '../ui';

const COLUMN_COUNT = 6;

export function ApiKeysPanel({
  keys,
  isLoading,
  error,
  isCreateModalOpen,
  openCreateModal,
  closeCreateModal,
  isCreating,
  createError,
  createKey,
  createdKey,
  dismissCreatedKey,
  busyKeyId,
  revokeKey,
  demoMode = false,
}: UseApiKeysResult & { demoMode?: boolean }) {
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);

  const submitCreate = async () => {
    if (demoMode) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    await createKey(trimmed);
    setName('');
  };

  const copyCreatedKey = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.key);
      setCopied(true);
    } catch {
      // Clipboard API unavailable (non-secure context) — the key text is
      // user-selectable in the modal, so manual copy still works.
      setCopied(false);
    }
  };

  const dismissShowOnce = () => {
    setCopied(false);
    dismissCreatedKey();
  };

  return (
    <Card>
      <CardBody>
        <div class="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle>API Keys</CardTitle>
            <p class="text-sm text-base-content/60 mt-1">
              API keys authenticate the listing-scraper bookmarklet as you. Keys are shown in full
              only once at creation and can be revoked at any time.
            </p>
          </div>
          {demoMode ? (
            <span class="text-xs text-base-content/60" data-testid="api-keys-demo-note">
              API key creation is disabled for the demo account.
            </span>
          ) : (
            <Button onClick={openCreateModal}>Create API Key</Button>
          )}
        </div>

        {error && (
          <div class="mt-4">
            <Alert variant="error">{error}</Alert>
          </div>
        )}

        <div class="mt-4">
          <DataTable
            framed
            testId="api-keys-table"
            head={
              <>
                <th>Name</th>
                <th>Key</th>
                <th>Created</th>
                <th>Last Used</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={COLUMN_COUNT} />
            ) : keys.length === 0 ? (
              <TableEmptyRow
                colSpan={COLUMN_COUNT}
                message="No API keys yet — create one to connect the listing-scraper bookmarklet."
              />
            ) : (
              keys.map((key: ApiKeySummary) => (
                <tr key={key.id}>
                  <td class="font-semibold">{key.name}</td>
                  <td>
                    <code class="font-mono text-sm">{key.key_prefix}…</code>
                  </td>
                  <td>{formatDateTime(key.created_at)}</td>
                  <td>{key.last_used_at ? formatDateTime(key.last_used_at) : 'Never'}</td>
                  <td>
                    {key.revoked_at ? (
                      <Badge variant="error" size="sm">Revoked</Badge>
                    ) : (
                      <Badge variant="success" size="sm">Active</Badge>
                    )}
                  </td>
                  <td class="text-right">
                    {!key.revoked_at && (
                      <Button
                        variant="error"
                        size="xs"
                        outline
                        loading={busyKeyId === key.id}
                        onClick={() => revokeKey(key)}
                      >
                        Revoke
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </DataTable>
        </div>
      </CardBody>

      {/* Create-key modal */}
      <Modal
        open={isCreateModalOpen}
        onClose={closeCreateModal}
        title="Create API Key"
        lockClose={isCreating}
        actions={
          <>
            <Button variant="ghost" onClick={closeCreateModal} disabled={isCreating}>
              Cancel
            </Button>
            <Button onClick={submitCreate} loading={isCreating} disabled={!name.trim()}>
              Create Key
            </Button>
          </>
        }
      >
        {createError && (
          <div class="mb-4">
            <Alert variant="error">{createError}</Alert>
          </div>
        )}
        <FormField
          label="Key name"
          hint="A label so you remember what this key is for, e.g. 'Listing scraper bookmarklet'."
        >
          <TextInput
            value={name}
            onInput={(e: any) => setName(e.target.value)}
            placeholder="Listing scraper bookmarklet"
            maxLength={64}
            data-testid="api-key-name-input"
          />
        </FormField>
      </Modal>

      {/* Show-once modal: the only place the raw key is ever displayed */}
      <Modal
        open={createdKey !== null}
        onClose={dismissShowOnce}
        title="Save Your API Key"
        testId="api-key-created-modal"
        actions={
          <Button onClick={dismissShowOnce}>I have saved this key</Button>
        }
      >
        <Alert variant="warning" className="mb-4">
          This is the only time this key will be shown. Copy it now and store it somewhere safe —
          it cannot be recovered later.
        </Alert>
        <div class="flex items-center gap-2">
          <code
            class="font-mono text-sm bg-base-200 rounded px-3 py-2 flex-1 break-all select-all"
            data-testid="api-key-created-value"
          >
            {createdKey?.key}
          </code>
          <Button variant="secondary" size="sm" onClick={copyCreatedKey}>
            {copied ? 'Copied!' : 'Copy'}
          </Button>
        </div>
        <p class="text-sm text-base-content/60 mt-4">
          Paste this key into the listing-scraper bookmarklet when prompted. See the bookmarklet
          installation guide (frontend/src/bookmarklet/INSTALL.md) for setup.
        </p>
      </Modal>
    </Card>
  );
}
