/**
 * frontend/src/test/setup.ts
 *
 * Vitest global setup (wired in vite.config.ts): jest-dom matchers for
 * all tests and @testing-library/preact cleanup after each test.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/preact';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
  if (typeof window !== 'undefined') {
    window.history.replaceState(null, '', '/');
  }
});