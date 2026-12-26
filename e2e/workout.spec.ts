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
  await expect(page.locator('body')).toHaveCSS('overflow-y', 'hidden');
  await page.getByRole('dialog').last().getByRole('button', { name: /^Machine Row/ }).click();
  await expect(page.getByRole('article', { name: 'Machine Row', exact: true })).toContainText('In place of Barbell Row today');
  // Two sheets close at once here. The page has to scroll again afterwards.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('overflow-y', 'hidden');

  // Passing over the warm-ups moves straight on to the working sets.
  await page.getByRole('button', { name: 'Log Barbell Bench Press set 1' }).click();
  await expect(dock(page)).toContainText('Machine Row · set 1 of 4');
});

test('the tone plays when rest ends, and the screen lock is held and taken again', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { beeps: 0, locks: 0 };
    Object.assign(window, { seen });
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (this: AudioContext) { seen.beeps++; return make.call(this); };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      seen.locks++;
      const lock = Object.assign(new EventTarget(), { released: false, release: async () => { lock.released = true; lock.dispatchEvent(new Event('release')); } });
      Object.assign(window, { lock });
      return lock;
    } } });
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: { beeps: number; locks: number } }).seen);
  await page.clock.install({ time: new Date('2026-12-21T17:00:00') });
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/program');
  await page.getByRole('link', { name: /Day 2 - Pull/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '135');
  await expect.poll(async () => (await seen()).locks).toBe(1);

  // iOS releases the lock when the app is hidden. Coming back takes it again.
  await page.evaluate(() => (window as unknown as { lock: { release: () => Promise<void> } }).lock.release());
  await expect(page.getByText('Screen may sleep')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(async () => (await seen()).locks).toBe(2);
  await expect(page.getByText('Screen may sleep')).toBeHidden();

  expect((await seen()).beeps).toBe(0);
  await page.clock.runFor(121_000);
  await expect(page.getByTestId('rest-timer')).toContainText('Go');
  expect((await seen()).beeps).toBe(3);
  await page.clock.runFor(30_000);
  expect((await seen()).beeps).toBe(3);
});

test('finishing the instant a set is saved never offers to discard it', async ({ page }) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await dock(page).getByRole('button', { name: 'Enter' }).click();
  const sheet = page.getByRole('dialog');
  for (const key of '135') await sheet.getByRole('button', { name: key, exact: true }).click();
  // Tap Finish as soon as the sheet leaves the page, before the screen has caught up.
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      if (document.querySelector('dialog')) return;
      observer.disconnect();
      document.querySelector<HTMLButtonElement>('.finish')!.click();
    }).observe(document.body, { childList: true, subtree: true });
  });
  await sheet.getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByRole('dialog', { name: 'Finish now?' })).toBeVisible();
});
