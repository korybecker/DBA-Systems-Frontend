/**
 * frontend/src/bookmarklet/scraper.js
 *
 * Vanilla JS scraper that runs inside the browser as a bookmarklet.
 * Extracts property data from Zillow listing pages via the __NEXT_DATA__ JSON.
 *
 * Architecture:
 * - Validates hostname (must be zillow.com)
 * - Bypasses SPA by re-fetching the raw HTML
 * - Extracts __NEXT_DATA__ JSON and builds a unified Lead payload
 *   with embedded agent fields (agent_name, agent_email, agent_phone)
 * - POSTs to FastAPI /api/webhook/ingest authenticated by a per-operator
 *   API key (created in the DBA System under Settings → API Keys)
 */

// ─── Constants ────────────────────────────────────────────────────────────────

const API_BASE = 'https://dba-systems-backend.onrender.com';
const LEAD_ENDPOINT = `${API_BASE}/api/webhook/ingest`;

// ─── Hostname Validation ──────────────────────────────────────────────────────

/**
 * Validates that the current page is on a Zillow domain.
 * @returns {boolean}
 */
export function validateHostname() {
  const hostname = window.location.hostname;
  return hostname.includes('zillow.com');
}

// ─── API Key ──────────────────────────────────────────────────────────────────

/**
 * Retrieves the operator's DBA API key from sessionStorage.
 * Prompts the user with window.prompt if not found.
 * Stores the prompted key back into sessionStorage (tab-session only).
 *
 * The key is a per-operator, revocable, ingest-scoped credential
 * (dba_...) created under Settings → API Keys — NOT the session JWT,
 * which must never leave the SPA.
 * @returns {Promise<string>} The API key
 */
export async function checkApiKey() {
  const stored = sessionStorage.getItem('dba_api_key');
  if (stored) {
    return stored;
  }
  const key = window.prompt('Enter your DBA API key (Settings → API Keys in the DBA System):');
  if (key) {
    sessionStorage.setItem('dba_api_key', key.trim());
    return key.trim();
  }
  return key;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Extracts the __NEXT_DATA__ JSON from raw HTML string.
 * @param {string} html - Raw HTML text of the Zillow page
 * @returns {object} Parsed __NEXT_DATA__ object
 * @throws {Error} If __NEXT_DATA__ script tag is not found
 */
function parseNextData(html) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\u0000-\uFFFF]*?)<\/script>/);
  if (!match || !match[1]) {
    throw new Error('No __NEXT_DATA__ found in HTML');
  }
  return JSON.parse(match[1]);
}

/**
 * Builds the full address string from the nested address object.
 * @param {object} addr - Zillow address object
 * @returns {string} Formatted address
 */
function formatAddress(addr) {
  if (!addr || !addr.streetAddress) return 'Address not available';
  const city = addr.addressLocality || addr.city || '';
  const state = addr.addressRegion || addr.state || '';
  const zip = addr.postalCode || addr.zipcode || '';
  return `${addr.streetAddress}, ${city}, ${state} ${zip}`.replace(/, ,/g, ',').replace(/  /g, ' ').trim();
}

/**
 * Normalizes an agent phone number to E.164 (+1XXXXXXXXXX) for storage.
 *
 * Zillow returns phones in many shapes — '314-555-1234', '(314) 555-1234',
 * '+1 314 555 1234', or an object {areacode, prefix, number} (which crashes
 * Pydantic's .strip() on the backend if sent raw). The dialer needs one
 * canonical form, and the backend's dedup keys on the last 10 digits, so
 * every variant is collapsed to '+1' + 10-digit national number.
 *
 * Numbers that don't reduce to a 10-digit US national number fall back to
 * the 'N/A' sentinel (same as a missing phone) — the backend treats it as
 * "no usable phone" and dedups by name instead.
 *
 * @param {string|object|null} rawPhone - Phone in any Zillow format
 * @returns {string} '+1XXXXXXXXXX' or 'N/A'
 */
