/**
 * frontend/src/lib/leads.test.ts
 *
 * Contract for the Meta-ad pending-address display rule: leads still on the
 * ingest sentinel address render by owner name, and switch back to the
 * address once the website signup fills it in.
 */
import { describe, expect, it } from 'vitest';

import { ADDRESS_FALLBACK, leadDisplayTitle } from './leads';

describe('leadDisplayTitle', () => {
  it('renders the owner name while the Meta lead awaits its address', () => {
    expect(
      leadDisplayTitle({ address: ADDRESS_FALLBACK, owner_name: 'Theresa Clark' }),
    ).toBe('Theresa Clark');
  });

  it('falls back to the sentinel when a pending Meta lead has no owner name', () => {
    expect(leadDisplayTitle({ address: ADDRESS_FALLBACK, owner_name: null })).toBe(
      ADDRESS_FALLBACK,
    );
  });

  it('renders the address once the website signup fills it in', () => {
    expect(
      leadDisplayTitle({ address: '123 Main St', owner_name: 'Theresa Clark' }),
    ).toBe('123 Main St');
  });

  it('leaves non-Meta leads on their address', () => {
    expect(leadDisplayTitle({ address: '123 Main St', owner_name: 'Jane Doe' })).toBe(
      '123 Main St',
    );
  });
});
