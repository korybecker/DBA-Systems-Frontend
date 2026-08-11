# Zillow Scraper Bookmarklet — Installation Guide

## Drag-and-Drop Installation

1. **Open this file in your browser** (File → Open...)
2. **Create a new bookmark** in your browser's bookmarks bar
3. **Name it** `Zillow Scraper` (or any name you prefer)
4. **Copy the code below** and paste it into the bookmark URL field:

```text
javascript:(function(){const API_BASE = 'https://dba-systems-backend.onrender.com'; const LEAD_ENDPOINT = `${API_BASE}/api/webhook/ingest`; function validateHostname() { const hostname = window.location.hostname; return hostname.includes('zillow.com'); } async function checkAuthToken() { const stored = sessionStorage.getItem('dba_token'); if (stored) { return stored; } const token = window.prompt('Enter your DBA auth token:'); if (token) { sessionStorage.setItem('dba_token', token); } return token; } function parseNextData(html) { const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\u0000-\uFFFF]*?)<\/script>/); if (!match || !match[1]) { throw new Error('No __NEXT_DATA__ found in HTML'); } return JSON.parse(match[1]); } function formatAddress(addr) { if (!addr || !addr.streetAddress) return 'Address not available'; const city = addr.addressLocality || addr.city || ''; const state = addr.addressRegion || addr.state || ''; const zip = addr.postalCode || addr.zipcode || ''; return `${addr.streetAddress}, ${city}, ${state} ${zip}`.replace(/, ,/g, ',').replace(/ /g, ' ').trim(); } function formatPhoneE164(rawPhone) { if (!rawPhone) return 'N/A'; const rawString = typeof rawPhone === 'string' ? rawPhone : typeof rawPhone === 'object' && rawPhone.areacode ? `${rawPhone.areacode}${rawPhone.prefix}${rawPhone.number}` : String(rawPhone); const digits = rawString.replace(/\D/g, ''); const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits; return national.length === 10 ? `+1${national}` : 'N/A'; } function generatePlaceholderEmail(name, phone) { const slug = (name || 'unknown').replace(/\s+/g, '.').toLowerCase(); const digits = (phone || '').replace(/\D/g, ''); const phoneKey = digits.length >= 10 ? digits.slice(-10) : ''; return phoneKey ? `${slug}.${phoneKey}@scraped.com` : `${slug}@scraped.com`; } async function extractLeadAndAgent() { if (!validateHostname()) { throw new Error('This bookmarklet only works on zillow.com'); } const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 10000); const response = await fetch(window.location.href, { signal: controller.signal }); clearTimeout(timeout); if (!response.ok) { throw new Error(`Failed to fetch page: ${response.status}`); } const html = await response.text(); const nextData = parseNextData(html); const props = nextData.props?.pageProps ?? {}; const zpidMatch = window.location.href.match(/(\d+)_zpid/); const zpid = zpidMatch ? zpidMatch[1] : null; let agentModule = props.contactFormRenderData?.data?.agent_module; let property = props.propertyDetails ?? {}; if (!property || Object.keys(property).length === 0) { const gdpCache = props.componentProps?.gdpClientCache; if (gdpCache) { try { const cache = typeof gdpCache === 'string' ? JSON.parse(gdpCache) : gdpCache; const matches = Object.values(cache).filter(v => v?.property?.zpid == zpid); const fallbackMatches = matches.length === 0 ? Object.values(cache).filter(v => v?.property) : matches; if (fallbackMatches.length > 0) { const merged = {}; for (const entry of fallbackMatches) { if (entry && entry.property) { for (const [key, value] of Object.entries(entry.property)) { merged[key] = value; } } } property = merged; if (!agentModule) { agentModule = property.contactFormRenderData?.data?.agent_module; } } } catch { } } } const priceHistory = property.priceHistory ?? []; const priceCuts = priceHistory.length > 1 ? priceHistory.map(p => p.price) : (property.priceChange != null && property.price != null && property.priceChange < 0 ? [property.price - property.priceChange, property.price] : null); const address = property.address; const rawPrice = property.price; const sanitizedPrice = (() => { if (rawPrice == null) return 1; const str = String(rawPrice).replace(/[^0-9.]/g, ''); const parsed = parseFloat(str); return Number.isFinite(parsed) && parsed > 0 ? parsed : 1; })(); const attributionInfo = property.attributionInfo; const contactRecipient = props.contactFormRenderData?.data?.contact_recipients?.[0]; const agentName = attributionInfo?.agentName || (agentModule ? (agentModule.display_name || agentModule.name || agentModule.first_name || null) : null) || contactRecipient?.display_name || contactRecipient?.name || 'Unknown Agent'; const rawPhone = attributionInfo?.agentPhoneNumber || agentModule?.phone || contactRecipient?.phone || null; const parsedPhone = formatPhoneE164(rawPhone); const lead = { source_url: window.location.href, address: address ? formatAddress(address) : 'Address not available', listed_price: sanitizedPrice, beds: property.resoFacts?.bedrooms ?? null, baths: property.resoFacts?.bathrooms ?? null, sqft: property.livingAreaValue || property.livingArea || property.resoFacts?.livingArea || null, year_built: property.resoFacts?.yearBuilt ?? null, dom: property.daysOnZillow || property.daysOnMarket || null, raw_description: property.description || property.raw_description || null, price_cuts: priceCuts, kanban_stage: 'Agent Listing', lead_source: 'Zillow', agent_name: agentName, agent_phone: parsedPhone, agent_email: generatePlaceholderEmail(agentName, parsedPhone), }; return lead; } async function postLeadToApi(lead, token) { const response = await fetch(LEAD_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, }, body: JSON.stringify(lead), }); if (!response.ok) { throw new Error(`Lead POST failed: ${response.status}`); } const data = await response.json(); return data.lead_id; };void(async()=>{try{const t=await checkAuthToken();if(!t)return;const lead=await extractLeadAndAgent();await postLeadToApi(lead,t);alert('DBA System: Lead successfully scraped and uploaded!')}catch(e){alert('DBA System Error: '+e.message)}})()})()
```

## How to Use

1. **Log in** to the DBA System at `http://localhost:8000`
2. **Navigate** to any Zillow listing page (e.g., `https://www.zillow.com/homedetails/...`)
3. **Click the bookmark** in your bookmarks bar
4. The scraper will:
   - Validate the page is on Zillow
   - Extract the property data from `__NEXT_DATA__`
   - Prompt for your DBA auth token (if not cached in sessionStorage)
   - POST the lead and agent to the API
   - Show a `window.alert()` confirming success or failure

## Requirements

- You must be logged into the DBA System first
- The FastAPI backend must be running at `http://localhost:8000`
- Works on desktop browsers (Chrome, Firefox, Edge, Safari)

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "This bookmarklet only works on zillow.com" | Make sure you're on a Zillow listing page |
| "Failed to fetch page" | The server may be down; check FastAPI is running |
| Auth token prompt keeps appearing | Clear browser sessionStorage and re-enter token |
