import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dock, importProgram } from './helpers';

async function start(page: Page, day: RegExp) {
  await page.goto('./#/program');
  await page.getByRole('link', { name: day }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('.entry').first()).toBeVisible();
}
/** Logs the first set of an exercise at this weight, with the reps already filled in. */
async function first(page: Page, exercise: string, weight: string) {
  await page.getByRole('button', { name: `Weight for ${exercise} set 1` }).click();
  const sheet = page.getByRole('dialog');
  for (const key of weight) await sheet.getByRole('button', { name: key, exact: true }).click();
  await sheet.getByRole('button', { name: 'Log set' }).click();
  await expect(sheet).toBeHidden();
}
async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
}

test('set up ranks, place a muscle, chase a target, climb a step and share the card', async ({ page }, info) => {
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
  await expect(page.getByText('openpowerlifting.org')).toBeVisible();

  // 145 x 8 counts as 184: Silver II. The first rank of a muscle is news.
  await start(page, /Day 1 - Push/);
  await first(page, 'Barbell Bench Press', '145');
  await expect(page.getByRole('article', { name: 'Barbell Bench Press' }).locator('.rank-line')).toContainText('Silver II reached. 145 × 9 gets you Silver I');
  await finish(page);
  await expect(page.getByRole('region', { name: 'Rank up' })).toContainText('Your chest is Silver II');
  await expect(page.getByRole('region', { name: 'Rank up' })).toContainText('Ranked for the first time');

  // The body map opens the muscle, and the muscle shows its lifts.
  await page.goto('./#/progress/ranks');
  await expect(page.getByRole('img', { name: 'Body map: Chest Silver II' })).toBeVisible();
  await page.locator('.body-figure path[data-group="chest"]').first().click();
  const lift = page.getByRole('link', { name: /Barbell Bench Press/ });
  await expect(lift).toContainText('5 lb more for Silver I');
  await expect(lift).toContainText('145 lb × 8 on Dec 21');
  await lift.click();
  await expect(page.getByRole('link', { name: /Silver II/ })).toContainText('5 lb more for Silver I');

  // Two days later the workout says which set gets there, and that set does.
  await page.clock.setSystemTime(new Date('2026-12-23T17:00:00'));
  await start(page, /Day 1 - Push/);
  const line = page.getByRole('article', { name: 'Barbell Bench Press' }).locator('.rank-line');
  await expect(line).toBeVisible();
  await page.getByRole('button', { name: 'Weight for Barbell Bench Press set 1' }).click();
  const sheet = page.getByRole('dialog');
  for (const key of '165') await sheet.getByRole('button', { name: key, exact: true }).click();
  await sheet.getByRole('button', { name: 'Save for later' }).click();
  await expect(line).toContainText('165 × 8 gets you Gold III');
  await first(page, 'Barbell Bench Press', '165');
  await expect(line).toContainText('Gold III reached.');
  await finish(page);
  await expect(page.getByRole('region', { name: 'Rank up' })).toContainText('Your chest is now Gold III');
  await expect(page.getByRole('region', { name: 'Rank up' })).toContainText('Barbell Bench Press');

  await page.goto('./#/progress/ranks');
  await expect(page.getByText('Season 1')).toHaveCount(1);
  const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share my ranks' }).click()]);
  const path = info.outputPath('ranks.png');
  await picture.saveAs(path);
  expect(readFileSync(path).subarray(1, 4).toString()).toBe('PNG');
  expect(readFileSync(path).length).toBeGreaterThan(20_000);
});

test('a machine that runs heavy or light can have its own Gold mark', async ({ page }) => {
  await page.goto('./#/progress/ranks');
  await page.getByRole('button', { name: 'Women’s', exact: true }).click();
  const weight = page.getByRole('textbox', { name: 'Bodyweight in lb' });
  await weight.fill('145'); await weight.press('Enter');
  await expect(page.getByRole('heading', { name: 'No overall rank yet' })).toBeVisible();
  await page.goto('./#/exercise/lib-pec-deck');
  await page.getByRole('button', { name: 'Edit' }).click();
  const form = page.getByRole('dialog');
  const gold = form.getByLabel('Gold starts at');
  const usual = await gold.inputValue();
  await gold.fill('120'); await gold.press('Enter');
  await form.getByRole('button', { name: 'Save exercise' }).click();
  await expect(form).toBeHidden();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(gold).toHaveValue('120');
  await form.getByRole('button', { name: `Use the usual ${usual}` }).click();
  await expect(gold).toHaveValue(usual);
});

test('light days chase no rank', async ({ page }) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/progress/ranks');
  await page.getByRole('button', { name: 'Men’s', exact: true }).click();
  const weight = page.getByRole('textbox', { name: 'Bodyweight in lb' });
  await weight.fill('170'); await weight.press('Enter');
  await expect(page.getByRole('heading', { name: 'No overall rank yet' })).toBeVisible();
  await page.goto('./#/');
  await page.getByRole('switch', { name: 'Low energy today' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await first(page, 'Barbell Bench Press', '145');
  await expect(dock(page)).toBeVisible();
  await expect(page.locator('.rank-line')).toHaveCount(0);
});

test('when more reps will not do it, one step heavier is offered for one set', async ({ page }, info) => {
  await page.clock.install({ time: new Date('2026-12-21T17:00:00') });
  const file = info.outputPath('rows.json');
  writeFileSync(file, JSON.stringify({ format: 'overload-program', version: 1, name: 'Rows', repeat: true, weeks: [{ week: 1, days: [
    { label: 'Day 1 - Pull', exercises: [{ name: 'Dumbbell Row', sets: 3, reps: '12-15' }] },
    { label: 'Day 2 - Pull', exercises: [{ name: 'Dumbbell Row', sets: 3, reps: '12-15' }] },
  ] }] }));
  await importProgram(page, file);
  await page.goto('./#/progress/ranks');
  await page.getByRole('button', { name: 'Men’s', exact: true }).click();
  const weight = page.getByRole('textbox', { name: 'Bodyweight in lb' });
  await weight.fill('170'); await weight.press('Enter');
  await expect(page.getByRole('heading', { name: 'No overall rank yet' })).toBeVisible();
  await start(page, /Day 1 - Pull/);
  await first(page, 'Dumbbell Row', '60');
  await finish(page);

  await page.clock.setSystemTime(new Date('2026-12-23T17:00:00'));
  await start(page, /Day 2 - Pull/);
  const line = page.locator('.rank-line');
  await expect(line).toContainText('One step heavier, 65 × 12 gets you Silver I');
  await line.getByRole('button', { name: 'Try 65 × 12 on the next set' }).click();
  const cell = (n: number) => page.getByRole('button', { name: `Weight for Dumbbell Row set ${n}` });
  await expect(cell(1)).toHaveText('65');
  await expect(cell(2)).toHaveText('60');
  // Now it is the plan for this set, so there is nothing left to try.
  await expect(line).toContainText('65 × 12 gets you Silver I');
  await expect(line.getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Log Dumbbell Row set 1' }).click();
  await expect(line).toContainText('Silver I reached.');
  await expect(cell(2)).toHaveText('60');
});
