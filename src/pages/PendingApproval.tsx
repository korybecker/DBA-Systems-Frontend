/**
 * frontend/src/pages/PendingApproval.tsx
 *
 * PoC Global Lock screen shown after organization signup, and when a login
 * attempt is rejected with 403 "Organization pending activation".
 */

import { Button, Card, CardBody, ThemeSelector } from '../components/ui';

interface PendingApprovalProps {
  organizationName?: string | null;
  /** Where the back button takes the user (defaults to the landing page). */
  onBack?: () => void;
}

export function PendingApproval({ organizationName, onBack }: PendingApprovalProps) {
  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      window.location.href = '/';
    }
  };

  return (
    <div class="min-h-screen flex items-center justify-center bg-base-200">
      <div class="absolute top-4 right-4">
        <ThemeSelector />
      </div>

      <Card class="w-full max-w-lg shadow-xl">
        <CardBody class="items-center text-center">
          <div class="w-16 h-16 rounded-full bg-warning/20 text-warning flex items-center justify-center text-3xl mb-2">
            ⏳
          </div>

          <h1 class="card-title text-2xl font-bold mb-2">
            Organization Registration Submitted!
          </h1>

          <p class="text-base-content/70">
            Your organization{organizationName ? ` (${organizationName})` : ''} has been registered.
            Because we are currently in private preview, an administrator must activate your
            account before you can log in.
          </p>

          <div class="alert alert-info mt-4 text-sm text-left">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" class="stroke-current shrink-0 w-6 h-6">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>You will be able to sign in as soon as your organization is activated.</span>
          </div>

          <div class="card-actions mt-6">
            <Button variant="ghost" onClick={handleBack}>
              ← Back to Home
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
