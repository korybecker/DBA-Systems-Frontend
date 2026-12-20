/**
 * frontend/src/bookmarklet/scraper.mjs
 *
 * Single multi-platform listing scraper bookmarklet.
 *
 * One bookmarklet, one shared ingest/status path, one strategy-pattern adapter
 * per supported portal:
 *   - Zillow      (__NEXT_DATA__ + attributionInfo; refetch with DOM fallback)
 *   - Realtor.com (Next.js propertyDetails; refetch with 429 backoff)
 *   - Homes.com   (JSON-LD RealEstateListing/offers.offeredBy)
 *   - Trulia      (__NEXT_DATA__ from the already-loaded page; refetch is 403)
 *
 * Every adapter normalizes to the same payload. The shared validator enforces
 * the business rules the operator cares about (active for-sale, single-family,
 * not new construction, listing agent present, at least one phone), and the
 * shared post/format path owns the "agent already in database" message so it
 * can never drift between platforms.
 *
 * The bookmarklet runs in the page's own origin, so it uses sessionStorage for
 * the API key (one prompt per portal origin per tab session) and a same-origin
 * fetch to re-read listing HTML where the portal permits it.
 */

// Overridable for local Playwright verification; production uses the Render API.
const API_BASE =
  (typeof window !== 'undefined' && window.__DBA_API_BASE__) ||
  'https://dba-systems-backend.onrender.com';

const API_KEY_STORAGE = 'dba_api_key';
const SUPPORTED_PLATFORMS = ['Zillow', 'Realtor.com', 'Homes.com', 'Trulia'];

// ============================================================================
// Shared helpers
// ============================================================================

function cleanText(value) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
}

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = cleanText(value).replace(/[^0-9.-]/g, '');
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function toInteger(value) {
  const number = toNumber(value);
  return number == null ? null : Math.round(number);
}

function digitsOnly(value) {
  return String(value == null ? '' : value).replace(/\D/g, '');
}

function toE164(value) {
  const digits = digitsOnly(value);
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return '';
}

function phoneFrom(value) {
  if (value == null) return '';
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = phoneFrom(item);
      if (found) return found;
    }
    return '';
  }
  if (typeof value === 'object') {
    for (const key of ['number', 'phone', 'phone_number', 'telephone', 'value', 'formatted']) {
      if (value[key] != null) {
        const found = phoneFrom(value[key]);
        if (found) return found;
      }
    }
    return '';
  }
  return toE164(value);
}

function phoneFromText(text) {
  const matches = cleanText(text).match(/\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g) || [];
  for (const match of matches) {
    const phone = toE164(match);
    if (phone) return phone;
  }
  return '';
}

const SYNTHETIC_EMAIL_DOMAIN = 'scraped.com';

function isSyntheticEmail(value) {
  const cleaned = cleanText(value).toLowerCase();
  const at = cleaned.lastIndexOf('@');
  return at >= 0 && cleaned.slice(at + 1) === SYNTHETIC_EMAIL_DOMAIN;
}

function realEmailOrEmpty(value) {
  const cleaned = cleanText(value).toLowerCase();
  return cleaned && !isSyntheticEmail(cleaned) ? cleaned : '';
}

function hostMatches(hostname, domain) {
  const host = String(hostname || '').toLowerCase();
  return host === domain || host.endsWith(`.${domain}`);
}

function detectPlatform(hostname = window.location.hostname) {
  if (hostMatches(hostname, 'zillow.com')) return 'zillow';
  if (hostMatches(hostname, 'realtor.com')) return 'realtor';
  if (hostMatches(hostname, 'homes.com')) return 'homes';
  if (hostMatches(hostname, 'trulia.com')) return 'trulia';
  if (hostMatches(hostname, 'redfin.com')) return 'redfin';
  return null;
}

function parseNumberScript(doc, id = '__NEXT_DATA__') {
  const node = doc.getElementById ? doc.getElementById(id) : null;
  if (!node || !node.textContent) return null;
  try {
    return JSON.parse(node.textContent);
  } catch (error) {
    return null;
  }
}

function parseJsonLd(doc) {
  const nodes = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  const objects = [];
  for (const node of nodes) {
    try {
      objects.push(JSON.parse(node.textContent));
    } catch (error) {
      // Ignore malformed JSON-LD blocks; other blocks may still carry the listing.
    }
  }
  return objects;
}

function deepFind(root, predicate, maxDepth = 9) {
  const seen = new Set();
  function walk(node, depth) {
    if (!node || typeof node !== 'object' || depth > maxDepth || seen.has(node)) return null;
    seen.add(node);
    if (predicate(node)) return node;
    const values = Array.isArray(node) ? node : Object.values(node);
    for (const value of values) {
      const result = walk(value, depth + 1);
      if (result) return result;
    }
    return null;
  }
  return walk(root, 0);
}

