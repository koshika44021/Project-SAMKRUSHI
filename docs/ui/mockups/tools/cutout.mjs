// Removes the white studio background from isolated product photos.
// Usage: node docs/ui/mockups/tools/cutout.mjs <name> [<name> ...]
// Reads img/raw/<name>.jpg, writes img/cut/<name>.png (512 px square, transparent).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const require = createRequire(path.join(root, 'apps/admin-web/package.json'));
const sharp = require('sharp');

const rawDir = path.resolve(here, '../img/raw');
const outDir = path.resolve(here, '../img/cut');
fs.mkdirSync(outDir, { recursive: true });

const isPaper = (r, g, b, t) =>
  Math.min(r, g, b) >= t && Math.max(r, g, b) - Math.min(r, g, b) < 28;

async function cut(name, threshold) {
  const { data, info } = await sharp(path.join(rawDir, `${name}.jpg`))
    .resize({ width: 700, height: 700, fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const bg = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    const i = y * w + x;
    if (bg[i]) return;
    const o = i * 4;
    if (!isPaper(data[o], data[o + 1], data[o + 2], threshold)) return;
    bg[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const i = stack.pop();
    const x = i % w,
      y = (i - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (bg[i]) {
      data[o + 3] = 0;
      continue;
    }
    const x = i % w,
      y = (i - x) / w;
    const edge =
      (x > 0 && bg[i - 1]) ||
      (x < w - 1 && bg[i + 1]) ||
      (y > 0 && bg[i - w]) ||
      (y < h - 1 && bg[i + w]);
    if (edge) {
      const m = Math.min(data[o], data[o + 1], data[o + 2]);
      data[o + 3] = Math.round(255 * Math.max(0.15, Math.min(1, (255 - m) / 70)));
    }
  }
  const { data: trimmed, info: meta } = await sharp(data, {
    raw: { width: w, height: h, channels: 4 },
  })
    .trim({ threshold: 1 })
    .png()
    .toBuffer({ resolveWithObject: true });
  const side = Math.ceil(Math.max(meta.width, meta.height) * 1.08) + 2;
  const square = await sharp({
    create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: trimmed, gravity: 'center' }])
    .png()
    .toBuffer();
  await sharp(square)
    .resize(512, 512)
    .png()
    .toFile(path.join(outDir, `${name}.png`));
  const kept = bg.reduce((a, v) => a + (v ? 0 : 1), 0) / (w * h);
  return `${name}: kept ${(kept * 100).toFixed(0)}%`;
}

const names = process.argv.slice(2);
const threshold = Number(process.env.CUT_THRESHOLD ?? 228);
for (const n of names) console.log(await cut(n, threshold));
