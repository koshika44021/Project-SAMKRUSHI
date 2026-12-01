// Renders every mockup screen to PNG.
// Usage: node docs/ui/mockups/tools/render.mjs [flowNumber]
// Output: docs/ui/mockups/out/<nn>-<label>.png (2x) and out/board-<flow>.png.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const require = createRequire(path.join(root, 'apps/admin-web/package.json'));
const { chromium } = require('@playwright/test');

const outDir = path.resolve(here, '../out');
fs.mkdirSync(outDir, { recursive: true });
const flow = process.argv[2];
const url = pathToFileURL(path.resolve(here, '../index.html')).href + (flow ? `?flow=${flow}` : '');

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 2400, height: 1200 },
  deviceScaleFactor: 2,
});
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const shots = await page.$$('.shot');
let n = 0;
for (const s of shots) {
  const label = await s.getAttribute('data-label');
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const ph = await s.$('.phone');
  await ph.screenshot({ path: path.join(outDir, `${String(++n).padStart(2, '0')}-${slug}.png`) });
}
await browser.close();
console.log(`rendered ${n} screens to ${outDir}`);
