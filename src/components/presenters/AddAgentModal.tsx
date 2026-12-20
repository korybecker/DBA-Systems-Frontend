/**
 * frontend/src/components/presenters/AddAgentModal.tsx
 *
 * Pure UI modal for manually creating an Agent record.
 * Collects name, email, phone number, and lead source (defaults to
 * Facebook), then delegates persistence to the onSubmit callback.
 * Built on the unified ui/ design-system primitives.
 */

import { useEffect, useState } from 'preact/hooks';
import { Alert, Button, FormField, Modal, SelectInput, TextInput } from '../ui';
import { validateAgentEmailInput } from '../../lib/email';

export const AGENT_SOURCES = [
  'Facebook',
  'Zillow',
  'Realtor.com',
  'Homes.com',
  'Trulia',
  'Redfin',
  'Referral',
  'Google',
  'Other',
] as const;

export interface NewAgentData {
  full_name: string;
  email: string | null;
  phone: string;
  source: string;
}

interface AddAgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: NewAgentData) => Promise<void>;
}

export function AddAgentModal({ isOpen, onClose, onSubmit }: AddAgentModalProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [source, setSource] = useState<string>(AGENT_SOURCES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the form every time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    setFullName('');
    setEmail('');
    setPhone('');
    setSource(AGENT_SOURCES[0]);
    setSubmitting(false);
    setError(null);
  }, [isOpen]);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    const emailError = validateAgentEmailInput(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      await onSubmit({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase() || null,
        phone: phone.trim(),
        source,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create agent');
    } finally {
      setSubmitting(false);
    }
  };

  const isValid = !!(fullName.trim() && phone.trim());

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Add Agent"
      maxWidth="lg"
      testId="add-agent-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-agent-form"
            loading={submitting}
            disabled={!isValid}
            data-testid="submit-agent-button"
          >
            Create Agent
          </Button>
        </>
      }
    >
      {error && (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      )}

      <form id="add-agent-form" onSubmit={handleSubmit}>
        <FormField label="Agent Name *" className="mb-3">
          <TextInput
            type="text"
            placeholder="Jane Smith"
            value={fullName}
            onInput={(e: any) => setFullName(e.currentTarget.value)}
            required
            autoFocus
            data-testid="agent-name-input"
          />
        </FormField>

        <FormField label="Email (optional)" className="mb-3">
          <TextInput
            type="email"
            placeholder="jane@realty.com"
            value={email}
            onInput={(e: any) => setEmail(e.currentTarget.value)}
            data-testid="agent-email-input"
          />
        </FormField>

        <FormField label="Phone Number *" className="mb-3">
          <TextInput
            type="tel"
            placeholder="(314) 555-1234"
            value={phone}
            onInput={(e: any) => setPhone(e.currentTarget.value)}
            required
            data-testid="agent-phone-input"
          />
        </FormField>

        <FormField label="Source" className="mb-3">
          <SelectInput
            value={source}
            onChange={(e: any) => setSource(e.currentTarget.value)}
            data-testid="agent-source-select"
          >
            {AGENT_SOURCES.map((src) => (
              <option key={src} value={src}>{src}</option>
            ))}
          </SelectInput>
        </FormField>
      </form>
    </Modal>
  );
}