function addressFromParts(street, city, state, zip) {
  const line1 = cleanText(street);
  const line2 = [cleanText(city), cleanText(state)].filter(Boolean).join(', ');
  const line3 = cleanText(zip);
  return [line1, [line2, line3].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

function isRecentYear(year) {
  const built = toInteger(year);
  return built != null && built >= new Date().getFullYear() - 1;
}

function classifyPropertyType(value) {
  const text = cleanText(value).toLowerCase();
  if (!text) return null;
  if (/(condo|townhouse|town home|multi[- ]?family|duplex|triplex|apartment|land|lot|mobile)/.test(text)) {
    return false;
  }
  if (/(single|house|residence|detached)/.test(text)) return true;
  return null;
}

function classifyActive(value) {
  const text = cleanText(value).toLowerCase();
  if (!text) return null;
  if (/(pending|contingent|coming soon|sold|off market|off-market|closed|auction)/.test(text)) {
    return false;
  }
  if (/(for sale|active|available|in stock)/.test(text)) return true;
  return null;
}

async function fetchDocument(url) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`page fetch failed (${response.status})`);
  }
  const html = await response.text();
  return new DOMParser().parseFromString(html, 'text/html');
}

function firstPhoneInDocument(doc) {
  return phoneFromText(doc.body?.innerText || '');
}

// ============================================================================
// Zillow adapter
// ============================================================================

function zillowAddress(property) {
  const address = property.address || {};
  if (typeof address === 'string') return cleanText(address);
  const formatted = addressFromParts(
    address.streetAddress || address.street_address,
    address.city,
    address.state,
    address.zipcode || address.zip,
  );
  return formatted || cleanText(property.addressString || property.formattedAddress);
}

function zillowAgent(property) {
  const attribution = property.attributionInfo || {};
  let agentName = cleanText(attribution.agentName);
  let agentPhone = toE164(attribution.agentPhoneNumber);
  let agentBroker = cleanText(attribution.brokerName || attribution.brokerageName);
  let agentBrokerPhone = toE164(attribution.brokerPhoneNumber);
  let agentEmail = cleanText(attribution.agentEmail);
  let agentLicense = cleanText(attribution.agentLicenseNumber);

  const listedBy = Array.isArray(property.listedBy) ? property.listedBy : [];
  for (const group of listedBy) {
    const elements = Array.isArray(group?.elements) ? group.elements : [];
    const values = {};
    for (const element of elements) {
      if (element?.id) values[element.id] = cleanText(element.text);
    }
    if (group.id === 'LISTING_AGENT') {
      if (!agentName) agentName = values.NAME || '';
      if (!agentPhone) agentPhone = toE164(values.PHONE);
    }
    if (group.id === 'BROKER') {
      if (!agentBroker) agentBroker = values.NAME || '';
      if (!agentBrokerPhone) agentBrokerPhone = toE164(values.PHONE);
    }
  }

  const modules = [property.agent_module, property.listingAgent, property.agentInfo].filter(Boolean);
  for (const module of modules) {
    if (!agentName) agentName = cleanText(module.agentName || module.name || module.fullName);
    if (!agentPhone) agentPhone = phoneFrom(module.agentPhoneNumber || module.phone);
    if (!agentBroker) agentBroker = cleanText(module.brokerName || module.brokerageName);
    if (!agentEmail) agentEmail = cleanText(module.agentEmail || module.email);
  }

  if (!agentName || !agentPhone) {
    const contactBoxes = property.contactBoxData || property.contactBox || [];
    for (const box of Array.isArray(contactBoxes) ? contactBoxes : [contactBoxes]) {
      if (!box) continue;
      if (!agentName) agentName = cleanText(box.agentName || box.name);
      if (!agentPhone) agentPhone = phoneFrom(box.phoneNumber || box.phone);
    }
  }

  if (!agentName) {
    const title = cleanText(document.title);
    const match = title.match(/listed by\s+([^|,-]+)/i);
    if (match) agentName = cleanText(match[1]);
  }
  if (!agentPhone) {
    const text = document.body?.innerText || '';
    const index = text.search(/listed by|listing agent/i);
    if (index >= 0) agentPhone = phoneFromText(text.slice(index, index + 300));
  }

  return { agentName, agentPhone, agentBrokerPhone, agentBroker, agentEmail, agentLicense };
}

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value;
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    return value;
  }
}

function zillowPropertyFromData(data) {
  const direct = data?.props?.pageProps?.property;
  if (direct) return direct;
  const componentProps = data?.props?.pageProps?.componentProps || {};
  const cache = parseMaybeJson(componentProps.gdpClientCache || componentProps.gdpClientCacheString);
  if (cache && typeof cache === 'object') {
    for (const value of Object.values(cache)) {
      if (value?.property) return value.property;
    }
  }
  if (componentProps.property) return componentProps.property;
  return deepFind(data, (node) => {
    return Boolean(
      node &&
        (node.zpid || node.homeType || node.price) &&
        (node.address || node.streetAddress) &&
        (node.attributionInfo || node.bedrooms || node.livingArea),
    );
  });
}

