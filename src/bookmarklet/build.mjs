/**
 * frontend/src/bookmarklet/build.js
 *
 * Node.js build script that:
 * 1. Reads scraper.js
 * 2. Minifies it (strips comments, collapses whitespace)
 * 3. Wraps it in `javascript:(function(){...})()` URI format
 * 4. Writes an INSTALL.md with drag-and-drop instructions
 *
 * Usage: node src/bookmarklet/build.mjs
 * Output: src/bookmarklet/INSTALL.md
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRAPER_PATH = resolve(__dirname, 'scraper.mjs');
const OUTPUT_PATH = resolve(__dirname, 'INSTALL.md');

/**
 * Minifies a JavaScript source string.
 * - Strips single-line comments
 * - Strips multi-line comments
 * - Collapses whitespace characters
 * - Trims leading/trailing whitespace
 *
 * @param {string} script - Raw JavaScript source
 * @returns {string} Minified JavaScript
 */
export function minifyScript(script) {
  let minified = script;

  // Strip single-line comments (negative lookbehind avoids matching "//" inside URLs)
  minified = minified.replace(/(?<!:)\/\/[^\n]*/g, '');

  // Strip multi-line comments
  minified = minified.replace(/\/\*[\s\S]*?\*\//g, '');

  // Collapse all whitespace sequences to single space
  minified = minified.replace(/\s+/g, ' ');

  // Strip ES module export keywords/lists (illegal inside bookmarklet IIFE)
  minified = minified.replace(/export\s*\{[^}]*\}\s*;?/g, '');
  minified = minified.replace(/export /g, '');

  // Trim
  minified = minified.trim();

  return minified;
}

/**
 * Wraps a minified script string in a bookmarklet IIFE URI.
 * @param {string} minified - Minified JavaScript string
 * @returns {string} Bookmarklet URI (e.g. `javascript:(function(){alert(1);})()`)
 */
export function wrapBookmarklet(minified) {
  // If already wrapped, return as-is
  if (minified.startsWith('javascript:')) {
    return minified;
  }
  return `javascript:(function(){${minified};void(async()=>{try{const message=await runScraper();if(message)alert(message)}catch(e){alert('DBA System Error: '+e.message)}})()})()`;
}

/**
 * Reads scraper.js, minifies it, wraps it as a bookmarklet,
 * and writes the INSTALL.md file with drag-and-drop instructions.
 * @param {string} scraperPath - Path to scraper.js
 * @param {string} outputPath - Path to write INSTALL.md
 * @returns {string} The final bookmarklet URI
 */
export function buildInstaller(scraperPath = SCRAPER_PATH, outputPath = OUTPUT_PATH) {
  // Read the raw scraper source
  const raw = readFileSync(scraperPath, 'utf-8');

  // Minify
  const minified = minifyScript(raw);

  // Wrap as bookmarklet
  const bookmarklet = wrapBookmarklet(minified);

  // Write INSTALL.md
  const installMd = `# Listing Scraper Bookmarklet — Installation Guide

## Drag-and-Drop Installation

1. **Open this file in your browser** (File → Open...)
2. **Create a new bookmark** in your browser's bookmarks bar
3. **Name it** \`DBA Listing Scraper\` (or any name you prefer)
4. **Copy the code below** and paste it into the bookmark URL field:

\`\`\`text
${bookmarklet}
\`\`\`

## How to Use

1. **Log in** to the DBA System
2. **Create an API key**: click your avatar (top right) → **Settings** → **API Keys** → **Create API Key**. Copy the key — it is shown only once.
3. **Navigate** to an active for-sale, single-family listing on one of:
   - Zillow: \`https://www.zillow.com/homedetails/...\`
   - Realtor.com: \`https://www.realtor.com/realestateandhomes-detail/...\`
   - Homes.com: \`https://www.homes.com/property/...\`
   - Trulia: \`https://www.trulia.com/home/...\`
   - **Homes.com Directory**: use **Agents → Market Search → Homes.com Directory**, then click the bookmark on the directory results page. It imports all 48 cards into a dedicated Directory list (no listing / not confirmed active); those lists are power-dialable and disappear when emptied.
4. **Click the bookmark** in your bookmarks bar
5. The scraper will:
   - Detect the portal and read its structured listing data (or the 48 agent cards on a Homes.com directory page)
   - Skip listings that are not active for-sale, single-family, not new construction, or missing a listing agent/phone
   - Prompt for your DBA API key once per portal origin per tab session
   - POST the lead and agent to the API, attributed to your organization
   - Tell you whether the agent was **new** or **already in the database**, and whether a phone/email was stored
   - If the listing has no real email address, no placeholder is invented — the agent is saved with **Email not provided** and can be updated later
6. Homes.com Directory imports land in the **Directory** section of the Agents sidebar, separate from confirmed Campaign Lists. They can be claimed and power-dialed like any campaign list; the section disappears automatically when all directory lists are emptied.

## Requirements

- A DBA System account with an API key (Settings → API Keys)
- Works on desktop browsers (Chrome, Firefox, Edge, Safari)
- Redfin is launch-only in Market Search: its listing pages do not expose the listing agent's phone, so the bookmarklet will skip them.

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "this page is not a supported listing site" | Use a listing detail page on Zillow, Realtor.com, Homes.com, or Trulia |
| "Realtor.com blocked the page re-read" | Reload the listing page and click the bookmarklet again |
| "Trulia does not allow re-reading the page" | Reload the listing page (Trulia blocks same-origin re-fetches) |
| "Skipped - new construction is excluded" | The listing is a new build; the scraper intentionally does not upload it |
| "Skipped - no agent or broker phone found" | The page did not expose a dialable number |
| "no Homes.com directory agent cards were found" | Use the Homes.com Directory launcher (or a /real-estate-agents/ results page), not an agent profile |
| "upload failed (401)" | Your API key is invalid or revoked — create a new one in Settings → API Keys |
| API key prompt keeps appearing | The key is cached per portal origin per tab session; re-enter it after closing the tab |
`;

  writeFileSync(outputPath, installMd, 'utf-8');

  return bookmarklet;
}

// Execute automatically ONLY if run directly via the command line
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildInstaller();
  console.log('✅ Successfully built bookmarklet to INSTALL.md');
}
