/**
 * frontend/src/bookmarklet/scraper.test.mjs
 *
 * Unit coverage for the shared bookmarklet validator/status formatter. Adapter
 * extraction is exercised against live pages in the Playwright verification;
 * these tests lock the business rules that must hold on every portal.
 */

import { describe, expect, it } from 'vitest';
import {
  detectPlatform,
  directoryAgentFromCard,
  directoryAgentsFromJsonLd,
  extractRealtorFromDoc,
  formatDirectoryResult,
  formatIngestResult,
  homesDirectoryContext,
  isHomesDirectoryPage,
  isSyntheticEmail,
  realEmailOrEmpty,
  toApiPayload,
  toE164,
  validateScrapedPayload,
} from './scraper.mjs';

function payload(overrides = {}) {
  return {
    address: '123 Main St, Saint Louis, MO 63111',
    agent_name: 'Jane Doe',
    agent_phone: '(314) 555-1234',
    agent_broker_phone: '',
    agent_email: '',
    _is_active: true,
    _property_type: true,
    _is_new_construction: false,
    _status_label: 'For Sale',
    source_url: 'https://example.com/listing',
    lead_source: 'Zillow',
    source: 'Zillow',
    ...overrides,
  };
}

describe('bookmarklet platform detection', () => {
  it('matches exact portal hosts and subdomains only', () => {
    expect(detectPlatform('www.zillow.com')).toBe('zillow');
    expect(detectPlatform('www.realtor.com')).toBe('realtor');
    expect(detectPlatform('www.homes.com')).toBe('homes');
    expect(detectPlatform('www.trulia.com')).toBe('trulia');
    expect(detectPlatform('www.redfin.com')).toBe('redfin');
    expect(detectPlatform('zillow.com.evil.example')).toBeNull();
    expect(detectPlatform('notzillow.com')).toBeNull();
  });
});

describe('bookmarklet shared validation', () => {
  it('accepts a qualified active single-family listing with a direct phone', () => {
    const missingEmail = payload();
    expect(validateScrapedPayload(missingEmail)).toBeNull();
    expect(toE164('(314) 555-1234')).toBe('+13145551234');
    // Task 0.7: never fabricate a placeholder address; missing email stays empty.
    expect(missingEmail.agent_email).toBe('');
    expect(toApiPayload(missingEmail).agent_email).toBeNull();
  });

  it('keeps real emails and clears legacy scraped.com placeholders', () => {
    const real = payload({ agent_email: 'Jane.Doe@Example.com' });
    expect(validateScrapedPayload(real)).toBeNull();
    expect(real.agent_email).toBe('jane.doe@example.com');
    expect(toApiPayload(real).agent_email).toBe('jane.doe@example.com');

    const legacyPlaceholder = payload({ agent_email: 'jane.doe.3145551234@scraped.com' });
    expect(validateScrapedPayload(legacyPlaceholder)).toBeNull();
    expect(legacyPlaceholder.agent_email).toBe('');
    expect(toApiPayload(legacyPlaceholder).agent_email).toBeNull();
    expect(isSyntheticEmail('jane.doe.3145551234@scraped.com')).toBe(true);
    expect(isSyntheticEmail('jane@example.com')).toBe(false);
    expect(realEmailOrEmpty('jane@example.com')).toBe('jane@example.com');
  });

  it('rejects new construction', () => {
    expect(validateScrapedPayload(payload({ _is_new_construction: true }))).toBe(
      'new construction is excluded',
    );
  });

  it('rejects non-single-family property types', () => {
    expect(validateScrapedPayload(payload({ _property_type: false }))).toBe(
      'not a single-family home',
    );
  });

  it('rejects pending/contingent/coming-soon statuses', () => {
    expect(
      validateScrapedPayload(payload({ _is_active: false, _status_label: 'Pending' })),
    ).toBe('listing is Pending');
  });

  it('rejects pages with no listing agent', () => {
    expect(validateScrapedPayload(payload({ agent_name: '' }))).toBe(
      'no listing agent found',
    );
  });

  it('rejects pages with no dialable phone', () => {
    expect(
      validateScrapedPayload(payload({ agent_phone: 'N/A', agent_broker_phone: '' })),
    ).toBe('no agent or broker phone found');
  });

  it('accepts a broker-only phone and labels it', () => {
    const brokerOnly = payload({ agent_phone: '', agent_broker_phone: '(314) 555-9999' });
    expect(validateScrapedPayload(brokerOnly)).toBeNull();
    expect(brokerOnly.agent_broker_phone).toBe('+13145559999');
  });
});

