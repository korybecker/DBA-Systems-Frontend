/**
 * frontend/src/components/OrgSignupModal.tsx
 *
 * Two-step organization onboarding wizard:
 *   Step 1 — Organization info (name)
 *   Step 2 — Primary admin credentials (name, email, password)
 * Submits to the public POST /api/organizations/signup endpoint.
 */

import { useState } from 'preact/hooks';
import { apiSignupOrganization, APIError } from '../api/client';
import { Alert, Button, FormField, Modal, TextInput } from './ui';

interface OrgSignupModalProps {
  open: boolean;
  onClose: () => void;
  /** Called with the new organization name once registration succeeds. */
  onSuccess: (organizationName: string) => void;
}

export function OrgSignupModal({ open, onClose, onSuccess }: OrgSignupModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [orgName, setOrgName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const reset = () => {
    setStep(1);
    setOrgName('');
    setFirstName('');
    setLastName('');
    setEmail('');
    setPassword('');
    setError(null);
    setIsSubmitting(false);
  };

  const handleClose = () => {
    if (isSubmitting) return;
    reset();
    onClose();
  };

  const handleNext = (e: Event) => {
    e.preventDefault();
    if (!orgName.trim()) {
      setError('Organization name is required.');
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await apiSignupOrganization({
        organization_name: orgName.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        password,
      });
      reset();
      onSuccess(result.organization_name);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Registration failed. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      lockClose={isSubmitting}
      title="Create Organization"
      testId="org-signup-modal"
    >
      {/* Step indicator */}
      <ul class="steps w-full mb-6">
        <li class={`step ${step >= 1 ? 'step-primary' : ''}`}>Organization</li>
        <li class={`step ${step >= 2 ? 'step-primary' : ''}`}>Admin Account</li>
      </ul>

      {error && (
        <Alert variant="error" className="mb-4" role="alert">
          {error}
        </Alert>
      )}

      {step === 1 ? (
        <form onSubmit={handleNext}>
          <FormField label="Organization Name" hint="e.g., Driven By Assets LLC">
            <TextInput
              id="org-name"
              type="text"
              placeholder="Enter your organization name"
              value={orgName}
              onInput={(e) => setOrgName((e.target as HTMLInputElement).value)}
              required
              autoFocus
            />
          </FormField>

          <div class="modal-action">
            <Button variant="ghost" onClick={handleClose}>Cancel</Button>
            <Button type="submit">Continue →</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSubmit}>
          <div class="grid grid-cols-2 gap-4">
            <FormField label="First Name">
              <TextInput
                id="admin-first-name"
                type="text"
                placeholder="First name"
                value={firstName}
                onInput={(e) => setFirstName((e.target as HTMLInputElement).value)}
                required
                disabled={isSubmitting}
              />
            </FormField>
            <FormField label="Last Name">
              <TextInput
                id="admin-last-name"
                type="text"
                placeholder="Last name"
                value={lastName}
                onInput={(e) => setLastName((e.target as HTMLInputElement).value)}
                required
                disabled={isSubmitting}
              />
            </FormField>
          </div>

          <FormField label="Email" className="mt-4" hint="This will be your sign-in email.">
            <TextInput
              id="admin-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              required
              disabled={isSubmitting}
            />
          </FormField>

          <FormField label="Password" className="mt-4" hint="Minimum 8 characters.">
            <TextInput
              id="admin-password"
              type="password"
              placeholder="Create a password"
              value={password}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
              required
              minLength={8}
              disabled={isSubmitting}
            />
          </FormField>

          <div class="modal-action">
            <Button variant="ghost" onClick={() => { setError(null); setStep(1); }} disabled={isSubmitting}>
              ← Back
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Create Organization
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
