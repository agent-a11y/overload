import { beforeEach, describe, expect, test, vi } from 'vitest';
import { db } from '../src/db/db';
import { saveBodyweight } from '../src/db/bodyweight';
import { deleteProgram, restartProgram } from '../src/db/programs';
import { keepRanksFresh, loadRanks, loadSeasons, refreshRanks, sessionRankUps } from '../src/db/ranks';
import { ensureSeeded, getSettings, updateSettings } from '../src/db/setup';
import type { SetLog } from '../src/db/types';
import { stepOf } from '../src/engine/ranks';
import { saveProgram } from '../src/import/save';
import { parseSheets } from '../src/import/spreadsheet';
import * as w from '../src/workout/session';
import { aSession } from './rows';

const TODAY = '2026-12-21';
let n = 0;
/** A finished (or open) session with one set of one exercise. */
async function log(date: string, exerciseId: string, weight: number, reps: number, more: { status?: 'done' | 'active'; type?: SetLog['type']; program?: string; run?: number } = {}) {
  const id = `s${++n}`;
  await db.sessions.add(aSession({ id, date, status: more.status ?? 'done', startedAt: n, programId: more.program ?? null, programName: more.program ?? '', run: more.run }));
  await db.sets.add({ id: `set${n}`, sessionId: id, entryId: `e${n}`, exerciseId, type: more.type ?? 'working', weight, reps, at: n, order: 0, setNumber: 1, parentId: null, targetReps: null, rir: null });
  return id;
}
beforeEach(async () => { await db.delete(); await db.open(); await ensureSeeded(); });
const stored = async (id: string) => db.ranks.get(id);
const BENCH = 'lib-barbell-bench-press';

test('rates nothing until the standards are chosen', async () => {
  await saveBodyweight('2026-12-01', 170);
  await log('2026-12-10', BENCH, 185, 8);
  await refreshRanks(TODAY);
  expect(await db.ranks.count()).toBe(0);
  expect(await loadRanks(TODAY)).toBeNull();
  expect(await loadSeasons(TODAY)).toEqual([]);
});

test('stores every lift, muscle and the overall rank, with peaks', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-06-01', 170);
  await log('2026-06-01', BENCH, 225, 5);
  for (const [id, weight, reps] of [[BENCH, 185, 8], ['lib-seated-cable-row', 140, 12], ['lib-dumbbell-lateral-raise', 20, 15], ['lib-barbell-curl', 70, 10], ['lib-tricep-pushdown', 80, 15], ['lib-box-jump', 0, 3]] as const) await log('2026-12-10', id, weight, reps);
  await refreshRanks(TODAY);
  const rows = await db.ranks.toArray();
  expect(rows.filter((r) => r.kind === 'lift').map((r) => r.id).sort()).toEqual([BENCH, 'lib-barbell-curl', 'lib-dumbbell-lateral-raise', 'lib-seated-cable-row', 'lib-tricep-pushdown'].sort());
  expect(rows.filter((r) => r.kind === 'muscle').map((r) => r.id).sort()).toEqual(['muscle:back', 'muscle:biceps', 'muscle:chest', 'muscle:shoulders', 'muscle:triceps']);
  const bench = (await stored(BENCH))!;
  expect(bench).toMatchObject({ peakDate: '2026-06-01', best: { weight: 185, reps: 8, date: '2026-12-10', bodyweight: 170 } });
  expect(bench.peak).toBeGreaterThan(bench.rating!);
  expect(await stored('muscle:chest')).toMatchObject({ rating: bench.rating, lifts: [BENCH] });
  expect((await stored('overall'))!.rating).toBeGreaterThan(500);
});

test('the rating drops when old sets leave the 8 weeks, and the peak stays', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-06-01', 170);
  await log('2026-06-01', BENCH, 225, 5);
  await refreshRanks('2026-06-02');
  const peak = (await stored(BENCH))!.rating!;
  await refreshRanks(TODAY);
  expect(await stored(BENCH)).toMatchObject({ rating: null, peak });
});

test('warm-ups, drops and a workout still in progress do not count', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-12-01', 170);
  await log('2026-12-10', BENCH, 135, 8);
  await log('2026-12-11', BENCH, 315, 5, { type: 'warmup' });
  await log('2026-12-11', BENCH, 315, 5, { type: 'drop' });
  await log('2026-12-11', BENCH, 315, 5, { status: 'active' });
  expect((await loadRanks(TODAY))!.lifts[0]!.best!.weight).toBe(135);
});