describe('bookmarklet API payload and status', () => {
  it('always sends Agent Listing and strips adapter metadata', () => {
    const api = toApiPayload(payload());
    expect(api.kanban_stage).toBe('Agent Listing');
    expect(api.source).toBe('Zillow');
    expect(api._is_active).toBeUndefined();
    expect(api._is_new_construction).toBeUndefined();
  });

  it('reports new agents and existing agents distinctly', () => {
    expect(
      formatIngestResult(payload(), {
        lead_created: true,
        agent_created: true,
        agent_restored: false,
        phone_filled: true,
        phone_type: 'direct',
        email_filled: false,
      }),
    ).toContain('New agent: Jane Doe');
    expect(
      formatIngestResult(payload(), {
        lead_created: true,
        agent_created: false,
        agent_restored: false,
        phone_filled: false,
        phone_type: null,
        email_filled: false,
      }),
    ).toContain('Agent already in database: Jane Doe');
  });

  it('reports a duplicate listing', () => {
    expect(
      formatIngestResult(payload(), {
        lead_created: false,
        agent_created: false,
        agent_restored: false,
        phone_filled: false,
        phone_type: null,
        email_filled: false,
      }),
    ).toContain('already in the database');
  });

  it('labels a broker phone in the status message', () => {
    expect(
      formatIngestResult(payload({ agent_phone: '', agent_broker_phone: '+13145559999' }), {
        lead_created: true,
        agent_created: true,
        agent_restored: false,
        phone_filled: true,
        phone_type: 'broker',
        email_filled: false,
      }),
    ).toContain('Broker phone stored');
  });
});

describe('Homes.com directory adapter', () => {
  it('recognizes directory pages but not agent profile pages', () => {
    expect(isHomesDirectoryPage('/real-estate-agents/saint-louis-mo/')).toBe(true);
    expect(isHomesDirectoryPage('/real-estate-agents/saint-louis-mo/p2/')).toBe(true);
    expect(isHomesDirectoryPage('/real-estate-agents/jane-doe/abc123/')).toBe(false);
    expect(isHomesDirectoryPage('/property/123-main-st/x/')).toBe(false);
  });

  it('extracts agent name, phone, brokerage, and profile URL from a card', () => {
    document.body.innerHTML = `
      <div class="agent-results-item">
        <span class="agent-name">Jane Directory</span>
        <span class="phone">(314) 555-0100</span>
        <span class="company">Directory Realty</span>
        <a href="/real-estate-agents/jane-directory/abc123/">View</a>
      </div>`;
    const card = document.querySelector('.agent-results-item');
    expect(directoryAgentFromCard(card, 'https://www.homes.com')).toEqual({
      name: 'Jane Directory',
      phone: '+13145550100',
      brokerage: 'Directory Realty',
      profile_url: 'https://www.homes.com/real-estate-agents/jane-directory/abc123/',
    });
  });

  it('falls back to the JSON-LD ItemList and reads the market heading', () => {
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: [
        {
          '@type': 'ListItem',
          item: {
            '@type': 'RealEstateAgent',
            name: 'Jane Directory',
            telephone: '+13145550100',
            url: 'https://www.homes.com/real-estate-agents/jane-directory/abc123/',
          },
        },
      ],
    };
    document.title = 'Real Estate Agents in Saint Louis, MO | Homes.com';
    document.body.innerHTML = `<h1>Real Estate Agents in Saint Louis, MO</h1><script type="application/ld+json">${JSON.stringify(
      ld,
    )}</script>`;
    expect(directoryAgentsFromJsonLd(document)).toEqual([
      {
        name: 'Jane Directory',
        phone: '+13145550100',
        brokerage: '',
        profile_url: 'https://www.homes.com/real-estate-agents/jane-directory/abc123/',
      },
    ]);
    expect(homesDirectoryContext(document)).toEqual({
      city: 'Saint Louis',
      state: 'MO',
    });
  });

  it('summarizes the batch result for the operator', () => {
    expect(
      formatDirectoryResult(
        { agents: new Array(48).fill({}), market_city: 'Saint Louis', market_state: 'MO' },
        {
          list_id: 'list-1',
          list_name: 'Saint Louis, MO',
          created: 12,
          existing: 36,
          skipped: 0,
          results: [],
        },
      ),
    ).toContain('48 agents: 12 new, 36 already in database, 0 skipped');
  });
});