function formatPhoneE164(rawPhone) {
  if (!rawPhone) return 'N/A';
  const rawString = typeof rawPhone === 'string' ? rawPhone
    : typeof rawPhone === 'object' && rawPhone.areacode
      ? `${rawPhone.areacode}${rawPhone.prefix}${rawPhone.number}`
      : String(rawPhone);
  const digits = rawString.replace(/\D/g, '');
  // Strip a leading US country code so '+1 314...' and '314...' agree
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return national.length === 10 ? `+1${national}` : 'N/A';
}

/**
 * Auto-generates a deterministic placeholder email from the agent's identity.
 *
 * The email MUST be stable across listings so the backend's conflict
 * resolution can deduplicate agents: scraping the same agent from two
 * different listings must produce the SAME placeholder email, otherwise
 * a duplicate agent row is created for every listing.
 *
 * Identity key: normalized name + last 10 phone digits (when available).
 *   'Jane Agent' + '(314) 555-1234' → 'jane.agent.3145551234@scraped.com'
 *   'Jane Agent' + 'N/A'            → 'jane.agent@scraped.com'
 *
 * @param {string} name - Agent full name
 * @param {string} phone - Agent phone in any format (or 'N/A')
 * @returns {string} deterministic placeholder email
 */
function generatePlaceholderEmail(name, phone) {
  const slug = (name || 'unknown').replace(/\s+/g, '.').toLowerCase();
  const digits = (phone || '').replace(/\D/g, '');
  const phoneKey = digits.length >= 10 ? digits.slice(-10) : '';
  return phoneKey ? `${slug}.${phoneKey}@scraped.com` : `${slug}@scraped.com`;
}

// ─── Main Extraction ──────────────────────────────────────────────────────────

/**
 * Fetches the current Zillow page HTML (bypassing SPA),
 * extracts the __NEXT_DATA__ JSON, and builds a single unified lead payload
 * with embedded agent fields (agent_name, agent_email, agent_phone).
 *
 * @returns {Promise<object>} lead object with agent fields embedded (agent_name, agent_email, agent_phone)
 * @throws {Error} If hostname is invalid or __NEXT_DATA__ is missing
 */