test('bodyweight, sex, exponent and your own Gold mark change the rating', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-12-10', 170);
  await log('2026-12-10', BENCH, 185, 8);
  const rating = async () => (await loadRanks(TODAY))!.lifts[0]!.rating!;
  const base = await rating();
  await saveBodyweight('2026-12-10', 200);
  expect(await rating()).toBeLessThan(base);
  await updateSettings({ bodyweightExponent: 0 });
  expect(await rating()).toBe(base);
  await db.exercises.update(BENCH, { rankScale: 0.9 });
  expect(await rating()).toBeGreaterThan(base);
  await updateSettings({ sex: 'women' });
  expect(await rating()).toBeGreaterThan(base);
});

test('a workout’s rank-ups compare the log with and without it', async () => {
  await updateSettings({ sex: 'men' });
  await saveBodyweight('2026-12-01', 170);
  const first = await log('2026-12-10', BENCH, 165, 6);
  const up = await log('2026-12-14', BENCH, 185, 6);
  const flat = await log('2026-12-17', BENCH, 185, 6);
  expect(await sessionRankUps(first)).toMatchObject([{ kind: 'muscle', id: 'chest', from: null }]);
  const ups = await sessionRankUps(up);
  expect(ups.map((u) => [u.kind, u.id])).toEqual([['muscle', 'chest'], ['lift', BENCH]]);
  expect(ups[1]!.to.index).toBeGreaterThan(ups[1]!.from!.index);
  expect(await sessionRankUps(flat)).toEqual([]);
});

test('settings saved before ranks existed get the defaults', async () => {
  const { sex, bodyweightExponent, referenceBodyweight, ...old } = await getSettings();
  await db.settings.put({ ...old, defaultRest: 120 } as never);
  await ensureSeeded();
  expect(await getSettings()).toMatchObject({ defaultRest: 120, sex, bodyweightExponent, referenceBodyweight });
});

test('ranks refresh by themselves once a workout is finished, not on every set', async () => {
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' });
  await updateSettings({ sex: 'men' });
  const today = new Date().toISOString().slice(0, 10);
  await saveBodyweight(today, 170);
  const stop = keepRanksFresh();
  try {
    await vi.waitFor(async () => expect(await db.ranks.count()).toBe(0));
    const open = await log(today, BENCH, 185, 8, { status: 'active' });
    await log(today, 'lib-barbell-curl', 80, 8);
    await new Promise((r) => setTimeout(r, 60));
    expect(await stored(BENCH)).toBeUndefined();
    await db.sessions.update(open, { status: 'done' });
    await vi.waitFor(async () => expect((await stored(BENCH))?.rating).toBeGreaterThan(0));
    expect((await stored('lib-barbell-curl'))?.rating).toBeGreaterThan(0);
  } finally { stop(); vi.unstubAllGlobals(); }
});

test('with a workout open, a changed setting or Gold mark still counts at once, and a logged set still waits', async () => {
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' });
  const today = new Date().toISOString().slice(0, 10);
  await saveBodyweight(today, 170);
  await log(today, BENCH, 185, 8);
  const open = await log(today, 'lib-barbell-curl', 80, 8, { status: 'active' });
  const stop = keepRanksFresh();
  try {
    await updateSettings({ sex: 'men' });
    await vi.waitFor(async () => expect((await stored(BENCH))?.rating).toBeGreaterThan(0));
    const before = (await stored(BENCH))!.rating!;
    await db.exercises.update(BENCH, { rankScale: 1.6 });
    await vi.waitFor(async () => expect((await stored(BENCH))!.rating).toBeLessThan(before));
    expect(await stored('lib-barbell-curl')).toBeUndefined();
    // Nothing is worked out again for a set or its rest timer: a mark left in the table survives.
    await new Promise((r) => setTimeout(r, 60));
    await db.ranks.update(BENCH, { peak: -5 });
    await db.sets.add({ id: 'more', sessionId: open, entryId: 'x', exerciseId: 'lib-barbell-curl', type: 'working', weight: 85, reps: 8, at: 9, order: 1, setNumber: 2, parentId: null, targetReps: null, rir: null });
    await db.sessions.update(open, { timer: { startedAt: 1, endsAt: 2, setId: 'more' } });
    await new Promise((r) => setTimeout(r, 120));
    expect((await stored(BENCH))!.peak).toBe(-5);
  } finally { stop(); vi.unstubAllGlobals(); }
});

