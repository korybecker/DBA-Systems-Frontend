/**
 * frontend/src/pages/Unsubscribe.tsx
 *
 * PUBLIC (no auth) landing page reached from a marketing email's unsubscribe
 * link. Records the opt-out via useUnsubscribe, then shows "what you're missing
 * out on" content and a resubscribe CTA. Rendered outside the app Layout so it
 * works for signed-out recipients.
 */

import { Alert, Button, Card, CardBody, CardTitle, LoadingBlock } from '../components/ui';
import { useUnsubscribe } from '../hooks/useUnsubscribe';

function marketLabel(city: string | null, state: string): string {
  return city ? `${city}, ${state}` : `All of ${state}`;
}

export function Unsubscribe() {
  const params = new URLSearchParams(window.location.search);
  const email = params.get('e') ?? '';
  const token = params.get('t') ?? '';
  const { state, status, error, isResubscribing, notice, resubscribe } = useUnsubscribe(email, token);

  return (
    <div class="min-h-screen bg-base-200 flex items-start justify-center p-4 py-12">
      <div class="w-full max-w-xl">
        <div class="text-center mb-4">
          <h1 class="text-2xl font-bold text-base-content">Driven By Assets</h1>
        </div>

        {state === 'loading' && (
          <Card>
            <CardBody>
              <LoadingBlock height="h-40" />
            </CardBody>
          </Card>
        )}

        {state === 'invalid' && (
          <Card>
            <CardBody>
              <CardTitle>Link not valid</CardTitle>
              <p class="text-base-content/70">
                This unsubscribe link is invalid or has expired. If you're still receiving emails
                you'd rather not, reply to any of them and we'll take care of it.
              </p>
            </CardBody>
          </Card>
        )}

        {state === 'error' && (
          <Card>
            <CardBody>
              <Alert variant="error">{error ?? 'Something went wrong.'}</Alert>
            </CardBody>
          </Card>
        )}

        {state === 'ready' && status && (
          <Card>
            <CardBody>
              <CardTitle>
                {notice
                  ? "You're back on the list"
                  : status.name
                    ? `Hi ${status.name} — you're unsubscribed`
                    : "You're unsubscribed"}
              </CardTitle>

              {notice && <Alert variant="success">{notice}</Alert>}

              <p class="text-base-content/70">
                {notice
                  ? "We'll keep sending fresh opportunities that match your buy box."
                  : `We've marked ${status.email} as unsubscribed, so you won't receive these emails anymore.`}
              </p>

              <div class="divider">What you're missing out on</div>

              <div class="space-y-3">
                <div class="rounded-box border border-base-300 p-3">
                  <div class="font-semibold">Regular Deals In Your Market</div>
                  <p class="text-sm text-base-content/70">
                    {status.markets.length > 0
                      ? `Fresh off-market and under-contract properties in ${status.markets
                          .map((m) => marketLabel(m.city, m.state))
                          .join(', ')}.`
                      : 'Fresh off-market and under-contract properties in the markets you cover.'}
                  </p>
                </div>
                <div class="rounded-box border border-base-300 p-3">
                  <div class="font-semibold">First Access To New Inventory</div>
                  <p class="text-sm text-base-content/70">
                    Property fliers reach you before the deal goes to the wider market.
                  </p>
                </div>
                <div class="rounded-box border border-base-300 p-3">
                  <div class="font-semibold">Direct To Your Inbox</div>
                  <p class="text-sm text-base-content/70">
                    No noise — just opportunities that fit your buy box.
                  </p>
                </div>
              </div>

              <div class="flex items-center justify-start mt-5">
                {status.status === 'unsubscribed' && !notice ? (
                  <Button
                    variant="primary"
                    loading={isResubscribing}
                    onClick={resubscribe}
                    data-testid="resubscribe-button"
                  >
                    Resubscribe
                  </Button>
                ) : (
                  <span class="text-success font-semibold">✓ You're subscribed</span>
                )}
              </div>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
