// Opens mockup pages with Figma capture hashes so html-to-design can import them.
// Usage: node docs/ui/mockups/tools/capture.mjs <promptId> <flow>:<captureId> [<flow>:<captureId> ...]
// MOCKUP_DIR=admin-mockups captures docs/ui/admin-mockups. Pages are captured one at a time.
// Needs the static server: python -m http.server 5178 --bind 127.0.0.1 --directory docs/ui
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const require = createRequire(path.join(root, 'apps/admin-web/package.json'));
const { chromium } = require('@playwright/test');

const [promptId, ...jobs] = process.argv.slice(2);
const mockupDir = process.env.MOCKUP_DIR ?? 'mockups';
const browser = await chromium.launch();
for (const job of jobs) {
  const [flow, id] = job.split(':');
  const endpoint = encodeURIComponent(
    `https://mcp.figma.com/mcp/capture/${id}/submit?bindVariables=true&promptId=${promptId}`,
  );
  const url = `http://127.0.0.1:5178/${mockupDir}/index.html?flow=${flow}#figmacapture=${id}&figmaendpoint=${endpoint}&figmadelay=2500`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', (m) => {
    if (/figma|capture/i.test(m.text())) console.log(`[flow ${flow}] ${m.text()}`);
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(45000);
  await page.close();
  console.log(`flow ${flow} done`);
}
await browser.close();
