import { expect, test, type Page } from '@playwright/test';
import { dock, importProgram } from './helpers';

const rows = (page: Page) => page.locator('.edit-rows h3');
const save = (page: Page) => page.getByRole('button', { name: /^Save/ });
async function add(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await page.getByLabel('Search exercises').fill(name);
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
}
const done = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();

test('build a program from nothing and train it', async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('link', { name: 'Create one here' }).click();
  await page.getByLabel('Name').fill('Garage plan');
  await page.getByLabel('Days a week').fill('2');
  await page.getByLabel('Weeks', { exact: true }).fill('4');
  await page.getByRole('button', { name: 'Week 4 deload' }).click();
  await page.getByRole('button', { name: 'Create and add exercises' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1 of 4' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use this program' })).toBeDisabled();
  await expect(page.getByText('Day 1 has no exercises yet.')).toBeVisible();

  await page.getByRole('link', { name: /^Day 1/ }).click();
  await expect(save(page)).toHaveCount(0);
  await page.getByLabel('Day name').fill('Day 1 - Push');
  await add(page, 'Barbell Bench Press');
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Sets', { exact: true }).fill('4');
  await sheet.getByLabel('Highest reps').fill('6');
  await sheet.getByLabel('Highest reps').press('Enter');
  await expect(sheet.getByLabel('Lowest reps')).toHaveValue('6');
  await sheet.getByLabel('Lowest reps').fill('4');
  await sheet.getByLabel('Rest in seconds').fill('180');
  await done(page);
  await expect(page.locator('.edit-row').first()).toContainText('4 × 4–6 · rest 3:00');
  await add(page, 'Dumbbell Lateral Raise'); await done(page);
  await add(page, 'Tricep Pushdown'); await done(page);
  await page.getByRole('button', { name: /^Dumbbell Lateral Raise/ }).click();
  await sheet.getByRole('switch', { name: 'Superset with Tricep Pushdown' }).click();
  await done(page);
  await expect(page.locator('.edit-row[data-in-superset]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Move Tricep Pushdown up' }).click();
  await expect(rows(page)).toHaveText(['Barbell Bench Press', 'Tricep Pushdown', 'Dumbbell Lateral Raise']);
  await save(page).click();
  await expect(page.getByRole('status')).toContainText('Saved in 4 weeks');

  await page.getByRole('link', { name: /^Day 2/ }).click();
  await add(page, 'Barbell Back Squat'); await done(page);
  await save(page).click();
  await page.getByRole('button', { name: 'Use this program' }).click();
  await expect(page.getByText('week 1 of 4')).toBeVisible();
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'Push', exact: true })).toBeVisible();
  await expect(page.locator('.plan')).toContainText('4 × 4–6');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('region', { name: 'Superset' }).getByRole('article')).toHaveCount(2);
  await expect(dock(page)).toContainText('Barbell Bench Press');
});

test('change a day from here on, swap for good, and leave the past alone', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await page.getByRole('link', { name: 'Edit this workout' }).click();
  await expect(page.getByText('Changes this day in 16 weeks')).toBeVisible();
  await page.getByRole('button', { name: /^Barbell Row/ }).click();
  await page.getByRole('button', { name: 'Swap for another exercise' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^T-Bar Row/ }).click();
  await done(page);
  await expect(rows(page).nth(1)).toHaveText('T-Bar Row');
  // The page behind the sheets has to scroll again.
  await expect(page.locator('body')).not.toHaveCSS('overflow-y', 'hidden');
  await expect(save(page)).toHaveText('Save for week 1 and later');
  await save(page).click();
  await expect(page.locator('.plan')).toContainText('T-Bar Row');
  await expect(page.locator('.plan')).not.toContainText('Barbell Row');

  // Week 8 is a deload with sets of its own: the swap arrived, the lighter sets stayed.
  await page.goto('./#/program');
  await page.getByRole('button', { name: 'Program options' }).click();
  await page.getByRole('link', { name: 'Edit program' }).click();
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { name: /Week 8 of 16/ })).toContainText('Deload');
  await page.getByRole('link', { name: /^Day 1/ }).click();
  await expect(page.locator('.edit-row').nth(1)).toContainText('T-Bar Row');
  await expect(page.locator('.edit-row').nth(1)).toContainText(/^T-Bar Row[23] ×/);

  // Only this week.
  await page.getByRole('button', { name: 'Only week 8' }).click();
  await page.getByRole('button', { name: /^T-Bar Row/ }).click();
  await page.getByRole('button', { name: 'Remove from this day' }).click();
  await expect(save(page)).toHaveText('Save for week 8 only');
  await save(page).click();
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('link', { name: /^Day 1/ }).click();
  await expect(page.locator('.edit-row').nth(1)).toContainText('T-Bar Row');
});

