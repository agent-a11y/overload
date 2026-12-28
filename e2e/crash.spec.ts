import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterWeight, importProgram } from './helpers';

/** Empties a field in every row of a table behind the app's back, as a bug might. */
async function damage(page: Page, table: string, field: string) {
  await page.evaluate(([t, f]) => new Promise<void>((done, fail) => {
    const open = indexedDB.open('overload');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(t!, 'readwrite');
      tx.objectStore(t!).openCursor().onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        cursor.update({ ...(cursor.value as Record<string, unknown>), [f!]: null });
        cursor.continue();
      };
      tx.oncomplete = () => { open.result.close(); done(); };
      tx.onerror = () => fail(tx.error);
    };
  }), [table, field]);
}

const crashed = (page: Page) => page.getByRole('heading', { name: 'This screen stopped working' });

async function backUp(page: Page, path: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^(Back up now|Save a backup)$/ }).click()]);
  await download.saveAs(path);
  return JSON.parse(readFileSync(path, 'utf8')) as { data: Record<string, Record<string, unknown>[]> };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
});

test('a workout that cannot be shown can still be backed up, left and ended', async ({ page }, info) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '185');
  await damage(page, 'entries', 'rec');
  await page.reload();
  await expect(crashed(page)).toBeVisible();

  // The set logged before the crash is in the backup.
  const { data } = await backUp(page, info.outputPath('backup.json'));
  expect(data.sets!.filter((s) => s.at != null && s.weight === 185)).toHaveLength(1);
  // The app would refuse that file, so it says so and does not count it.
  await expect(page.getByText(/^Saved, but part of your data is damaged/)).toBeVisible();

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(crashed(page)).toBeVisible();
  await page.getByRole('link', { name: 'Go to Today' }).click();
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await expect(crashed(page)).toBeVisible();

  await page.getByRole('button', { name: 'End this workout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End workout' }).click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await page.goto('./#/progress/workouts');
  await expect(page.getByText(/· 1 set ·/)).toBeVisible();
  await page.goto('./#/settings');
  await expect(page.getByText('Never backed up')).toBeVisible();
});

test('ending a crashed workout with nothing logged leaves the day to do', async ({ page }) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  const day = await page.locator('main h1').innerText();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeVisible();
  await damage(page, 'entries', 'rec');
  await page.reload();
  await page.getByRole('button', { name: 'End this workout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End workout' }).click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await expect(page.locator('main h1')).toHaveText(day);
  await page.goto('./#/progress/workouts');
  await expect(page.getByText('Finished workouts are listed here.')).toBeVisible();
});

test('the tabs keep working, and a crash in Settings can be undone with a backup', async ({ page }, info) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/settings');
  const file = info.outputPath('backup.json');
  await backUp(page, file);
  await damage(page, 'settings', 'plates');
  await page.reload();
  await expect(crashed(page)).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'Main' });
  await tabs.getByRole('link', { name: 'Program' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1' })).toBeVisible();
  await expect(crashed(page)).toBeHidden();
  await tabs.getByRole('link', { name: 'Settings' }).click();
  await expect(crashed(page)).toBeVisible();

  await page.locator('label', { hasText: 'Restore a backup' }).locator('input').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace my data' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByText('Backup restored')).toBeVisible();
});

test('a broken list does not take the other screens of its tab with it', async ({ page }) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await enterWeight(page, '185');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await damage(page, 'sessions', 'dayLabel');
  await page.goto('./#/progress/workouts');
  await page.reload();
  await expect(crashed(page)).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await expect(crashed(page)).toBeHidden();
});

test('a crash outside the screens has a way back too', async ({ page }) => {
  await page.goto('./#/%');
  await expect(page.getByRole('heading', { name: 'Overload stopped working' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart the app' }).click();
  await expect(page.getByRole('heading', { name: 'Bring your program in' })).toBeVisible();
});

test('a damaged backup says what is wrong, and the message stays', async ({ page }, info) => {
  await importProgram(page, 'samples/push-pull-legs.json');
  await page.goto('./#/settings');
  const file = info.outputPath('backup.json');
  const backup = await backUp(page, file);
  delete backup.data.programs![0]!.deloadWeeks;
  writeFileSync(file, JSON.stringify(backup));
  const restore = page.locator('label', { hasText: 'Restore a backup' }).locator('input');
  await restore.setInputFiles(file);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('This backup is damaged and was not used. Program 1 of 1 has no usable “deloadWeeks”.');
  await page.waitForTimeout(3000);
  await expect(alert).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});
