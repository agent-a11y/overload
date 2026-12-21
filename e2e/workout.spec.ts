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
