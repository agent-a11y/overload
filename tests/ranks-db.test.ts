import { beforeEach, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { saveBodyweight } from '../src/db/bodyweight';
import { loadRanks, refreshRanks, sessionRankUps } from '../src/db/ranks';
import { ensureSeeded, getSettings, updateSettings } from '../src/db/setup';
import type { SetLog } from '../src/db/types';

const TODAY = '2026-12-21';
let n = 0;
/** A finished (or open) session with one set of one exercise. */
async function log(date: string, exerciseId: string, weight: number, reps: number, more: { status?: 'done' | 'active'; type?: SetLog['type'] } = {}) {
  const id = `s${++n}`;
  await db.sessions.add({ id, date, status: more.status ?? 'done', startedAt: n } as never);
  await db.sets.add({ id: `set${n}`, sessionId: id, entryId: `e${n}`, exerciseId, type: more.type ?? 'working', weight, reps, at: n, order: 0, setNumber: 1, parentId: null, targetReps: null, rir: null });
  return id;
}
beforeEach(async () => { await db.delete(); await db.open(); await ensureSeeded(); });
const stored = async (id: string) => db.ranks.get(id);

test('rates nothing until the standards are chosen', async () => {
  await saveBodyweight('2026-12-01', 170);
  await log('2026-12-10', 'lib-barbell-bench-press', 185, 8);
  await refreshRanks(TODAY);
  expect(await db.ranks.count()).toBe(0);
  expect(await loadRanks(TODAY)).toBeNull();
});

test('stores the current rating and the peak for each lift and overall', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-06-01', 170);
  await log('2026-06-01', 'lib-barbell-bench-press', 225, 5);
  await log('2026-12-10', 'lib-barbell-bench-press', 185, 8);
  await log('2026-12-10', 'lib-barbell-back-squat', 225, 5);
  await log('2026-12-10', 'lib-barbell-deadlift', 315, 3);
  await log('2026-12-10', 'lib-tricep-pushdown', 70, 10);
  await refreshRanks(TODAY);
  expect((await db.ranks.toCollection().primaryKeys()).sort()).toEqual(['bench-press', 'deadlift', 'overall', 'squat']);
  const bench = (await stored('bench-press'))!;
  expect(bench.peakDate).toBe('2026-06-01');
  expect(bench.peak).toBeGreaterThan(bench.rating!);
  expect(bench.best).toMatchObject({ weight: 185, reps: 8, date: '2026-12-10', bodyweight: 170 });
  expect((await stored('overall'))!.rating).toBeGreaterThan(1000);
});

test('the rating drops when old sets leave the 8 weeks, and the peak stays', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-06-01', 170);
  await log('2026-06-01', 'lib-barbell-bench-press', 225, 5);
  await refreshRanks('2026-06-02');
  const peak = (await stored('bench-press'))!.rating!;
  await refreshRanks(TODAY);
  expect(await stored('bench-press')).toMatchObject({ rating: null, peak });
});

test('warm-ups, drops and a workout still in progress do not count', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-12-01', 170);
  await log('2026-12-10', 'lib-barbell-bench-press', 135, 8);
  await log('2026-12-11', 'lib-barbell-bench-press', 315, 5, { type: 'warmup' });
  await log('2026-12-11', 'lib-barbell-bench-press', 315, 5, { type: 'drop' });
  await log('2026-12-11', 'lib-barbell-bench-press', 315, 5, { status: 'active' });
  expect((await loadRanks(TODAY))!.lifts[0]!.best!.weight).toBe(135);
});

test('changing bodyweight, sex or exponent changes the rating', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-12-10', 170);
  await log('2026-12-10', 'lib-barbell-bench-press', 185, 8);
  const rating = async () => (await loadRanks(TODAY))!.lifts[0]!.rating!;
  const base = await rating();
  await saveBodyweight('2026-12-10', 200);
  const heavier = await rating();
  expect(heavier).toBeLessThan(base);
  await updateSettings({ bodyweightExponent: 0 });
  expect(await rating()).toBe(base);
  await updateSettings({ sex: 'women' });
  expect(await rating()).toBeGreaterThan(base);
});

test('a workout’s rank-ups compare the log with and without it', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-12-01', 170);
  await log('2026-12-10', 'lib-barbell-bench-press', 165, 6); // 198: Silver
  const up = await log('2026-12-14', 'lib-barbell-bench-press', 185, 6); // 222: Gold
  const flat = await log('2026-12-17', 'lib-barbell-bench-press', 185, 7);
  expect(await sessionRankUps(up)).toMatchObject([{ name: 'Bench press', from: 'Silver', to: 'Gold' }]);
  expect(await sessionRankUps(flat)).toEqual([]);
});

test('settings saved before ranks existed get the defaults', async () => {
  const { sex, bodyweightExponent, referenceBodyweight, ...old } = await getSettings();
  await db.settings.put({ ...old, defaultRest: 120 } as never);
  await ensureSeeded();
  expect(await getSettings()).toMatchObject({ defaultRest: 120, sex, bodyweightExponent, referenceBodyweight });
});
