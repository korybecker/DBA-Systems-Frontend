/**
 * frontend/src/pages/Login.tsx
 * 
 * Login page component with DaisyUI styling.
 * Handles authentication via POST /api/auth/login
 */

import { useState } from 'preact/hooks';
import { login } from '../lib/auth';
import type { ProblemDetail } from '../lib/auth';

/**
 * Login page component
 */
export function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await login(username, password);
      // Navigate to dashboard on success
      window.location.href = '/dashboard';
    } catch (err) {
      const problemDetail = err as ProblemDetail;
      setError(problemDetail.detail || 'Authentication failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div class="min-h-screen flex items-center justify-center bg-base-200">
      <div class="card w-full max-w-md bg-base-100 shadow-xl">
        <div class="card-body">
          <h1 class="card-title text-2xl font-bold text-center mb-4">
            DBA System Login
          </h1>
          
          <form onSubmit={handleSubmit}>
            {/* Username field */}
            <div class="form-control">
              <label class="label" for="username">
                <span class="label-text">Username</span>
              </label>
              <input
                id="username"
                type="text"
                class="input input-bordered"
                placeholder="Enter username"
                value={username}
                onInput={(e) => setUsername((e.target as HTMLInputElement).value)}
                required
                disabled={isLoading}
              />
            </div>

            {/* Password field */}
            <div class="form-control mt-4">
              <label class="label" for="password">
                <span class="label-text">Password</span>
              </label>
              <input
                id="password"
                type="password"
                class="input input-bordered"
                placeholder="Enter password"
                value={password}
                onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
                required
                disabled={isLoading}
              />
            </div>

            {/* Error message */}
            {error && (
              <div class="alert alert-error mt-4" role="alert">
                <span>{error}</span>
              </div>
            )}

            {/* Submit button */}
            <div class="form-control mt-6">
              <button
                type="submit"
                class="btn btn-primary"
                disabled={isLoading}
              >
                {isLoading ? (
                  <span class="loading loading-spinner loading-sm"></span>
                ) : (
                  'Sign In'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
