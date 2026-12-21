import { expect, test, type Page } from '@playwright/test';
import { dock, importProgram } from './helpers';

const ICON = 'public/icons/icon-512.png';

async function typeAndLog(page: Page, digits: string, open: () => Promise<void>) {
  await open();
  const sheet = page.getByRole('dialog');
  for (const key of digits) await sheet.getByRole('button', { name: key, exact: true }).click();
  await sheet.getByRole('button', { name: 'Log set' }).click();
  await expect(sheet).toBeHidden();
}

test('a record is flagged live, listed on the finish screen and in the feed', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-21T17:00:00') });
  await importProgram(page, 'samples/push-pull-legs.json');
  const row = page.getByRole('article', { name: 'Barbell Row' });
  const pull = async () => { await page.goto('./#/program'); await page.getByRole('link', { name: /Day 2 - Pull/ }).click(); await page.getByRole('button', { name: 'Start workout' }).click(); };
  const finish = async () => { await page.getByRole('button', { name: 'Finish', exact: true }).click(); await page.getByRole('button', { name: 'Finish workout' }).click(); await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible(); };

  await pull();
  await typeAndLog(page, '135', () => dock(page).getByRole('button', { name: 'Enter' }).click());
  await expect(row.getByLabel('Record')).toBeHidden();
  await finish();
  await expect(page.getByRole('heading', { name: /record/ })).toBeHidden();

  await page.clock.setSystemTime(new Date('2026-12-23T17:00:00'));
  await pull();
  await typeAndLog(page, '145', () => row.getByRole('button', { name: 'Weight for Barbell Row set 1' }).click());
  await expect(row.getByLabel('Record')).toBeVisible();
  await finish();
  await expect(page.getByRole('heading', { name: '2 records set' })).toBeVisible();
  await page.goto('./#/progress/records');
  await expect(page.getByText('Heaviest yet, up from 135 lb')).toBeVisible();
  await page.goto('./#/progress/volume');
  await expect(page.getByRole('img', { name: '2 sets, target 10 to 20' })).toBeVisible();
  await page.goto('./#/exercise/lib-barbell-row');
  await expect(page.locator('.chart canvas')).toBeVisible();
});

test('bodyweight entries draw the average and can be corrected', async ({ page }) => {
  await page.goto('./#/progress/bodyweight');
  const input = page.getByRole('textbox', { name: 'Bodyweight in lb' });
  await input.fill('172.4'); await input.press('Enter');
  await expect(page.getByText('172.4 lb').first()).toBeVisible();
  await input.fill('171.8'); await input.press('Enter');
  await expect(page.locator('.list li')).toHaveCount(1);
  await page.getByLabel('Date').fill('2026-01-05');
  await input.fill('180'); await input.press('Enter');
  await expect(page.locator('.list li')).toHaveCount(2);
  await expect(page.locator('.chart canvas')).toBeVisible();
});

test('photos are stored, compared and exported on their own', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await page.goto('./#/progress/photos');
  const pick = page.locator('label', { hasText: 'Pick photo' }).locator('input');
  await pick.setInputFiles(ICON);
  await expect(page.locator('.photo-grid img')).toHaveCount(1);
  await pick.setInputFiles(ICON);
  await expect(page.locator('.photo-grid img')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.photo-grid img')).toHaveCount(2);
  await page.getByRole('button', { name: 'Compare two dates' }).click();
  await expect(page.locator('.compare img')).toHaveCount(2);
  await page.getByRole('button', { name: 'Close' }).click();
  const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export 2 photos as a zip' }).click()]);
  expect(zip.suggestedFilename()).toMatch(/^overload-photos-.*\.zip$/);
  await page.locator('label', { hasText: 'Bring back photos' }).locator('input').setInputFiles(await zip.path().then(async (p) => ({ name: 'x.zip', mimeType: 'application/zip', buffer: (await import('node:fs')).readFileSync(p) })));
  await expect(page.getByText('You already have all of those')).toBeVisible();
});

test('a number typed the instant the box appears is not wiped', async ({ page }) => {
  // Slow phones and test machines can deliver input before React has finished settling the new screen.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      const box = document.querySelector<HTMLInputElement>('.weigh-in');
      if (!box) return;
      observer.disconnect();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, '172.4');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('./#/progress/bodyweight');
  const input = page.getByRole('textbox', { name: 'Bodyweight in lb' });
  await expect(input).toBeVisible();
  await page.waitForTimeout(300);
  await expect(input).toHaveValue('172.4');
});
