// Renders every mockup screen to PNG.
// Usage: node docs/ui/mockups/tools/render.mjs [flowNumber]
// MOCKUP_DIR=admin-mockups renders docs/ui/admin-mockups instead of docs/ui/mockups.
// Output: docs/ui/<MOCKUP_DIR>/out/<nn>-<label>.png (2x).
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const require = createRequire(path.join(root, 'apps/admin-web/package.json'));
const { chromium } = require('@playwright/test');

const dir = path.resolve(here, '../..', process.env.MOCKUP_DIR ?? 'mockups');
const outDir = path.join(dir, 'out');
fs.mkdirSync(outDir, { recursive: true });
const flow = process.argv[2];
const url = pathToFileURL(path.join(dir, 'index.html')).href + (flow ? `?flow=${flow}` : '');

const browser = await chromium.launch();
// Phone boards render at 2x and desktop (admin) boards at 1.5x; MOCKUP_SCALE overrides.
const page = await browser.newPage({
  viewport: { width: 3200, height: 1200 },
  deviceScaleFactor: Number(
    process.env.MOCKUP_SCALE ?? (/admin/.test(path.basename(dir)) ? 1.5 : 2),
  ),
});
page.on('pageerror', (e) => console.error(`page error: ${e.message}`));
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
  const ph = await s.$('.phone, .screen');
  await ph.screenshot({ path: path.join(outDir, `${String(++n).padStart(2, '0')}-${slug}.png`) });
}
await browser.close();
console.log(`rendered ${n} screens to ${outDir}`);
