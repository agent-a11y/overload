import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterWeight, importProgram } from './helpers';

/** Tests have no share sheet, so files download instead. */
async function save(page: Page, button: string, path: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  await download.saveAs(path);
  return download.suggestedFilename();
}

async function logOneSet(page: Page) {
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '185');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

test('back up, lose everything, restore', async ({ page, browser }, info) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await importProgram(page, 'samples/push-pull-legs.json');
  await logOneSet(page);

  await page.goto('./#/settings');
  await expect(page.getByText('Never backed up')).toBeVisible();
  const file = info.outputPath('backup.json');
  expect(await save(page, 'Back up now', file)).toMatch(/^overload-backup-\d{4}-\d\d-\d\d\.json$/);
  await expect(page.getByText(/^Backed up/)).toBeVisible();
  const csv = info.outputPath('sets.csv');
  await save(page, 'Export every set as CSV', csv);
  expect(readFileSync(csv, 'utf8').trim().split('\n')).toHaveLength(2);

  const other = await browser.newPage({ baseURL: info.project.use.baseURL });
  await other.goto('./#/settings');
  const restore = other.locator('label', { hasText: 'Restore a backup' }).locator('input');
  const bad = info.outputPath('bad.json');
  writeFileSync(bad, '{"format":"overload-backup","version":1,"data":{}}');
  await restore.setInputFiles(bad);
  await expect(other.getByText('This backup is damaged and was not used.')).toBeVisible();
  await restore.setInputFiles(file);
  await expect(other.getByRole('dialog')).toContainText('1 workout, 1 set and 1 program');
  await other.getByRole('button', { name: 'Replace my data' }).click();
  await expect(other.getByText('Backup restored')).toBeVisible();
  await other.goto('./#/');
  await expect(other.getByRole('heading', { name: 'Pull', exact: true })).toBeVisible();
  await other.close();
});

test('the reminder shows on the home screen after 14 days', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T17:00:00') });
  await importProgram(page, 'samples/push-pull-legs.json');
  await logOneSet(page);
  await expect(page.getByText('Time for a backup')).toBeHidden();
  await page.clock.setSystemTime(new Date('2026-12-16T18:00:00'));
  await page.goto('./#/settings');
  await page.goto('./#/');
  await expect(page.getByText('You have 15 days of training with no copy.')).toBeVisible();
});

test('no file picker hides files, because iPhones grey out types they do not recognise', async ({ page }) => {
  for (const route of ['import', 'settings', 'progress/photos']) {
    await page.goto(`./#/${route}`);
    const pickers = page.locator('input[type=file]:not([accept^="image"])');
    await expect(pickers).toHaveCount(1);
    await expect(pickers).not.toHaveAttribute('accept');
  }
});

test('a wrong file explains itself', async ({ page }) => {
  await page.goto('./#/import');
  await page.locator('input[type=file]').setInputFiles({ name: 'plan.md', mimeType: 'text/markdown', buffer: Buffer.from('# My plan') });
  await expect(page.getByRole('alert')).toContainText('No workout table was found');
});