describe('Realtor.com DOM fallback', () => {
  it('extracts the listing agent, broker phone, address, and price from visible text', () => {
    document.title = '123 Ray Ave, Old Hickory, TN 37138 | Realtor.com';
    document.body.innerHTML = `<h1>123 Ray Ave, Old Hickory, TN 37138</h1><pre>Listed by Cheryl Kypreos
Brokered by with Keller Williams Realty[(615) 425-3600]
$225,000</pre>`;

    const result = extractRealtorFromDoc(document);
    expect(result.agent_name).toBe('Cheryl Kypreos');
    expect(result.agent_broker).toBe('Keller Williams Realty');
    expect(result.agent_broker_phone).toBe('+16154253600');
    expect(result.address).toBe('123 Ray Ave, Old Hickory, TN 37138');
    expect(result.listed_price).toBe(225000);
    expect(validateScrapedPayload(result)).toBeNull();
  });

  it('maps the Next.js propertyDetails advertisers (agent + broker) correctly', () => {
    const nextData = {
      props: {
        pageProps: {
          initialReduxState: {
            propertyDetails: {
              list_price: 225000,
              status: 'for_sale',
              flags: { is_new_construction: null, is_pending: null },
              description: {
                beds: 3,
                baths_consolidated: '2',
                sqft: 1670,
                type: 'single_family',
                year_built: 1955,
                text: 'Investor special with significant repairs needed.',
              },
              location: {
                address: {
                  line: '123 Ray Ave',
                  city: 'Old Hickory',
                  state_code: 'TN',
                  postal_code: '37138',
                },
              },
              advertisers: [
                {
                  name: 'Cheryl Kypreos',
                  type: 'seller',
                  email: 'agent@example.com',
                  state_license: '355858',
                  phones: [{ number: '(678) 938-5505', type: 'BUSINESS_PHONE' }],
                  office: {
                    name: 'Keller Williams Realty',
                    phones: [{ number: '6154253600', type: 'Office' }],
                  },
                },
              ],
            },
          },
        },
      },
    };
    document.title = '123 Ray Ave, Old Hickory, TN 37138 | Realtor.com';
    document.body.innerHTML = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
      nextData,
    )}</script>`;

    const result = extractRealtorFromDoc(document);
    expect(result.agent_name).toBe('Cheryl Kypreos');
    expect(result.agent_phone).toBe('+16789385505');
    expect(result.agent_broker_phone).toBe('+16154253600');
    expect(result.agent_broker).toBe('Keller Williams Realty');
    expect(result.agent_email).toBe('agent@example.com');
    expect(result.agent_license).toBe('355858');
    expect(result.address).toBe('123 Ray Ave, Old Hickory, TN 37138');
    expect(result.listed_price).toBe(225000);
    expect(result._property_type).toBe(true);
    expect(result._is_active).toBe(true);
    expect(validateScrapedPayload(result)).toBeNull();
  });
});
