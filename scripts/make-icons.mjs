// Renders public/favicon.svg to the PNG sizes iOS and the manifest need.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/favicon.svg', 'utf8');
mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const jobs = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  // Android crops maskable icons to a circle, so the art sits inside the safe zone.
  ['maskable-512.png', 512, 0.78],
  ['apple-touch-icon.png', 180, 0.92],
];
for (const [name, size, scale] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:#121110;display:grid;place-items:center;height:100vh">
      <div style="width:${size * scale}px;height:${size * scale}px">${svg}</div></body>`,
  );
  writeFileSync(`public/icons/${name}`, await page.screenshot());
}
await browser.close();
