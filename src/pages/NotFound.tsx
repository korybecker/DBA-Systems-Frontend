/**
 * frontend/src/pages/NotFound.tsx
 *
 * Custom 404 page for unmatched routes (App.tsx trailing catch-all). The
 * `standalone` variant is the full-screen page used on the unauthenticated
 * public surface — only `/` and `/login` exist there, so every other path is
 * a dead end. The default variant renders inside the authenticated Layout
 * shell (navbar present) and links back to the dashboard.
 */

import { Link } from 'wouter-preact';
import { Button, Card, CardBody, ThemeSelector } from '../components/ui';

interface NotFoundProps {
  /** Render as a full-screen standalone page (no Layout shell). */
  standalone?: boolean;
}

export function NotFound({ standalone = false }: NotFoundProps) {
  const homeHref = standalone ? '/' : '/dashboard';
  const homeLabel = standalone ? 'Back to Home' : 'Go to Dashboard';

  const page = (
    <Card class="w-full max-w-lg shadow-xl">
      <CardBody class="items-center text-center">
        <div class="w-16 h-16 rounded-full bg-error/20 text-error flex items-center justify-center text-2xl font-bold mb-2">
          404
        </div>
        <h1 class="card-title text-2xl font-bold mb-2">Page Not Found</h1>
        <p class="text-base-content/70">
          The page you're looking for doesn't exist or may have moved.
        </p>
        <div class="card-actions mt-6">
          <Link href={homeHref}>
            <Button variant="primary">{homeLabel}</Button>
          </Link>
        </div>
      </CardBody>
    </Card>
  );

  if (standalone) {
    return (
      <div class="min-h-screen flex items-center justify-center bg-base-200">
        <div class="absolute top-4 right-4">
          <ThemeSelector />
        </div>
        {page}
      </div>
    );
  }

  return <div class="py-16 flex items-center justify-center">{page}</div>;
}
