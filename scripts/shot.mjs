// Dev helper: node scripts/shot.mjs <outDir> <route> [<route> ...]  (needs `npm run preview` or `npm run dev`)
import { webkit } from '@playwright/test';
const [out, ...routes] = process.argv.slice(2);
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
for (const r of routes) {
  await page.goto(`${process.env.URL ?? 'http://localhost:4173/overload/'}#/${r}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${r.replace(/\W+/g, '-') || 'home'}.png` });
}
await browser.close();
