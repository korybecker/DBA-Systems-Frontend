/**
 * frontend/src/lib/marketingEmail.test.ts
 *
 * Mirrors the backend `_offer_subject` / `_street_of` behavior so the subject
 * preview never drifts from the email the backend sends.
 */
import { describe, expect, it } from 'vitest';

import { contractStreets, offerSubject, streetFromAddress } from './marketingEmail';

describe('marketingEmail subject helpers', () => {
  it('strips the city/state/zip off an address', () => {
    expect(streetFromAddress('123 Test, Dallas, TX 75201')).toBe('123 Test');
    expect(streetFromAddress('246 Test W')).toBe('246 Test W');
    expect(streetFromAddress(null)).toBe('');
    expect(streetFromAddress('')).toBe('');
  });

  it('formats one, two, and three-plus streets', () => {
    expect(offerSubject(['123 Test'])).toBe('Offer: 123 Test');
    expect(offerSubject(['123 Test', '246 Test W'])).toBe('Offer: 123 Test & 246 Test W');
    expect(offerSubject(['123 Test', '246 Test W', '369 Test E'])).toBe(
      'Offer: 123 Test, 246 Test W, & 369 Test E',
    );
    expect(offerSubject([])).toBe('Offer: Property');
  });

  it('collects only the current documents, de-duplicated', () => {
    const docs = [
      { is_current: true, lead_address: '123 Test, Dallas, TX 75201' },
      { is_current: false, lead_address: '999 Old Rd, Dallas, TX' },
      { is_current: true, lead_address: '246 Test W, Dallas, TX 75201' },
      { is_current: true, lead_address: '123 Test, Dallas, TX 75201' },
    ];
    expect(contractStreets(docs)).toEqual(['123 Test', '246 Test W']);
  });
});
