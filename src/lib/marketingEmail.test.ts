/**
 * frontend/src/lib/marketingEmail.test.ts
 *
 * Mirrors the backend `_offer_subject` / `_street_of` behavior so the subject
 * preview never drifts from the email the backend sends.
 */
import { describe, expect, it } from 'vitest';

import {
  contractPropertyCount,
  contractStreets,
  offerSubject,
  offerSubjectForDocuments,
  streetFromAddress,
} from './marketingEmail';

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

  it('truncates to the contract count above three properties', () => {
    expect(
      offerSubject(['1 A', '2 B', '3 C', '4 D'], { propertyCount: 4, contractCount: 4 }),
    ).toBe('Offers: 4 contracts');
    // A joint contract covering two homes counts once in the contract total.
    expect(
      offerSubject(['1 A', '2 B', '3 C', '4 D'], { propertyCount: 4, contractCount: 3 }),
    ).toBe('Offers: 3 contracts');
    expect(
      offerSubject(['1 A', '2 B', '3 C', '4 D'], { propertyCount: 4, contractCount: 1 }),
    ).toBe('Offers: 1 contract');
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

  it('counts every address on a joint contract as a property', () => {
    const docs = [
      {
        is_current: true,
        lead_address: '1 A St, Dallas, TX 75201',
        property_addresses: ['1 A St, Dallas, TX 75201', '2 B St, Dallas, TX 75201'],
      },
      {
        is_current: true,
        lead_address: '3 C St, Dallas, TX 75201',
        property_addresses: ['3 C St, Dallas, TX 75201'],
      },
      {
        is_current: true,
        lead_address: '4 D St, Dallas, TX 75201',
        property_addresses: ['4 D St, Dallas, TX 75201'],
      },
    ];
    expect(contractPropertyCount(docs)).toBe(4);
    expect(offerSubjectForDocuments(docs)).toBe('Offers: 3 contracts');
  });
});