describe('seasons', () => {
  beforeEach(async () => { await updateSettings({ sex: 'men' }); await saveBodyweight('2026-06-01', 170); });
  const program = (id: string, more: object = {}) => db.programs.add({ id, name: id, weeks: 4, repeating: false, startDate: '2026-06-01', deloadWeeks: [], currentWeek: 1, active: 0, createdAt: 1, runStartedAt: 0, ...more } as never);

  test('each run of a program is one, newest first, with the rank before and after it', async () => {
    await program('B', { active: 1, runStartedAt: 9 });
    for (const [date, weight] of [['2026-06-01', 155], ['2026-06-08', 165], ['2026-06-20', 185]] as const) await log(date, BENCH, weight, 8, { program: 'A', run: 5 });
    for (const [date, weight] of [['2026-07-01', 185], ['2026-07-20', 205]] as const) await log(date, BENCH, weight, 8, { program: 'B', run: 9 });
    const [now, past] = await loadSeasons(TODAY);
    expect(now).toMatchObject({ number: 2, name: 'B', from: '2026-07-01', current: true, workouts: 2 });
    expect(past).toMatchObject({ number: 1, name: 'A', from: '2026-06-01', to: '2026-06-20', current: false, workouts: 3 });
    const chest = (r: { muscles: { group: string; rating: number | null }[] } | null) => r?.muscles.find((m) => m.group === 'chest')?.rating ?? null;
    expect(chest(past!.start)).toBeNull();
    expect(chest(past!.end)).toBe(chest(now!.start));
  });
  test('running a program again starts a new season', async () => {
    await program('A', { active: 1, runStartedAt: 100_000 });
    for (const date of ['2026-06-01', '2026-06-03', '2026-06-05']) await log(date, BENCH, 155, 8, { program: 'A', run: 0 });
    await log('2026-08-01', BENCH, 165, 8, { program: 'A', run: 100_000 });
    expect((await loadSeasons(TODAY)).map((s) => [s.number, s.workouts, s.current])).toEqual([[2, 1, true], [1, 3, false]]);
  });
  test('workouts from before the update stay in one season with the later ones, even after a restart or a delete', async () => {
    await program('A', { active: 1, runStartedAt: 1 });
    for (const date of ['2026-06-01', '2026-06-03', '2026-06-05', '2026-06-08']) await log(date, BENCH, 155, 8, { program: 'A' });
    const { library: _, ...old } = await getSettings();
    await db.settings.put(old as never);
    await ensureSeeded();
    for (const date of ['2026-06-10', '2026-06-12', '2026-06-15']) await log(date, BENCH, 165, 8, { program: 'A', run: 1 });
    const seasons = async () => (await loadSeasons(TODAY)).map((s) => [s.from, s.to, s.workouts]);
    expect(await seasons()).toEqual([['2026-06-01', '2026-06-15', 7]]);
    await db.programDays.add({ id: 'd', programId: 'A', week: 1, label: 'Day 1', order: 0 });
    await db.plannedExercises.add({ id: 'pe', programId: 'A', dayId: 'd', order: 0, exerciseId: BENCH, sets: 3, repMin: 5, repMax: 8, amrap: false, rest: null, superset: null, dropSet: false, optional: false, notes: '' });
    await restartProgram('A');
    expect(await seasons()).toEqual([['2026-06-01', '2026-06-15', 7]]);
    await deleteProgram('A');
    expect(await seasons()).toEqual([['2026-06-01', '2026-06-15', 7]]);
  });
  test('the update tells the current run from earlier ones, once', async () => {
    await program('A', { active: 1, runStartedAt: 50 });
    await db.sessions.bulkAdd([[10, 'a'], [60, 'b']].map(([startedAt, id]) => aSession({ id: id as string, date: '2026-06-01', startedAt: startedAt as number, programId: 'A', programName: 'A' })));
    const { library: _, ...old } = await getSettings();
    await db.settings.put(old as never);
    await ensureSeeded();
    const runs = async () => [(await db.sessions.get('a'))!.run, (await db.sessions.get('b'))!.run];
    expect(await runs()).toEqual([0, 50]);
    await db.programs.update('A', { runStartedAt: 70 });
    await ensureSeeded();
    expect(await runs()).toEqual([0, 50]);
  });
  test('a program tried for a workout or two is not a season, and neither are loose workouts', async () => {
    await program('B', { active: 1, runStartedAt: 9 });
    await log('2026-06-01', BENCH, 155, 8, { program: 'A', run: 1 });
    await log('2026-06-02', BENCH, 155, 8);
    expect(await loadSeasons(TODAY)).toEqual([]);
  });
  test('a workout remembers its run, and a restart changes it', async () => {
    const id = await saveProgram(parseSheets([{ name: 's', rows: [['Day', 'Exercise', 'Sets', 'Reps'], ['Day 1', 'Bench Press', 2, 5]] }], 'P'), { resolutions: new Map(), startDate: TODAY });
    const day = (await db.programDays.where({ programId: id }).first())!.id;
    const run = async () => { const sid = await w.startSession({ dayId: day, week: 1, lowEnergy: false }); await w.finishSession(sid); return (await db.sessions.get(sid))!.run; };
    const first = await run();
    expect(first).toBe((await db.programs.get(id))!.runStartedAt);
    await new Promise((r) => setTimeout(r, 3));
    await restartProgram(id);
    expect(await run()).toBeGreaterThan(first!);
  });
});

test('a step’s name and number agree', () => expect(stepOf(1700)).toMatchObject({ label: 'Gold II' }));
