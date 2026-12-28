import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, cpSync } from 'node:fs';
import { chromium, expect, test } from '@playwright/test';

test('opens and works with no connection after the first load', async ({ page, context }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173/')) outside.push(r.url()); });
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bring your program in' })).toBeVisible();
  await page.goto('./#/import');
  await page.locator('input[type=file]').setInputFiles('samples/four-day-16-weeks.xlsx');
  await page.getByRole('button', { name: 'Save program' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('article', { name: 'Barbell Bench Press' })).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check("16px 'Archivo Variable'"))).toBe(true);
  expect(outside).toEqual([]);
});

test('meets the install requirements', async ({}, info) => {
  // Chrome's own installability check needs the full browser and a normal profile.
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), { channel: 'chromium', headless: true });
  const page = context.pages()[0]!;
  await page.goto('http://localhost:4173/overload/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  expect(manifest.errors).toEqual([]);
  expect(JSON.parse(manifest.data!)).toMatchObject({ name: 'Overload', display: 'standalone', theme_color: '#121110', start_url: './', scope: './' });
  await expect.poll(async () => (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
  // What iOS reads instead of the manifest icons.
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await page.request.get(new URL(touch!, page.url()).href)).status()).toBe(200);
  await context.close();
});

test('offers an update when a new version is deployed, and applies it', async ({ page }, info) => {
  const dist = info.outputPath('dist');
  const port = String(4200 + info.parallelIndex);
  const url = `http://localhost:${port}/overload/`;
  cpSync('dist', dist, { recursive: true });
  let server: ChildProcess | undefined;
  try {
    server = spawn('node', ['scripts/serve-dist.mjs'], { env: { ...process.env, DIST: dist, PORT: port } });
    await expect.poll(() => fetch(url).then((r) => r.status, () => 0)).toBe(200);
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect(page.getByText('Update available')).toBeHidden();

    appendFileSync(`${dist}/sw.js`, '\n// a new version\n');
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()).then(() => undefined));
    await expect(page.getByText('Update available')).toBeVisible();
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Update' }).click()]);
    await expect(page.getByRole('heading', { name: 'Bring your program in' })).toBeVisible();
    await expect(page.getByText('Update available')).toBeHidden();
  } finally {
    server?.kill();
  }
});

test('every tab opens from every other tab without a full page load', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  for (const tab of ['Program', 'Progress', 'Settings', 'Today', 'Settings', 'Program', 'Today']) {
    await page.getByRole('navigation').getByRole('link', { name: tab }).click();
    await expect(page.locator('main h1')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('restarting after a crash picks up a new version, which may be the one that fixes it', async ({ page }, info) => {
  const dist = info.outputPath('dist');
  const port = String(4300 + info.parallelIndex);
  const url = `http://localhost:${port}/overload/`;
  cpSync('dist', dist, { recursive: true });
  let server: ChildProcess | undefined;
  try {
    server = spawn('node', ['scripts/serve-dist.mjs'], { env: { ...process.env, DIST: dist, PORT: port } });
    await expect.poll(() => fetch(url).then((r) => r.status, () => 0)).toBe(200);
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    appendFileSync(`${dist}/sw.js`, '\n// a new version\n');
    const waiting = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r!.waiting)));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()).then(() => undefined));
    await expect.poll(waiting).toBe(true);

    await page.goto(`${url}#/%`);
    await page.getByRole('button', { name: 'Restart the app' }).click();
    await expect(page.getByRole('heading', { name: 'Bring your program in' })).toBeVisible();
    await expect.poll(waiting).toBe(false);
  } finally {
    server?.kill();
  }
});