export async function extractLeadAndAgent() {
  if (!validateHostname()) {
    throw new Error('This bookmarklet only works on zillow.com');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  const response = await fetch(window.location.href, { signal: controller.signal });
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error(`Failed to fetch page: ${response.status}`);
  }

  const html = await response.text();

  const nextData = parseNextData(html);
  const props = nextData.props?.pageProps ?? {};
  // Extract ZPID from URL (used to match the right property in gdpClientCache)
  const zpidMatch = window.location.href.match(/(\d+)_zpid/);
  const zpid = zpidMatch ? zpidMatch[1] : null;

  // Agent module may live at page level or nested inside the property (GDP cache)
  let agentModule = props.contactFormRenderData?.data?.agent_module;

  // Determine property source: prefer propertyDetails, fall back to gdpClientCache
  let property = props.propertyDetails ?? {};
  if (!property || Object.keys(property).length === 0) {
    const gdpCache = props.componentProps?.gdpClientCache;
    if (gdpCache) {
      try {
        const cache = typeof gdpCache === 'string' ? JSON.parse(gdpCache) : gdpCache;
        const matches = Object.values(cache).filter(v => v?.property?.zpid == zpid);
        const fallbackMatches = matches.length === 0
          ? Object.values(cache).filter(v => v?.property)
          : matches;
        if (fallbackMatches.length > 0) {
          // Explicit key-by-key merge (later cache entries win) — identical
          // semantics to Object.assign but without dynamic spread-merge.
          const merged = {};
          for (const entry of fallbackMatches) {
            if (entry && entry.property) {
              for (const [key, value] of Object.entries(entry.property)) {
                merged[key] = value;
              }
            }
          }
          property = merged;
          if (!agentModule) {
            agentModule = property.contactFormRenderData?.data?.agent_module;
          }
        }
      } catch {
        // gdpClientCache parsing failed — leave property as {}
      }
    }
  }

  // Build Lead payload
  const priceHistory = property.priceHistory ?? [];
  const priceCuts = priceHistory.length > 1
    ? priceHistory.map(p => p.price)
    : (property.priceChange != null && property.price != null && property.priceChange < 0
      ? [property.price - property.priceChange, property.price]
      : null);

  const address = property.address;

  // Sanitize listed_price: Zillow sometimes returns string like "$235,000"
  const rawPrice = property.price;
  const sanitizedPrice = (() => {
    if (rawPrice == null) return 1; 
    const str = String(rawPrice).replace(/[^0-9.]/g, '');
    const parsed = parseFloat(str);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  })();

  // Resolve agent name and phone across multiple Zillow data sources
  const attributionInfo = property.attributionInfo;
  const contactRecipient = props.contactFormRenderData?.data?.contact_recipients?.[0];

  const agentName = attributionInfo?.agentName
    || (agentModule
      ? (agentModule.display_name || agentModule.name || agentModule.first_name || null)
      : null)
    || contactRecipient?.display_name
    || contactRecipient?.name
    || 'Unknown Agent';

  // Normalize phone to E.164 (+1XXXXXXXXXX) — see formatPhoneE164 for why.
  const rawPhone = attributionInfo?.agentPhoneNumber
    || agentModule?.phone
    || contactRecipient?.phone
    || null;
  let parsedPhone = formatPhoneE164(rawPhone);

  // DOM Fallback: if __NEXT_DATA__ didn't have the phone, pull it from the Listed by DOM block
  if (parsedPhone === 'N/A') {
    const attributionEl = document.querySelector('[data-testid="attribution-title"]');
    if (attributionEl) {
      const parent = attributionEl.closest('[data-c11n-component="Box"]') || attributionEl.parentElement;
      const text = parent ? (parent.innerText || parent.textContent) : '';
      const match = text.match(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
      if (match) {
        parsedPhone = formatPhoneE164(match[0]);
      }
    }
  }

  // Re-generate email using the newly resolved phone number
  const agentEmail = generatePlaceholderEmail(agentName, parsedPhone);

  const lead = {
    source_url: window.location.href,
    address: address ? formatAddress(address) : 'Address not available',
    listed_price: sanitizedPrice,
    beds: property.resoFacts?.bedrooms ?? null,
    baths: property.resoFacts?.bathrooms ?? null,
    sqft: property.livingAreaValue || property.livingArea || property.resoFacts?.livingArea || null,
    year_built: property.resoFacts?.yearBuilt ?? null,
    dom: property.daysOnZillow || property.daysOnMarket || null,
    raw_description: property.description || property.raw_description || null,
    price_cuts: priceCuts,
    kanban_stage: 'Agent Listing',
    // Every bookmarklet scrape is a Zillow listing by construction (the
    // hostname gate above rejects every other site) — attribute the source.
    lead_source: 'Zillow',
    agent_name: agentName,
    agent_phone: parsedPhone,
    agent_email: agentEmail,
  };

  return lead;
}

// ─── API Posting ─────────────────────────────────────────────────────────────

/**
 * POSTs a lead payload to the FastAPI /api/webhook/ingest endpoint.
 * @param {object} lead - Lead payload
 * @param {string} apiKey - Per-operator API key (dba_...)
 * @returns {Promise<string>} lead_id from response
 */
export async function postLeadToApi(lead, apiKey) {
  const response = await fetch(LEAD_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(lead),
  });

  if (!response.ok) {
    throw new Error(`Lead POST failed: ${response.status}`);
  }

  const data = await response.json();
  return data.lead_id;
}
