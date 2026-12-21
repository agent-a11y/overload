import { expect, test } from '@playwright/test';
import { dock, enterWeight, importProgram } from './helpers';

test('an unfinished workout and its rest survive closing the app', async ({ page, context }) => {
  await page.clock.install({ time: new Date('2026-12-21T17:00:00') });
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/program');
  await page.getByRole('link', { name: /Day 2 - Pull/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '135');
  await expect(page.getByTestId('rest-timer')).toContainText('2:00');
  await page.close();

  // Three minutes later: two minutes of rest ended one minute ago.
  const again = await context.newPage();
  await again.clock.install({ time: new Date('2026-12-21T17:03:00') });
  await again.goto('./');
  await expect(again.getByRole('heading', { name: 'Your workout is still open' })).toBeVisible();
  await expect(again.getByText('1 set logged so far')).toBeVisible();
  await again.getByRole('button', { name: 'Resume workout' }).click();
  await expect(again.getByTestId('rest-timer')).toContainText(/Rest ended 1:0\d ago/);
  await expect(dock(again)).toContainText('135 lb × 8');
});

test('the countdown follows the clock when the phone was asleep', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-21T17:00:00') });
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/program');
  await page.getByRole('link', { name: /Day 2 - Pull/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '135');
  // Jump the clock without running a single timer tick, then come back to the app.
  await page.clock.setSystemTime(new Date('2026-12-21T17:01:30'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('rest-timer')).toContainText(/0:(30|29)/);
});

test('low energy, warm-ups, plates and a swap', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await expect(page.locator('.plan')).toContainText('4 × 6–8');
  await page.getByRole('switch', { name: 'Low energy today' }).click();
  await expect(page.locator('.plan')).toContainText('2 × 6–8');
  await page.getByRole('switch', { name: 'Low energy today' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();

  await dock(page).getByRole('button', { name: 'Enter' }).click();
  const sheet = page.getByRole('dialog');
  for (const key of '225') await sheet.getByRole('button', { name: key, exact: true }).click();
  await expect(sheet.getByRole('img', { name: 'Each side: 45, 45' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Warm up first' }).click();
  await expect(dock(page)).toContainText('45 lb × 10');
  await dock(page).getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByTestId('rest-timer')).toContainText(/1:00|0:59/);
  await expect(dock(page)).toContainText('115 lb × 5');

  await page.getByRole('button', { name: 'Options for Barbell Row' }).click();
  await page.getByRole('button', { name: 'Swap for today' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: /^Machine Row/ }).click();
  await expect(page.getByRole('article', { name: 'Machine Row', exact: true })).toContainText('In place of Barbell Row today');

  // Passing over the warm-ups moves straight on to the working sets.
  await page.getByRole('button', { name: 'Log Barbell Bench Press set 1' }).click();
  await expect(dock(page)).toContainText('Machine Row · set 1 of 4');
});