function extractZillow() {
  return (async () => {
    let doc = document;
    try {
      doc = await fetchDocument(window.location.href);
    } catch (error) {
      // Zillow can rate-limit the refetch; the already-loaded page still has
      // the hydration script, so fall back to it instead of failing.
      if (!document.getElementById('__NEXT_DATA__')) throw error;
    }
    const data = parseNumberScript(doc);
    if (!data) throw new Error('could not read Zillow __NEXT_DATA__');
    const property = zillowPropertyFromData(data);
    if (!property) throw new Error('could not find the Zillow listing object');

    const resoFacts = property.resoFacts || {};
    const listingSubType = property.listingSubType || {};
    const statusText = [
      property.statusType,
      property.listingStatus,
      property.marketStatus,
      property.homeStatus,
      property.attributionInfo?.trueStatus,
      property.listingMetadata?.status,
      property.listingMetadata?.listingType,
      property.listingMetadata?.isComingSoon ? 'Coming Soon' : '',
      listingSubType.isPending ? 'Pending' : '',
      listingSubType.isComingSoon ? 'Coming Soon' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const agent = zillowAgent(property);
    const priceHistory = Array.isArray(property.priceHistory) ? property.priceHistory : [];
    const priceCuts = priceHistory
      .map((entry) => toNumber(entry.priceChange || entry.price))
      .filter((value) => value != null);

    return {
      source_url: window.location.href,
      address: zillowAddress(property),
      listed_price: toNumber(property.price),
      beds: toInteger(property.bedrooms),
      baths: toNumber(property.bathrooms),
      sqft: toInteger(property.livingAreaValue || property.livingArea || resoFacts.livingArea),
      year_built: toInteger(property.yearBuilt || resoFacts.yearBuilt),
      dom: toInteger(property.daysOnZillow || property.timeOnZillow),
      price_cuts: priceCuts,
      raw_description: cleanText(property.description).slice(0, 5000),
      lead_source: 'Zillow',
      source: 'Zillow',
      kanban_stage: 'Agent Listing',
      agent_name: agent.agentName,
      agent_phone: agent.agentPhone,
      agent_broker_phone: agent.agentBrokerPhone,
      agent_broker: agent.agentBroker,
      agent_license: agent.agentLicense,
      agent_email: agent.agentEmail,
      _is_active: classifyActive(statusText),
      _status_label: statusText,
      _property_type: classifyPropertyType(
        property.homeType || property.propertyTypeDimension || resoFacts.propertyType,
      ),
      _is_new_construction:
        property.isNewConstruction === true ||
        resoFacts.isNewConstruction === true ||
        property.newConstruction === true ||
        listingSubType.isNewHome === true ||
        isRecentYear(property.yearBuilt),
    };
  })();
}

// ============================================================================
// Realtor.com adapter
// ============================================================================

function realtorDetailsFromData(data) {
  const preferred = data?.props?.pageProps?.initialReduxState?.propertyDetails;
  if (preferred) return preferred;
  return deepFind(data, (node) => {
    return Boolean(
      node &&
        typeof node === 'object' &&
        (node.location || node.address) &&
        (node.advertisers || node.agents || node.description) &&
        (node.list_price != null || node.price != null),
    );
  });
}

function realtorAddress(details) {
  const location = details.location || {};
  const address = location.address || details.address || {};
  if (typeof address === 'string') return cleanText(address);
  const formatted = addressFromParts(
    address.line || address.street_address || address.streetAddress,
    address.city || location.city,
    address.state_code || address.state || location.state_code,
    address.postal_code || address.zip || location.postal_code,
  );
  return formatted || cleanText(details.address_string || location.address_string);
}

function realtorPhones(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(phoneFrom).filter(Boolean);
  if (typeof value === 'object') {
    return ['number', 'phone', 'phone_number', 'telephone']
      .map((key) => phoneFrom(value[key]))
      .filter(Boolean);
  }
  const phone = phoneFrom(value);
  return phone ? [phone] : [];
}

function realtorAgent(details) {
  const advertisers = details.advertisers || details.agents || [];
  const advertiser = Array.isArray(advertisers) ? advertisers[0] || {} : advertisers;
  const office = advertiser.office || advertiser.broker || advertiser.company || {};
  const agentName = cleanText(
    advertiser.name || advertiser.full_name || advertiser.agent?.name || advertiser.agent_name,
  );
  const agentBroker = cleanText(
    office.name ||
      advertiser.officeName ||
      advertiser.broker?.name ||
      advertiser.broker_name ||
      advertiser.company_name,
  );
  const advertiserPhones = realtorPhones(advertiser.phones || advertiser.phone);
  const officePhones = realtorPhones(office.phones || office.phone);
  const advertiserType = cleanText(advertiser.type || advertiser.agent_type).toLowerCase();

  // Realtor.com's first advertiser is the listing agent ("seller"); the office
  // block is the brokerage. Keep both, preferring the agent number and storing
  // the office line as secondary. Only label the advertiser number as broker
  // when the payload explicitly says the advertiser is an office/broker entry.
  let agentPhone = '';
  let agentBrokerPhone = '';
  if (advertiserPhones.length && !/(broker|office|company)/.test(advertiserType)) {
    agentPhone = advertiserPhones[0];
    agentBrokerPhone = officePhones[0] || '';
  } else {
    agentBrokerPhone = officePhones[0] || advertiserPhones[0] || '';
  }

  return {
    agentName,
    agentPhone,
    agentBrokerPhone,
    agentBroker,
    agentEmail: cleanText(advertiser.email || office.email),
    agentLicense: cleanText(
      advertiser.license || advertiser.license_number || advertiser.state_license || office.license,
    ),
  };
}

function extractRealtorFromDoc(doc) {
  const data = parseNumberScript(doc);
  const details = data ? realtorDetailsFromData(data) : null;
  if (details) {
    const flags = details.flags || {};
    const description = details.description || {};
    const agent = realtorAgent(details);
    const statusText = [
      details.status,
      flags.is_pending ? 'Pending' : '',
      flags.is_contingent ? 'Contingent' : '',
      flags.is_coming_soon ? 'Coming Soon' : '',
      flags.is_sold ? 'Sold' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return {
      source_url: window.location.href,
      address: realtorAddress(details),
      listed_price: toNumber(details.list_price ?? details.price),
      beds: toInteger(description.beds ?? details.beds),
      baths: toNumber(description.baths ?? details.baths),
      sqft: toInteger(description.sqft ?? details.sqft),
      year_built: toInteger(description.year_built ?? description.yearBuilt ?? details.year_built),
      dom: toInteger(details.list_date ? Math.max(0, Math.floor((Date.now() - new Date(details.list_date).getTime()) / 86400000)) : details.days_on_market),
      price_cuts: [],
      raw_description: cleanText(description.text || description.description).slice(0, 5000),
      lead_source: 'Realtor.com',
      source: 'Realtor.com',
      kanban_stage: 'Agent Listing',
      agent_name: agent.agentName,
      agent_phone: agent.agentPhone,
      agent_broker_phone: agent.agentBrokerPhone,
      agent_broker: agent.agentBroker,
      agent_email: agent.agentEmail,
      agent_license: agent.agentLicense,
      _is_active: classifyActive(statusText) ?? (flags.is_pending || flags.is_contingent || flags.is_sold || flags.is_coming_soon ? false : true),
      _status_label: statusText,
      _property_type: classifyPropertyType(
        description.type || description.property_type || details.property_type,
      ),
      _is_new_construction:
        flags.is_new_construction === true ||
        /new construction|new build|newly built/i.test(
          `${description.type || ''} ${description.text || ''}`.slice(0, 600),
        ) ||
        isRecentYear(description.year_built ?? details.year_built),
    };
  }

  // DOM fallback for pages where the Next.js payload is unavailable.
  const text = doc.body?.innerText || document.body?.innerText || doc.body?.textContent || document.body?.textContent || '';
  const listedBy = text.match(/Listed by\s+([^\n]+)/i);
  const brokeredBy = text.match(/Brokered by\s+([^\n]+)/i);
  const heading = cleanText(doc.querySelector('h1')?.innerText || document.querySelector('h1')?.innerText);
  const address = heading || cleanText(doc.title.split('|')[0]);
  const agentName = cleanText(listedBy?.[1] || '').replace(/\s*[\[(].*$/, '');
  const agentBroker = cleanText(brokeredBy?.[1] || '')
    .replace(/^with\s+/i, '')
    .replace(/\s*[\[(].*$/, '');
  const agentBrokerPhone = phoneFromText(text);
  if (!agentName || !address || !agentBrokerPhone) {
    throw new Error('Realtor.com page did not expose the listing agent, property, and phone');
  }
  return {
    source_url: window.location.href,
    address,
    listed_price: (() => {
      const prices = (text.match(/\$[\d,]+/g) || [])
        .map((value) => toNumber(value))
        .filter((value) => value != null && value >= 10000);
      return prices[0] ?? null;
    })(),
    beds: null,
    baths: null,
    sqft: null,
    year_built: null,
    dom: null,
    price_cuts: [],
    raw_description: '',
    lead_source: 'Realtor.com',
    source: 'Realtor.com',
    kanban_stage: 'Agent Listing',
    agent_name: agentName,
    agent_phone: '',
    agent_broker_phone: agentBrokerPhone,
    agent_broker: agentBroker,
    agent_license: '',
    agent_email: '',
    _is_active: null,
    _status_label: '',
    _property_type: null,
    _is_new_construction: false,
  };
}

function extractRealtor() {
  return (async () => {
    // Realtor.com detail pages are Next.js and server-render __NEXT_DATA__.
    // If the operator arrived via client-side search navigation the document
    // script can be stale, so refetch the current URL first (same-origin).
    let doc = document;
    try {
      doc = await fetchDocument(window.location.href);
    } catch (error) {
      if (error.message.includes('(429)') || error.message.includes('(403)')) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        try {
          doc = await fetchDocument(window.location.href);
        } catch (retryError) {
          // Keep the already-loaded document and use its visible DOM/data.
          doc = document;
        }
      } else {
        doc = document;
      }
    }
    return extractRealtorFromDoc(doc);
  })();
}

// ============================================================================
// Homes.com adapter
// ============================================================================

function homesListingFromDoc(doc) {
  const blocks = parseJsonLd(doc);
  for (const block of blocks) {
    const graph = Array.isArray(block?.['@graph']) ? block['@graph'] : [block];
    for (const entry of graph) {
      if (entry?.offers?.offeredBy || entry?.offers?.offered_by) return entry;
    }
  }
  return null;
}

function homesAddress(entity, doc) {
  const address = entity?.mainEntity?.address || entity?.address || {};
  const formatted = addressFromParts(
    address.streetAddress,
    address.addressLocality,
    address.addressRegion,
    address.postalCode,
  );
  if (formatted) return formatted;
  const title = cleanText(doc.title || document.title).split('|')[0];
  return cleanText(title);
}

function extractHomes() {
  return (async () => {
    let doc = document;
    let entity = homesListingFromDoc(doc);
    if (!entity) {
      try {
        doc = await fetchDocument(window.location.href);
        entity = homesListingFromDoc(doc);
      } catch (error) {
        // Fall through to the visible-page fallback below.
      }
    }

    const bodyText = cleanText(doc.body?.innerText || '').slice(0, 1600);
    const offer = entity?.offers || {};
    const offeredBy = Array.isArray(offer.offeredBy)
      ? offer.offeredBy[0]
      : offer.offeredBy || {};
    const mainEntity = entity?.mainEntity || {};
    const address = homesAddress(entity, doc);
    const offeredPhone = phoneFrom(offeredBy.telephone || offeredBy.contactPoint);
    const agentName = cleanText(offeredBy.name);
    const broker = cleanText(offeredBy.memberOf?.name || offer.seller?.name);
    const licenseMatch = (doc.body?.innerText || document.body?.innerText || '').match(
      /License\s*#?\s*([A-Z0-9-]+)/i,
    );

    if (!entity && (!agentName || !address)) {
      throw new Error('Homes.com page did not expose the listing agent and property');
    }
    if (!agentName) throw new Error('Homes.com page did not expose the listing agent');

    const category = cleanText(mainEntity.accommodationCategory);
    const propertyType =
      category || mainEntity['@type'] || '';
    const newConstruction =
      isRecentYear(mainEntity.yearBuilt) ||
      /new construction|newly built/i.test(bodyText.slice(0, 600));

    return {
      source_url: window.location.href,
      address,
      listed_price: toNumber(offer.price),
      beds: toInteger(mainEntity.numberOfBedrooms),
      baths: toNumber(mainEntity.numberOfBathroomsTotal),
      sqft: toInteger(mainEntity.floorSize?.value),
      year_built: toInteger(mainEntity.yearBuilt),
      dom: null,
      price_cuts: [],
      raw_description: '',
      lead_source: 'Homes.com',
      source: 'Homes.com',
      kanban_stage: 'Agent Listing',
      agent_name: agentName,
      agent_phone: offeredPhone,
      agent_broker_phone: '',
      agent_broker: broker,
      agent_license: cleanText(licenseMatch?.[1]),
      agent_email: cleanText(offeredBy.email || offeredBy.contactPoint?.email),
      _is_active: classifyActive(
        `${offer.availability || ''} ${bodyText.slice(0, 800)}`,
      ),
      _status_label: cleanText(bodyText.slice(0, 120)),
      _property_type: classifyPropertyType(propertyType),
      _is_new_construction: newConstruction,
    };
  })();
}

// ============================================================================
// Homes.com directory adapter
// ============================================================================

function isHomesDirectoryPage(pathname = window.location.pathname) {
  // /real-estate-agents/saint-louis-mo/ or /real-estate-agents/saint-louis-mo/p2/
  // Agent profile pages have a third path segment (/name/id/) and are excluded.
  return /^\/real-estate-agents\/[^/]+(?:\/p\d+)?\/?$/.test(pathname || '');
}

function homesDirectoryContext(doc = document) {
  const heading = cleanText(
    doc.querySelector('h1')?.innerText ||
      doc.querySelector('h1')?.textContent ||
      doc.title,
  );
  const match = heading.match(/agents\s+in\s+(.+?),\s*([A-Z]{2})/i);
  if (match) {
    return {
      city: cleanText(match[1]),
      state: match[2].toUpperCase(),
    };
  }
  const pathMatch = (doc.location?.pathname || window.location.pathname).match(
    /\/real-estate-agents\/([^/]+?)-([a-z]{2})(?:\/|$)/i,
  );
  if (pathMatch) {
    return {
      city: pathMatch[1].replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      state: pathMatch[2].toUpperCase(),
    };
  }
  throw new Error('could not determine the directory market from this page');
}

function directoryAgentFromCard(card, baseUrl) {
  const name = cleanText(
    card.querySelector('.agent-name')?.textContent ||
      card.querySelector('[class*="agent-name"]')?.textContent,
  );
  const phone = phoneFromText(
    card.querySelector('.phone')?.textContent ||
      card.querySelector('[class*="phone"]')?.textContent ||
      card.textContent,
  );
  const brokerage = cleanText(
    card.querySelector('.company')?.textContent ||
      card.querySelector('[class*="company"]')?.textContent,
  );
  const profileLink = [...card.querySelectorAll('a[href*="/real-estate-agents/"]')]
    .map((a) => a.getAttribute('href') || '')
    .find((href) => /\/real-estate-agents\/[^/]+\/[^/]+\/?$/.test(href));
  let profileUrl = '';
  if (profileLink) {
    try {
      profileUrl = new URL(profileLink, baseUrl || window.location.origin).href;
    } catch (error) {
      profileUrl = profileLink;
    }
  }
  return { name, phone, brokerage, profile_url: profileUrl };
}

function directoryAgentsFromJsonLd(doc) {
  const blocks = parseJsonLd(doc);
  for (const block of blocks) {
    const graph = Array.isArray(block?.['@graph']) ? block['@graph'] : [block];
    for (const entry of graph) {
      const list =
        entry?.['@type'] === 'ItemList'
          ? entry
          : entry?.mainEntity?.['@type'] === 'ItemList'
            ? entry.mainEntity
            : null;
      if (!list?.itemListElement) continue;
      return list.itemListElement
        .map((wrapper) => wrapper?.item || wrapper)
        .map((item) => ({
          name: cleanText(item?.name),
          phone: phoneFrom(item?.telephone),
          brokerage: cleanText(item?.worksFor?.name || item?.memberOf?.name),
          profile_url: cleanText(item?.url),
        }))
        .filter((agent) => agent.name || agent.phone);
    }
  }
  return [];
}

function extractHomesDirectoryAgents() {
  return (async () => {
    let doc = document;
    let agents = [...doc.querySelectorAll('.agent-results-item')]
      .map((card) => directoryAgentFromCard(card, window.location.origin))
      .filter((agent) => agent.name || agent.phone);

    if (!agents.length) {
      try {
        const fetched = await fetchDocument(window.location.href);
        doc = fetched;
        agents = [...fetched.querySelectorAll('.agent-results-item')]
          .map((card) => directoryAgentFromCard(card, window.location.origin))
          .filter((agent) => agent.name || agent.phone);
      } catch (error) {
        // Fall through to the JSON-LD fallback on the current document.
      }
    }
    if (!agents.length) agents = directoryAgentsFromJsonLd(doc);

    // Cards can repeat (carousel/duplicate render); keep one row per phone/name.
    const seen = new Set();
    agents = agents.filter((agent) => {
      const key = agent.phone || `${agent.name}|${agent.brokerage}`;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (!agents.length) {
      throw new Error(
        'no Homes.com directory agent cards were found on this page',
      );
    }
    const context = homesDirectoryContext(doc);
    return {
      source: 'Homes.com',
      source_url: window.location.href,
      market_city: context.city,
      market_state: context.state,
      agents,
    };
  })();
}

// ============================================================================
// Trulia adapter
// ============================================================================

function truliaYearBuilt(home) {
  const highlights = home.features?.highlightedInfoAttributes || [];
  for (const item of highlights) {
    if (/year built/i.test(cleanText(item?.attribute?.formattedName))) {
      return toInteger(item?.attribute?.formattedValue);
    }
  }
  const text = `${home.description?.value || ''} ${document.body?.innerText || ''}`.slice(0, 2000);
  const match = text.match(/(?:built in|completed in)\s+(\d{4})/i);
  return match ? toInteger(match[1]) : null;
}

function extractTrulia() {
  return (async () => {
    const data = parseNumberScript(document);
    if (!data) {
      throw new Error(
        'Trulia does not allow re-reading the page; reload the listing page and click the bookmarklet again.',
      );
    }
    const home = data?.props?.homeDetails;
    if (!home) throw new Error('could not find the Trulia listing object');

    const active = home.activeListing || home.activeForSaleListing || {};
    const provider = active.provider || home.provider || {};
    const activeAgent = provider.listingAgent || {};
    const fallbackAgent = home.provider?.listingAgent || {};
    const agentName = cleanText(activeAgent.name || fallbackAgent.name);
    const agentPhone = phoneFrom(
      activeAgent.phone || fallbackAgent.phone || home.description?.contactPhoneNumber,
    );
    const broker = cleanText(
      provider.broker?.name || home.provider?.broker?.name || home.activeListing?.provider?.broker?.name,
    );
    const status = home.currentStatus || {};
    const statusLabel = cleanText(status.label);
    const description = cleanText(home.description?.value);
    const yearBuilt = truliaYearBuilt(home);
    const propertyType = home.propertyType?.value || home.propertyType?.formattedName;

    if (!agentName) throw new Error('Trulia page did not expose the listing agent');

    const sectionFeatures = (home.features?.sectionedCategories || []).flatMap(
      (section) => section.moreFeatures || [],
    );
    const domMatch = cleanText(
      sectionFeatures
        .map((feature) => `${feature?.attribute?.formattedName || ''} ${feature?.attribute?.formattedValue || ''}`)
        .join(' '),
    ).match(/Days on Market[^\d]*(\d+)/i);

    return {
      source_url: window.location.href,
      address: cleanText(home.location?.homeFormattedAddress || home.location?.formattedAddress),
      listed_price: toNumber(home.price?.price),
      beds: toInteger(home.bedrooms?.value),
      baths: toNumber(home.bathrooms?.value),
      sqft: toInteger((home.floorSpace?.formattedDimension || '').match(/[\d,]+/)?.[0]),
      year_built: yearBuilt,
      dom: toInteger(domMatch?.[1]),
      price_cuts: [],
      raw_description: description.slice(0, 5000),
      lead_source: 'Trulia',
      source: 'Trulia',
      kanban_stage: 'Agent Listing',
      agent_name: agentName,
      agent_phone: agentPhone,
      agent_broker_phone: '',
      agent_broker: broker,
      agent_license: '',
      agent_email: '',
      _is_active: status.isActiveForSale === true
        ? !/coming soon|pending|contingent|sold|off market/i.test(statusLabel)
        : classifyActive(statusLabel),
      _status_label: statusLabel,
      _property_type: classifyPropertyType(propertyType),
      _is_new_construction:
        isRecentYear(yearBuilt) ||
        (/^new(ly)? (construction|constructed|built)|^brand new/i.test(description) &&
          (yearBuilt == null || yearBuilt >= new Date().getFullYear() - 3)),
    };
  })();
}

// ============================================================================
// Shared validation / ingest / status
// ============================================================================

const ADAPTERS = {
  zillow: extractZillow,
  realtor: extractRealtor,
  homes: extractHomes,
  trulia: extractTrulia,
};

function validateScrapedPayload(payload) {
  if (!payload || !cleanText(payload.address) || /address not available/i.test(payload.address)) {
    return 'no property address';
  }
  if (!cleanText(payload.agent_name) || /unknown agent/i.test(payload.agent_name)) {
    return 'no listing agent found';
  }
  if (payload._is_active === false) {
    return `listing is ${cleanText(payload._status_label) || 'not active'}`;
  }
  if (payload._property_type === false) {
    return 'not a single-family home';
  }
  if (payload._is_new_construction === true) {
    return 'new construction is excluded';
  }

  payload.agent_phone = toE164(payload.agent_phone) || '';
  payload.agent_broker_phone = toE164(payload.agent_broker_phone) || '';
  if (payload.agent_phone && payload.agent_phone === payload.agent_broker_phone) {
    payload.agent_broker_phone = '';
  }
  if (!payload.agent_phone && !payload.agent_broker_phone) {
    return 'no agent or broker phone found';
  }
  // Never fabricate an email. Missing (or legacy synthetic) addresses are sent
  // as absent; the backend stores email=NULL with email_status='unknown'.
  payload.agent_email = realEmailOrEmpty(payload.agent_email);
  return null;
}

function toApiPayload(payload) {
  return {
    source_url: payload.source_url,
    address: payload.address,
    listed_price: payload.listed_price ?? null,
    beds: payload.beds ?? null,
    baths: payload.baths ?? null,
    sqft: payload.sqft ?? null,
    year_built: payload.year_built ?? null,
    dom: payload.dom ?? null,
    price_cuts: Array.isArray(payload.price_cuts) ? payload.price_cuts : null,
    raw_description: payload.raw_description || null,
    lead_source: payload.lead_source,
    source: payload.source,
    kanban_stage: 'Agent Listing',
    agent_name: payload.agent_name,
    agent_email: realEmailOrEmpty(payload.agent_email) || null,
    agent_phone: payload.agent_phone || null,
    agent_broker_phone: payload.agent_broker_phone || null,
    agent_broker: payload.agent_broker || null,
    agent_license: payload.agent_license || null,
  };
}

async function checkApiKey() {
  let key = sessionStorage.getItem(API_KEY_STORAGE) || '';
  if (!key) {
    key = (window.prompt('DBA API key (Settings -> API Keys):') || '').trim();
    if (!key) return '';
    sessionStorage.setItem(API_KEY_STORAGE, key);
  }
  return key;
}

async function postLeadToApi(payload, apiKey) {
  const response = await fetch(`${API_BASE}/api/webhook/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(toApiPayload(payload)),
  });

  if (!response.ok) {
    if (response.status === 401) sessionStorage.removeItem(API_KEY_STORAGE);
    let detail = '';
    try {
      const problem = await response.json();
      detail = problem?.detail || problem?.title || '';
    } catch (error) {
      // Non-JSON error body; the status is still useful.
    }
    throw new Error(`upload failed (${response.status})${detail ? `: ${detail}` : ''}`);
  }
  return response.json();
}

async function postDirectoryAgentsToApi(directory, apiKey) {
  const response = await fetch(`${API_BASE}/api/webhook/ingest/directory-agents`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      source: directory.source,
      source_url: directory.source_url,
      market_city: directory.market_city,
      market_state: directory.market_state,
      agents: directory.agents.map((agent) => ({
        name: agent.name,
        phone: agent.phone || null,
        phone_secondary: agent.phone_secondary || null,
        email: realEmailOrEmpty(agent.email) || null,
        brokerage: agent.brokerage || null,
        license: agent.license || null,
        profile_url: agent.profile_url || null,
      })),
    }),
  });

  if (!response.ok) {
    if (response.status === 401) sessionStorage.removeItem(API_KEY_STORAGE);
    let detail = '';
    try {
      const problem = await response.json();
      detail = problem?.detail || problem?.title || '';
    } catch (error) {
      // Non-JSON error body; the status is still useful.
    }
    throw new Error(`directory upload failed (${response.status})${detail ? `: ${detail}` : ''}`);
  }
  return response.json();
}

function formatDirectoryResult(directory, result) {
  const count = directory.agents.length;
  const listNote = result.list_id
    ? ` Added to the "${result.list_name}" Directory list.`
    : ' No new Directory list was needed.';
  return (
    `DBA: Homes.com Directory - ${count} agents: ` +
    `${result.created} new, ${result.existing} already in database, ` +
    `${result.skipped} skipped.${listNote}`
  );
}

function formatIngestResult(payload, result) {
  const name = payload.agent_name || result.agent_name || 'agent';
  const phoneNote =
    result.phone_type === 'broker'
      ? ' Broker phone stored (no direct number found).'
      : result.phone_filled
        ? ' Direct phone stored.'
        : '';
  const emailNote = result.email_filled ? ' Email stored.' : '';

  if (result.lead_created === false) {
    return `DBA: Agent already in database: ${name} - this listing is already in the database.`;
  }
  if (result.agent_created) {
    return `DBA: New agent: ${name} - listing added.${phoneNote}${emailNote}`;
  }
  const restored = result.agent_restored ? ' (restored from trash)' : '';
  return `DBA: Agent already in database: ${name}${restored} - listing added.${phoneNote}${emailNote}`;
}

async function runScraper() {
  const platform = detectPlatform();
  if (!platform) {
    throw new Error(
      `this page is not a supported listing site (supported: ${SUPPORTED_PLATFORMS.join(', ')})`,
    );
  }
  if (platform === 'redfin') {
    throw new Error(
      'Redfin is launch-only: its listing pages expose the agent name and brokerage, not a listing-agent phone. Use Homes.com/Trulia for the phone or add a phone source before capturing Redfin.',
    );
  }
  const key = await checkApiKey();
  if (!key) return '';

  if (platform === 'homes' && isHomesDirectoryPage()) {
    const directory = await extractHomesDirectoryAgents();
    const result = await postDirectoryAgentsToApi(directory, key);
    return formatDirectoryResult(directory, result);
  }
  if (platform === 'homes' && window.location.pathname.startsWith('/real-estate-agents/')) {
    throw new Error(
      'This is a Homes.com agent profile page. Use the Homes.com Directory results page (Market Search -> Homes.com Directory) so the bookmarklet can import the agent cards.',
    );
  }

  const payload = await ADAPTERS[platform]();
  const skipReason = validateScrapedPayload(payload);
  if (skipReason) {
    return `DBA: Skipped - ${skipReason}. Nothing was uploaded.`;
  }
  const result = await postLeadToApi(payload, key);
  return formatIngestResult(payload, result);
}

export {
  detectPlatform,
  validateScrapedPayload,
  formatIngestResult,
  toApiPayload,
  isSyntheticEmail,
  realEmailOrEmpty,
  toE164,
  runScraper,
  extractRealtorFromDoc,
  isHomesDirectoryPage,
  homesDirectoryContext,
  directoryAgentFromCard,
  directoryAgentsFromJsonLd,
  extractHomesDirectoryAgents,
  formatDirectoryResult,
  ADAPTERS,
};
