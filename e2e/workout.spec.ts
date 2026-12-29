import { expect, test, type Page } from '@playwright/test';
import { dock, enterWeight, importProgram, logNext } from './helpers';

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

test('a double tap logs one set, and never finishes the workout', async ({ page }) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/program');
  await page.getByRole('link', { name: /Day 2 - Pull/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '135');
  await page.waitForTimeout(600);
  const done = page.locator('.log[aria-pressed="true"]');
  /** Two taps on one spot of the dock, timed inside the page so a slow machine cannot stretch the gap. */
  const twice = async (name: string) => {
    await dock(page).getByRole('button', { name }).last().evaluate(async (button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      const tap = () => document.elementFromPoint(x + width / 2, y + height / 2)!.closest('button')!.click();
      tap(); await new Promise((r) => setTimeout(r, 200)); tap();
    });
    await page.waitForTimeout(700);
  };
  await twice('Log set');
  await expect(done).toHaveCount(2);
  // The tick beside a set would log it and take it straight back.
  await page.locator('tr[data-next] .log').evaluate(async (tick: HTMLButtonElement) => {
    tick.click(); await new Promise((r) => setTimeout(r, 200)); tick.click();
  });
  await page.waitForTimeout(700);
  await expect(done).toHaveCount(3);

  // Leave one set open in the whole workout. The Finish button takes the place of Log set after it.
  await page.evaluate(() => new Promise<void>((ready) => {
    const open = indexedDB.open('overload');
    open.onsuccess = () => {
      const t = open.result.transaction('sets', 'readwrite'); const store = t.objectStore('sets');
      store.getAll().onsuccess = (e) => {
        const left = (e.target as IDBRequest).result.filter((s: { at: number | null }) => s.at == null);
        for (const s of left.slice(1)) store.delete(s.id);
        store.put({ ...left[0], weight: 100, reps: 8 });
      };
      t.oncomplete = () => { open.result.close(); ready(); };
    };
  }));
  await page.reload();
  await expect(dock(page)).toContainText('100 lb × 8');
  await twice('Log set');
  await expect(dock(page)).toContainText('Every set is logged');
  await dock(page).getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
});

test('an exercise can have its own bar, and can be held steady', async ({ page }) => {
  await page.goto('./#/exercise/lib-ez-bar-curl');
  await page.getByRole('button', { name: 'Edit' }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByLabel('Bar weight')).toHaveValue('25');
  await form.getByLabel('Bar weight').fill('20');
  await form.getByRole('switch', { name: 'Keep it steady' }).click();
  await form.getByRole('button', { name: 'Save exercise' }).click();
  await expect(form).toBeHidden();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(form.getByLabel('Bar weight')).toHaveValue('20');
  await expect(form.getByRole('switch', { name: 'Keep it steady' })).toBeChecked();
  await form.getByLabel('Equipment').selectOption('cable');
  await expect(form.getByLabel('Bar weight')).toHaveCount(0);
});

test('a bar weight is kept when a plate is tapped straight after typing it', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByLabel('Bar weight').fill('35');
  await page.getByRole('button', { name: '35', exact: true }).click();
  await expect(page.getByRole('button', { name: '35', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(page.getByLabel('Bar weight')).toHaveValue('35');
});

/** Waits until the exercise list has stopped moving. */
async function settled(page: Page) {
  let last = -1;
  await expect.poll(async () => {
    const now = await page.locator('main.workout').evaluate((e) => e.scrollTop);
    const still = now === last;
    last = now;
    return still;
  }, { intervals: [500] }).toBe(true);
}

test('the timer bar and the header cannot come loose: only the exercise list scrolls', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '185');
  await enterWeight(page, '135');
  await expect(page.getByTestId('rest-timer')).toBeVisible();
  // Logging scrolls to the next set. On a slow machine that could move the list while this measures it.
  await settled(page);
  const height = page.viewportSize()!.height;
  const pinned = async () => {
    // iOS moves pinned parts with the page, and can lose track. With a page that cannot move, there is nothing to lose.
    expect(await page.evaluate(() => { scrollTo(0, 600); const moved = scrollY; scrollTo(0, 0); return moved; })).toBe(0);
    const [head, bar] = [(await page.locator('.workout-head').boundingBox())!, (await dock(page).boundingBox())!];
    expect(head.y).toBe(0);
    expect(Math.round(bar.y + bar.height)).toBe(height);
  };
  await pinned();
  const last = page.getByRole('button', { name: 'Discard workout' });
  await last.scrollIntoViewIfNeeded();
  await pinned();
  // The end of the list is above the bar, not behind it.
  const [end, bar] = [(await last.boundingBox())!, (await dock(page).boundingBox())!];
  expect(end.y + end.height).toBeLessThanOrEqual(bar.y);
  // Opening and closing a sheet leaves the list where it was.
  const at = () => page.locator('main.workout').evaluate((e) => Math.round(e.scrollTop));
  const options = page.getByRole('button', { name: /^Options for/ }).last();
  await options.scrollIntoViewIfNeeded();
  const before = await at();
  expect(before).toBeGreaterThan(300);
  await options.click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await at()).toBe(before);
  await pinned();
});

test('after logging, the next set is brought into view between the header and the bar', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '185');
  await enterWeight(page, '135');
  await page.getByRole('button', { name: 'Discard workout' }).scrollIntoViewIfNeeded();
  await logNext(page);
  await page.waitForTimeout(900);
  const [row, head, bar] = await Promise.all([page.locator('tr[data-next]'), page.locator('.workout-head'), dock(page)].map(async (l) => (await l.boundingBox())!));
  expect(row!.y).toBeGreaterThanOrEqual(head!.y + head!.height);
  expect(row!.y + row!.height).toBeLessThanOrEqual(bar!.y);
});

test('pinching does not zoom the app', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.locator('html')).toHaveCSS('touch-action', 'pan-x pan-y');
});
