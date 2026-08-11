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

  // Strip ES module export keywords (illegal inside bookmarklet IIFE)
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
  return `javascript:(function(){${minified};void(async()=>{try{const k=await checkApiKey();if(!k)return;const lead=await extractLeadAndAgent();await postLeadToApi(lead,k);alert('DBA System: Lead successfully scraped and uploaded!')}catch(e){alert('DBA System Error: '+e.message)}})()})()`;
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
  const installMd = `# Zillow Scraper Bookmarklet — Installation Guide

## Drag-and-Drop Installation

1. **Open this file in your browser** (File → Open...)
2. **Create a new bookmark** in your browser's bookmarks bar
3. **Name it** \`Zillow Scraper\` (or any name you prefer)
4. **Copy the code below** and paste it into the bookmark URL field:

\`\`\`text
${bookmarklet}
\`\`\`

## How to Use

1. **Log in** to the DBA System
2. **Create an API key**: click your avatar (top right) → **Settings** → **API Keys** → **Create API Key**. Copy the key — it is shown only once.
3. **Navigate** to any Zillow listing page (e.g., \`https://www.zillow.com/homedetails/...\`)
4. **Click the bookmark** in your bookmarks bar
5. The scraper will:
   - Validate the page is on Zillow
   - Extract the property data from \`__NEXT_DATA__\`
   - Prompt for your DBA API key once per tab session (cached in sessionStorage)
   - POST the lead and agent to the API, attributed to your organization
   - Show a \`window.alert()\` confirming success or failure

## Requirements

- A DBA System account with an API key (Settings → API Keys)
- Works on desktop browsers (Chrome, Firefox, Edge, Safari)

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "This bookmarklet only works on zillow.com" | Make sure you're on a Zillow listing page |
| "Failed to fetch page" | The server may be down; check FastAPI is running |
| "Lead POST failed: 401" | Your API key is invalid or revoked — create a new one in Settings → API Keys |
| API key prompt keeps appearing | The key is cached per tab session; re-enter it after closing the tab |
`;

  writeFileSync(outputPath, installMd, 'utf-8');

  return bookmarklet;
}

// Execute automatically ONLY if run directly via the command line
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildInstaller();
  console.log('✅ Successfully built bookmarklet to INSTALL.md');
}
