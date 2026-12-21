import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { importProgram } from './helpers';

async function bench(page: Page, weight: string) {
  await page.goto('./#/program');
  await page.getByRole('link', { name: /Day 1 - Push/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Weight for Barbell Bench Press set 1' }).click();
  const sheet = page.getByRole('dialog');
  for (const key of weight) await sheet.getByRole('button', { name: key, exact: true }).click();
  await sheet.getByRole('button', { name: 'Log set' }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
}

test('set up ranks, cross a tier, see it on the finish screen and share the card', async ({ page }, info) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await page.clock.install({ time: new Date('2026-12-21T17:00:00') });
  await importProgram(page, 'samples/push-pull-legs.json');

  // Asks for what it needs instead of assuming.
  await page.goto('./#/progress/ranks');
  await page.getByRole('button', { name: 'Men’s', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'What do you weigh?' })).toBeVisible();
  const weight = page.getByRole('textbox', { name: 'Bodyweight in lb' });
  await weight.fill('170'); await weight.press('Enter');
  await expect(page.getByRole('heading', { name: 'No overall rank yet' })).toBeVisible();
  await expect(page.getByText('Standards adapted from Strength Level community data.')).toBeVisible();

  // 155 x 8 estimates 196: Silver. A first rating is not a rank up.
  await bench(page, '155');
  await expect(page.getByRole('region', { name: 'Rank up' })).toBeHidden();
  await page.goto('./#/progress/ranks');
  const card = page.getByRole('listitem', { name: 'Bench press' });
  await expect(card.getByRole('img', { name: 'Silver' })).toBeVisible();
  await expect(card).toContainText('16 lb more for Gold');

  // Two days later, 175 x 8 estimates 222: Gold.
  await page.clock.setSystemTime(new Date('2026-12-23T17:00:00'));
  await bench(page, '175');
  await expect(page.getByRole('region', { name: 'Rank up' })).toContainText('Bench press is now Gold');
  await page.goto('./#/progress/ranks');
  await expect(card.getByRole('img', { name: 'Gold' })).toBeVisible();

  const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share my ranks' }).click()]);
  const path = info.outputPath('ranks.png');
  await picture.saveAs(path);
  expect(readFileSync(path).subarray(1, 4).toString()).toBe('PNG');
  expect(readFileSync(path).length).toBeGreaterThan(20_000);
});
