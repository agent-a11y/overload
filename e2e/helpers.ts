import { expect, type Page } from '@playwright/test';

export async function importProgram(page: Page, file: string) {
  await page.goto('./#/import');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByRole('heading', { name: 'Check the program' })).toBeVisible();
  await page.getByRole('button', { name: /^Save (program|without)/ }).click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
}

export const dock = (page: Page) => page.locator('.dock');

/** Types a weight for the next set and logs it with the reps already filled in. */
export async function enterWeight(page: Page, weight: string) {
  await dock(page).getByRole('button', { name: 'Enter' }).click();
  const sheet = page.getByRole('dialog');
  for (const key of weight) await sheet.getByRole('button', { name: key, exact: true }).click();
  await sheet.getByRole('button', { name: 'Log set' }).click();
  await expect(sheet).toBeHidden();
}

/** Logs the next set from the dock and waits until the screen shows it, as a person would. */
export async function logNext(page: Page) {
  const done = page.locator('.log[aria-pressed="true"]');
  const before = await done.count();
  // A second tap within half a second is ignored, so go at a person's pace.
  await page.waitForTimeout(550);
  await dock(page).getByRole('button', { name: 'Log set' }).click();
  await expect(done).toHaveCount(before + 1);
}
