/**
 * frontend/src/components/presenters/FacebookLeadSmsPanel.tsx
 *
 * Presenter for the admin organization-level Meta/Facebook lead SMS alerts
 * (Settings → Organization → Facebook Lead SMS Alerts). The org's alert
 * numbers receive a text with the Instant Form answers when a new Meta lead
 * is ingested, and a second text with the property address when the seller
 * completes the website form. Pure presenter — all I/O lives in
 * hooks/useFacebookLeadSms.ts. Renders at the top of the Organization tab,
 * above the email report settings.
 */

import { useEffect, useState } from 'preact/hooks';
import type { UseFacebookLeadSmsResult } from '../../hooks/useFacebookLeadSms';
import { Alert, Button, Card, CardBody, CardTitle, FormField, TextInput } from '../ui';

const DIGITS_RE = /\D/g;

/**
 * Parse the comma/newline separated input into validated alert numbers.
 * Returns `{ numbers, error }`; `error` is set when any entry is malformed.
 * An empty input is valid and clears the list (disables the alerts).
 */
function parseNumbers(text: string): { numbers: string[]; error: string | null } {
  const numbers: string[] = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const number = raw.trim();
    if (!number) continue;
    const digits = number.replace(DIGITS_RE, '');
    if (digits.length < 10 || digits.length > 15) {
      return { numbers: [], error: `"${number}" is not a valid phone number.` };
    }
    if (!numbers.includes(number)) numbers.push(number);
  }
  if (numbers.length > 20) {
    return { numbers: [], error: 'A maximum of 20 alert numbers is allowed.' };
  }
  return { numbers, error: null };
}

export function FacebookLeadSmsPanel(props: UseFacebookLeadSmsResult) {
  const { numbers, isLoading, error, isSaving, saveError, saveNumbers } = props;
  const numbersKey = numbers.join(', ');
  const [text, setText] = useState(numbersKey);
  const [localError, setLocalError] = useState<string | null>(null);

  // Sync the draft from server state until the admin starts editing; a
  // successful save refetches and re-seeds the input. The dep is the joined
  // string so a fresh array identity each render does not wipe edits.
  useEffect(() => {
    setText(numbersKey);
    setLocalError(null);
  }, [numbersKey]);

  const handleSave = async () => {
    const { numbers: parsed, error: parseError } = parseNumbers(text);
    if (parseError) {
      setLocalError(parseError);
      return;
    }
    setLocalError(null);
    await saveNumbers(parsed);
  };

  return (
    <Card>
      <CardBody>
        <CardTitle>Facebook Lead SMS Alerts</CardTitle>
        <p class="text-sm text-base-content/60 mt-1">
          Phone numbers that receive a text with the Instant Form details when a
          new Facebook/Meta lead comes in, and a second text with the address
          once the lead completes the property form on our website. Separate
          multiple numbers with commas. Leave empty to disable the alerts.
        </p>

        {error && <div class="mt-3"><Alert variant="error">{error}</Alert></div>}
        {saveError && <div class="mt-3"><Alert variant="error">{saveError}</Alert></div>}

        <div class="mt-3 flex items-end gap-4 flex-wrap">
          <FormField
            label="Alert phone numbers"
            hint="Comma separated, e.g. 5555555555, 4444444444, 3333333333"
            error={localError ?? undefined}
            className="flex-1 min-w-[16rem]"
          >
            <TextInput
              value={text}
              placeholder="5555555555, 4444444444, 3333333333"
              disabled={isLoading || isSaving}
              error={Boolean(localError)}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
              data-testid="facebook-lead-sms-numbers"
            />
          </FormField>
          <Button
            onClick={handleSave}
            loading={isSaving}
            disabled={isLoading || isSaving}
            data-testid="facebook-lead-sms-save"
          >
            Save
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
