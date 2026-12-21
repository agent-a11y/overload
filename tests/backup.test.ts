import { beforeEach, describe, expect, test } from 'vitest';
import Papa from 'papaparse';
import { backupDue, buildBackup, buildCsv, parseBackup, restoreBackup } from '../src/db/backup';
import { db } from '../src/db/db';
import { ensureSeeded, updateSettings } from '../src/db/setup';
import { saveProgram } from '../src/import/save';
import { parseSheets } from '../src/import/spreadsheet';
import * as w from '../src/workout/session';

const T = new Date(2026, 11, 21, 17, 30).getTime();
beforeEach(async () => {
  await db.delete(); await db.open(); await ensureSeeded();
  await saveProgram(parseSheets([{ name: 's', rows: [['Day', 'Exercise', 'Sets', 'Reps', 'Notes'], ['Day 1 - Push, heavy', 'Bench Press', 2, '8-12', ''], ['Day 1 - Push, heavy', 'Pull Up', 1, 'AMRAP', 'Drop set']] }], 'My "Best" Plan'), { resolutions: new Map(), startDate: '2026-12-21' });
  const day = (await db.programDays.toArray())[0]!;
  const sid = await w.startSession({ dayId: day.id, week: 1, lowEnergy: false, now: T });
  let at = T;
  for (const e of await db.entries.where({ sessionId: sid }).sortBy('order')) {
    for (const s of await db.sets.where({ entryId: e.id }).sortBy('order')) await w.logSet(s.id, { weight: e.exerciseId.includes('bench') ? (s.type === 'warmup' ? 45 : 185) : 0, reps: 10 }, at += 60_000);
    await w.answerRir(e.id, 2);
  }
  await w.finishSession(sid, T + 3_600_000);
  await db.bodyweight.add({ id: 'bw', date: '2026-12-21', weight: 172.4 });
  await db.photos.add({ id: 'ph', date: '2026-12-21', pose: 'front', mime: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer, createdAt: T });
  await db.exercises.update('lib-barbell-bench-press', { notes: 'Pin 8' });
});
const dump = async () => Object.fromEntries(await Promise.all(db.tables.filter((t) => t.name !== 'photos').map(async (t) => [t.name, (await t.toArray()).sort((a, b) => (a.id < b.id ? -1 : 1))])));

describe('backup and restore', () => {
  test('a restored backup is identical, table by table', async () => {
    const before = await dump();
    expect(before.sets!.length).toBeGreaterThan(3);
    const text = JSON.stringify(await buildBackup(T));
    await db.delete(); await db.open(); await ensureSeeded();
    await restoreBackup(parseBackup(text));
    const after = await dump();
    expect(after.settings![0].lastBackupAt).toBe(T);
    delete after.settings![0].lastBackupAt; delete before.settings![0].lastBackupAt;
    expect(after).toEqual(before);
  });
  test('covers every table except photos, so a new table cannot be forgotten', async () => {
    expect(Object.keys((await buildBackup()).data).sort()).toEqual(db.tables.map((t) => t.name).filter((n) => n !== 'photos').sort());
  });
  test('restoring replaces what is there and leaves photos alone', async () => {
    const backup = await buildBackup(T);
    await db.sessions.add({ id: 'extra', status: 'done', date: '2027-01-01' } as never);
    await restoreBackup(backup);
    expect(await db.sessions.get('extra')).toBeUndefined();
    expect(await db.photos.count()).toBe(1);
  });
  test('a restore that fails half way changes nothing', async () => {
    const before = await dump();
    const backup = await buildBackup(T);
    backup.data.exercises!.push({ ...(backup.data.exercises![0] as object), id: 'dup' }); // same unique key twice
    await expect(restoreBackup(backup)).rejects.toThrow();
    expect(await dump()).toEqual(before);
  });
  test.each([
    ['{oops', /not a backup/i], ['{"format":"overload-program"}', /program/i], ['{"format":"overload-backup","version":99,"data":{}}', /newer/i],
    ['{"format":"overload-backup","version":1,"data":{"sets":"x"}}', /damaged/i], ['{"format":"overload-backup","version":1,"data":{"sets":[{"no":"id"}]}}', /damaged/i],
  ])('%s is refused before anything is touched', (text, reason) => {
    expect(() => parseBackup(text)).toThrow(reason);
  });
});

describe('set log as CSV', () => {
  test('one row per logged set, with the columns in the spec', async () => {
    const csv = await buildCsv();
    const { data } = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
    expect(Object.keys(data[0]!)).toEqual(['Date', 'Program', 'Day', 'Exercise', 'Set', 'Set type', 'Weight (lb)', 'Reps', 'Reps in reserve', 'Estimated 1RM (lb)']);
    expect(data).toHaveLength(await db.sets.count());
    const bench = data.filter((r) => r['Set type'] === 'working' && r.Exercise === 'Barbell Bench Press');
    expect(bench).toHaveLength(2);
    expect(bench[1]).toEqual({
      Date: '2026-12-21', Program: 'My "Best" Plan', Day: 'Day 1 - Push, heavy', Exercise: 'Barbell Bench Press', Set: '2', 'Set type': 'working',
      'Weight (lb)': '185', Reps: '10', 'Reps in reserve': '2', 'Estimated 1RM (lb)': '246.7',
    });
    expect(data.filter((r) => r['Set type'] === 'drop')).toHaveLength(2);
  });
  test('uses the unit on screen, and says so in the heading', async () => {
    await updateSettings({ units: 'kg' });
    const { data } = Papa.parse<Record<string, string>>(await buildCsv(), { header: true, skipEmptyLines: true });
    expect(data.find((r) => r.Exercise === 'Barbell Bench Press' && r['Set type'] === 'working')!['Weight (kg)']).toBe('83.91');
  });
});

describe('backup reminder', () => {
  const DAY = 86_400_000;
  test('shows after more than 14 days', () => {
    expect(backupDue({ lastBackupAt: T }, T - 90 * DAY, T + 14 * DAY)).toBe(false);
    expect(backupDue({ lastBackupAt: T }, T - 90 * DAY, T + 14 * DAY + 1)).toBe(true);
  });
  test('with no backup yet, counts from the first workout', () => {
    expect(backupDue({ lastBackupAt: null }, null, T)).toBe(false);
    expect(backupDue({ lastBackupAt: null }, T, T + 13 * DAY)).toBe(false);
    expect(backupDue({ lastBackupAt: null }, T, T + 15 * DAY)).toBe(true);
  });
});
