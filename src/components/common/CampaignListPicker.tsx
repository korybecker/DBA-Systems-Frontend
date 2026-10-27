/**
 * frontend/src/components/common/CampaignListPicker.tsx
 *
 * Shared "pick or create a custom campaign list" control. Used in the three
 * surfaces that need identical behavior: the Agents page sidebar, the agent
 * details modal, and the agent power dialer.
 *
 * Selecting an existing custom list calls onSelect; the "Custom List" button
 * opens a small creation modal and, on success, selects the new list through
 * the same onSelect callback so create-then-move is a single action.
 *
 * Callers pass only custom (non-system) lists — see lib/campaignLists.ts.
 */

import { useState } from 'preact/hooks';
import type { CampaignList } from '../../api/client';
import { Alert, Button, FormField, Modal, SelectInput, TextInput } from '../ui';

export interface CampaignListPickerProps {
  /** Custom campaign lists (system lists are filtered by the caller). */
  lists: CampaignList[];
  /** Currently assigned list id, or null when none/system. */
  value: string | null;
  /** Receives the chosen id plus the list object when known (avoids a lookup
   * against the caller's pre-refetch snapshot for freshly created lists). */
  onSelect: (listId: string, list?: CampaignList) => void;
  /** Create a list and return it; rejecting surfaces the server message. */
  onCreate: (name: string) => Promise<CampaignList>;
  /** Shown when the current value is not a custom list. */
  placeholder?: string;
  disabled?: boolean;
  /** Compact sizing for the dialer chrome (xs controls). */
  compact?: boolean;
  className?: string;
  testId?: string;
}

// The API client surfaces RFC 7807 bodies as raw JSON inside the APIError
// message. Parse out the human-readable detail so 409 duplicate-name and 422
// validation failures render as plain text.
function getErrorMessage(err: unknown): string {
  if (!(err instanceof Error) || !err.message) {
    return 'Something went wrong. Please try again.';
  }
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — fall through to the raw message.
  }
  return err.message;
}

export function CampaignListPicker({
  lists,
  value,
  onSelect,
  onCreate,
  placeholder = 'Select a custom list…',
  disabled = false,
  compact = false,
  className = '',
  testId,
}: CampaignListPickerProps) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // A system list (or no list) is not one of the custom options; the select
  // falls back to the placeholder so the control never claims a wrong value.
  const selectedValue = value && lists.some((list) => list.id === value) ? value : '';

  const closeCreate = () => {
    if (isCreating) return;
    setIsCreateOpen(false);
    setNameDraft('');
    setCreateError(null);
  };

  const handleCreate = async () => {
    const name = nameDraft.trim();
    if (!name) {
      setCreateError('Enter a list name.');
      return;
    }
    setIsCreating(true);
    setCreateError(null);
    try {
      const created = await onCreate(name);
      setIsCreateOpen(false);
      setNameDraft('');
      if (created?.id) onSelect(created.id, created);
    } catch (err) {
      setCreateError(getErrorMessage(err));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div class={`flex items-center gap-2 ${className}`}>
      <SelectInput
        value={selectedValue}
        disabled={disabled || isCreating}
        onChange={(e: any) => {
          const listId = e.currentTarget.value;
          if (!listId) return;
          const list = lists.find((entry) => entry.id === listId);
          onSelect(listId, list);
        }}
        aria-label="Campaign list"
        class={compact ? 'select-sm' : ''}
        data-testid={testId}
      >
        <option value="">{placeholder}</option>
        {lists.map((list) => (
          <option key={list.id} value={list.id}>{list.name}</option>
        ))}
      </SelectInput>

      <Button
        variant="neutral"
        outline
        size={compact ? 'xs' : 'sm'}
        className="shrink-0"
        disabled={disabled}
        onClick={() => {
          setCreateError(null);
          setIsCreateOpen(true);
        }}
        testId={testId ? `${testId}-create` : undefined}
      >
        Custom List
      </Button>

      <Modal
        open={isCreateOpen}
        onClose={closeCreate}
        title="Custom List"
        maxWidth="md"
        lockClose={isCreating}
        testId="custom-list-modal"
      >
        <FormField label="List name" hint="New lists start empty; move agents into them as you work.">
          <TextInput
            type="text"
            value={nameDraft}
            placeholder="e.g., Nashville Investors"
            maxLength={200}
            autoFocus
            disabled={isCreating}
            onInput={(e: any) => setNameDraft(e.currentTarget.value)}
            onKeyDown={(e: any) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleCreate();
              }
              if (e.key === 'Escape') closeCreate();
            }}
            data-testid="custom-list-name"
          />
        </FormField>
        {createError && (
          <Alert variant="error" className="mt-2" role="alert">{createError}</Alert>
        )}
        <div class="modal-action">
          <Button variant="ghost" size="sm" onClick={closeCreate} disabled={isCreating}>
            Cancel
          </Button>
          <Button
            size="sm"
            loading={isCreating}
            disabled={isCreating || !nameDraft.trim()}
            onClick={handleCreate}
            testId="custom-list-create"
          >
            Create
          </Button>
        </div>
      </Modal>
    </div>
  );
}
