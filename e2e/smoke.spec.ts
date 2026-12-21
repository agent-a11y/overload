import { expect, test } from '@playwright/test';
import { dock, enterWeight, importProgram } from './helpers';

test('import the sample, log a superset, see the timer start, finish', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await importProgram(page, 'samples/four-day-16-weeks.xlsx');
  await expect(page.getByRole('heading', { name: 'Chest & Back (Strength)' })).toBeVisible();
  await page.getByRole('button', { name: 'Start workout' }).click();

  const superset = page.getByRole('region', { name: 'Superset' });
  await expect(superset.getByRole('article')).toHaveCount(2);
  const timer = page.getByTestId('rest-timer');

  // First exercise of the pair: logged, and no rest yet.
  await enterWeight(page, '185');
  await expect(superset.getByRole('button', { name: 'Log Barbell Bench Press set 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(timer).toBeHidden();

  // Second exercise: the round is complete, so rest starts at 2:30.
  await enterWeight(page, '135');
  await expect(timer).toBeVisible();
  await expect(timer).toContainText(/2:(30|29)/);
  await timer.getByRole('button', { name: '15 seconds more' }).click();
  await expect(timer).toContainText(/2:4\d/);
  await timer.getByRole('button', { name: 'Skip' }).click();
  await expect(timer).toBeHidden();

  // The rest of the superset, one tap each.
  for (let i = 0; i < 6; i++) await dock(page).getByRole('button', { name: 'Log set' }).click();
  await dock(page).getByRole('button', { name: '2', exact: true }).click();
  await dock(page).getByRole('button', { name: '3', exact: true }).click();
  await expect(dock(page).getByRole('group', { name: 'Reps in reserve' })).toBeHidden();

  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  await expect(page.locator('.totals')).toContainText('8');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Legs' })).toBeVisible();
  expect(errors).toEqual([]);
});
