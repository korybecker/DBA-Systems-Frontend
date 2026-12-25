/**
 * frontend/src/pages/Login.tsx
 *
 * Login page component with DaisyUI styling.
 * Handles authentication via POST /api/auth/login
 */

import { useState } from 'preact/hooks';
import { login, extractAuthError, isTrainingRestricted } from '../lib/auth';
import { Alert, Button, Card, CardBody, FormField, TextInput, ThemeSelector } from '../components/ui';
import { useDisclosure } from '../hooks/useDisclosure';
import { PendingApproval } from './PendingApproval';

/**
 * Login page component
 */
export function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // PoC global lock: set when the backend rejects the login with
  // 403 "Organization pending activation".
  const [pendingOrgName, setPendingOrgName] = useState<string | null>(null);
  const pendingApproval = useDisclosure();

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await login(username, password);
      // Newly created employees with incomplete mandatory training always land
      // in DBA Academy (/training); everyone else goes to the dashboard.
      window.location.href = isTrainingRestricted.value ? '/training' : '/dashboard';
    } catch (err) {
      const { message, code, organizationName } = extractAuthError(err);
      if (code === 'ORG_PENDING') {
        setPendingOrgName(organizationName);
        pendingApproval.open();
      } else {
        setError(message || 'Authentication failed. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (pendingApproval.isOpen) {
    return (
      <PendingApproval
        organizationName={pendingOrgName}
        onBack={pendingApproval.close}
      />
    );
  }

  return (
    <div class="min-h-screen flex items-center justify-center bg-base-200">
      {/* Theme selection is available pre-login so the preference sticks everywhere */}
      <div class="absolute top-4 right-4">
        <ThemeSelector />
      </div>

      <Card class="w-full max-w-md shadow-xl">
        <CardBody>
          <h1 class="card-title text-2xl font-bold text-center mb-4">
            DBA System Login
          </h1>

          <form onSubmit={handleSubmit}>
            {/* Username / email field */}
            <FormField label="Username or Email">
              <TextInput
                id="username"
                type="text"
                placeholder="Enter username or email"
                value={username}
                onInput={(e) => setUsername((e.target as HTMLInputElement).value)}
                required
                disabled={isLoading}
              />
            </FormField>

            {/* Password field */}
            <FormField label="Password" className="mt-4">
              <TextInput
                id="password"
                type="password"
                placeholder="Enter password"
                value={password}
                onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
                required
                disabled={isLoading}
              />
            </FormField>

            {/* Error message */}
            {error && (
              <Alert variant="error" className="mt-4" role="alert">
                {error}
              </Alert>
            )}

            {/* Submit button */}
            <div class="form-control mt-6">
              <Button type="submit" loading={isLoading} block>
                Sign In
              </Button>
            </div>
          </form>

          {/* Back to public landing page */}
          <div class="text-center mt-4">
            <a href="/" class="link link-hover text-sm text-base-content/60">
              ← Back to home
            </a>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