test('unsaved changes survive closing the app, and going back asks first', async ({ page }) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.getByRole('link', { name: 'Edit this workout' }).click();
  await page.getByRole('button', { name: 'Move Barbell Bench Press down' }).click();
  const order = await rows(page).allInnerTexts();
  await page.reload();
  await expect(page.getByText('They are not saved yet.')).toBeVisible();
  expect(await rows(page).allInnerTexts()).toEqual(order);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(save(page)).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await page.goto('./#/');
  await page.getByRole('link', { name: 'Edit this workout' }).click();
  await expect(rows(page).first()).toHaveText('Barbell Bench Press');
  await expect(save(page)).toHaveCount(0);
});

test('days can be added, moved and removed, and a program copied and shortened', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await page.goto('./#/new');
  await page.getByRole('button', { name: 'Copy one' }).click();
  await page.getByLabel('Name').fill('Short version');
  await page.getByRole('button', { name: 'Copy and edit' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1 of 16' })).toBeVisible();
  await page.getByLabel('Weeks', { exact: true }).fill('6');
  await page.getByLabel('Weeks', { exact: true }).press('Enter');
  await expect(page.getByText('The plan for weeks 7 to 16 is removed.')).toBeVisible();
  await page.getByRole('button', { name: 'Shorten program' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1 of 6' })).toBeVisible();

  const days = page.locator('.edit-row h3');
  const before = await days.allInnerTexts();
  await page.getByRole('button', { name: `Options for ${before[3]}` }).click();
  await page.getByRole('button', { name: 'Remove day' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove day' }).click();
  await expect(days).toHaveText(before.slice(0, 3));
  await page.getByRole('button', { name: `Options for ${before[0]}` }).click();
  await page.getByRole('button', { name: 'Move down' }).click();
  await expect(days).toHaveText([before[1]!, before[0]!, before[2]!]);
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(days).toHaveText([before[1]!, before[0]!, before[2]!]);

  // The program in use did not change.
  await page.goto('./#/program');
  await expect(page.getByText('week 1 of 16')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Short version/ })).toBeVisible();
});

test('adding a day writes nothing until it is saved, and Cancel puts the weeks back', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await page.goto('./#/program');
  await page.getByRole('button', { name: 'Program options' }).click();
  await page.getByRole('link', { name: 'Edit program' }).click();
  const days = page.locator('.edit-row h3');
  await expect(days).toHaveCount(4);
  await page.getByRole('link', { name: 'Add a day' }).click();
  await expect(page.getByLabel('Day name')).toHaveValue('Day 5');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(days).toHaveCount(4);
  await page.getByRole('link', { name: 'Add a day' }).click();
  await add(page, 'Dip'); await done(page);
  await save(page).click();
  await expect(days).toHaveCount(5);
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(days.last()).toHaveText('Day 5');

  const weeks = page.getByLabel('Weeks', { exact: true });
  await weeks.fill('4'); await weeks.press('Enter');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(weeks).toHaveValue('16');
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1 of 16' })).toBeVisible();
});

test('a deload week is changed on its own unless you say otherwise', async ({ page }) => {
  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await page.goto('./#/program');
  await page.getByRole('button', { name: 'Program options' }).click();
  await page.getByRole('link', { name: 'Edit program' }).click();
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('link', { name: /^Day 1/ }).click();
  await page.getByRole('button', { name: /^Move Barbell Bench Press down/ }).click();
  await expect(save(page)).toHaveText('Save for week 8 only');
});
