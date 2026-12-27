import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { addDay, blankDay, copyProgram, createProgram, moveDay, readDay, removeDay, saveDay, setWeeks, whyNotReady } from '../src/db/editProgram';
import { activateProgram, deleteProgram, restartProgram } from '../src/db/programs';
import { ensureSeeded } from '../src/db/setup';
import { newRow } from '../src/engine/editDay';
import { weekProgress } from '../src/engine/program';
import { exportProgram } from '../src/import/json';
import { saveProgram } from '../src/import/save';
import { parseSheets } from '../src/import/spreadsheet';
import * as w from '../src/workout/session';

const HEAD = ['Week', 'Day', 'Exercise', 'Sets', 'Reps', 'Rest', 'Superset', 'Notes'];
const week = (n: number, sets = 4, note = '') => [
  [n, 'Day 1 - Push', 'Bench Press', sets, '6-8', 120, '', note], [n, 'Day 1 - Push', 'Lateral Raise', sets, '12-15', 60, '', note],
  [n, 'Day 2 - Pull', 'Barbell Row', sets, '6-8', 120, '', note],
];
let program = '';
beforeEach(async () => {
  await db.delete(); await db.open(); await ensureSeeded();
  program = await saveProgram(parseSheets([{ name: 's', rows: [HEAD, ...week(1), ...week(2), ...week(3, 2, 'DELOAD'), ...week(4)] }], 'Plan'), { resolutions: new Map(), startDate: '2026-12-21' });
});
const daysOf = async (id = program) => (await db.programDays.where({ programId: id }).toArray()).sort((a, b) => a.week - b.week || a.order - b.order);
const dayId = async (wk: number, order = 0, id = program) => (await daysOf(id)).filter((d) => d.week === wk)[order]!.id;
const plan = async (wk: number, order = 0, id = program) => (await db.plannedExercises.where({ dayId: await dayId(wk, order, id) }).sortBy('order')).map((p) => `${p.exerciseId.replace('lib-', '')} ${p.sets}x${p.amrap ? 'AMRAP' : `${p.repMin}-${p.repMax}`}`);
const labels = async (wk: number, id = program) => (await daysOf(id)).filter((d) => d.week === wk).map((d) => d.label);
const edit = async (wk: number, change: (rows: Awaited<ReturnType<typeof readDay>>) => { label?: string; rows?: NonNullable<Awaited<ReturnType<typeof readDay>>>['rows'] }, scope: 'week' | 'onward', order = 0) => {
  const day = (await readDay(await dayId(wk, order)))!;
  return saveDay({ dayId: day.day.id, label: day.day.label, rows: day.rows, ...change(day), scope });
};

describe('saving a day', () => {
  test('this week only leaves the other weeks alone', async () => {
    expect(await edit(2, (d) => ({ rows: d!.rows.map((r, i) => (i ? r : { ...r, sets: 5 })) }), 'week')).toBe(1);
    expect((await plan(2))[0]).toBe('barbell-bench-press 5x6-8');
    for (const other of [1, 3, 4]) expect((await plan(other))[0]).toMatch(/^barbell-bench-press [24]x6-8$/);
  });
  test('this week on changes the later weeks, never the earlier ones, and a deload keeps its sets', async () => {
    expect(await edit(2, (d) => ({ rows: [{ ...d!.rows[0]!, exerciseId: 'lib-machine-chest-press', sets: 5 }, d!.rows[1]!, newRow('lib-dip')] }), 'onward')).toBe(3);
    expect(await plan(1)).toEqual(['barbell-bench-press 4x6-8', 'dumbbell-lateral-raise 4x12-15']);
    expect(await plan(2)).toEqual(['machine-chest-press 5x6-8', 'dumbbell-lateral-raise 4x12-15', 'dip 3x8-12']);
    expect(await plan(3)).toEqual(['machine-chest-press 2x6-8', 'dumbbell-lateral-raise 2x12-15', 'dip 2x8-12']);
    expect(await plan(4)).toEqual(['machine-chest-press 5x6-8', 'dumbbell-lateral-raise 4x12-15', 'dip 3x8-12']);
    expect(await plan(4, 1)).toEqual(['barbell-row 4x6-8']);
  });
  test('a new name reaches the same day in later weeks', async () => {
    await edit(1, () => ({ label: 'Day 1 - Chest' }), 'onward');
    for (const wk of [1, 2, 3, 4]) expect(await labels(wk)).toEqual(['Day 1 - Chest', 'Day 2 - Pull']);
  });
  test('finished workouts, their ticks and an open workout stay as they were', async () => {
    const id = await dayId(1);
    const done = await w.startSession({ dayId: id, week: 1, lowEnergy: false });
    const first = (await db.sets.where({ sessionId: done }).sortBy('order')).find((s) => s.type === 'working')!;
    await w.logSet(first.id, { weight: 135, reps: 8 });
    await w.finishSession(done);
    const open = await w.startSession({ dayId: await dayId(1, 1), week: 1, lowEnergy: false });
    const before = [await db.entries.toArray(), await db.sets.toArray()];
    await edit(1, (d) => ({ rows: d!.rows.slice(1) }), 'onward');
    await edit(1, (d) => ({ rows: [{ ...d!.rows[0]!, sets: 9 }] }), 'onward', 1);
    expect([await db.entries.toArray(), await db.sets.toArray()]).toEqual(before);
    expect((await db.sessions.get(open))!.status).toBe('active');
    const p = (await db.programs.get(program))!;
    expect(weekProgress(p, await db.programDays.toArray(), await db.sessions.toArray(), 1).days.map((d) => d.done)).toEqual([true, false]);
  });
  test('an empty day or nonsense numbers are refused and change nothing', async () => {
    await expect(edit(1, () => ({ rows: [] }), 'onward')).rejects.toThrow('at least one exercise');
    await expect(edit(1, () => ({ label: '  ' }), 'onward')).rejects.toThrow('name');
    for (const bad of [{ sets: 0 }, { sets: 21 }, { repMin: 9, repMax: 8 }, { repMin: null }, { rest: -5 }]) await expect(edit(1, (d) => ({ rows: d!.rows.map((r) => ({ ...r, ...bad })) }), 'week')).rejects.toThrow();
    expect(await plan(1)).toEqual(['barbell-bench-press 4x6-8', 'dumbbell-lateral-raise 4x12-15']);
  });
  test('a repeating program has one week, so every week changes', async () => {
    const id = await saveProgram(parseSheets([{ name: 's', rows: [['Day', 'Exercise', 'Sets', 'Reps'], ['Push', 'Bench Press', 3, 5]] }], 'R'), { resolutions: new Map(), startDate: '2026-12-21' });
    const day = (await readDay(await dayId(1, 0, id)))!;
    expect(await saveDay({ dayId: day.day.id, label: 'Push', rows: [{ ...day.rows[0]!, sets: 4 }], scope: 'week' })).toBe(1);
    expect(await plan(1, 0, id)).toEqual(['barbell-bench-press 4x5-5']);
  });
});

describe('days', () => {
  test('are added, moved and removed in this week only or from here on', async () => {
    expect(await addDay({ programId: program, week: 2, label: 'Day 3 - Legs', rows: [newRow('lib-leg-press')], scope: 'onward' })).toBe(3);
    expect([await plan(2, 2), await plan(3, 2), await plan(4, 2)]).toEqual([['leg-press 3x8-12'], ['leg-press 2x8-12'], ['leg-press 3x8-12']]);
    expect([await labels(1), await labels(2), await labels(4)].map((l) => l.length)).toEqual([2, 3, 3]);
    await moveDay({ dayId: await dayId(2, 2), direction: -1, scope: 'onward' });
    expect(await labels(2)).toEqual(['Day 1 - Push', 'Day 3 - Legs', 'Day 2 - Pull']);
    expect(await labels(4)).toEqual(await labels(2));
    await moveDay({ dayId: await dayId(4, 0), direction: 1, scope: 'week' });
    expect(await labels(4)).toEqual(['Day 3 - Legs', 'Day 1 - Push', 'Day 2 - Pull']);
    await removeDay({ dayId: await dayId(2, 0), scope: 'onward' });
    expect([await labels(1), await labels(2), await labels(4)]).toEqual([['Day 1 - Push', 'Day 2 - Pull'], ['Day 3 - Legs', 'Day 2 - Pull'], ['Day 3 - Legs', 'Day 2 - Pull']]);
    expect(await db.plannedExercises.filter((p) => p.exerciseId === 'lib-barbell-bench-press').count()).toBe(1);
  });
  test('the last day of a week cannot be removed', async () => {
    await removeDay({ dayId: await dayId(1, 0), scope: 'week' });
    await expect(removeDay({ dayId: await dayId(1, 0), scope: 'week' })).rejects.toThrow('needs a day');
  });
});

describe('days that could be mixed up', () => {
  test('a new day has a name no week uses, and nothing is written until it is saved', async () => {
    await addDay({ programId: program, week: 1, label: 'Day 3', rows: [newRow('lib-dip')], scope: 'week' });
    const before = await db.programDays.count();
    expect(await blankDay(program, 2)).toMatchObject({ day: { label: 'Day 4', week: 2 }, rows: [], later: 2 });
    expect(await db.programDays.count()).toBe(before);
    await expect(addDay({ programId: program, week: 1, label: 'Day 9', rows: [], scope: 'week' })).rejects.toThrow('at least one exercise');
    expect(await db.programDays.count()).toBe(before);
  });
  test('two days of a week cannot get the same name, here or in a later week', async () => {
    await expect(edit(1, () => ({ label: 'day 2 - pull ' }), 'week')).rejects.toThrow('already has a day called');
    await expect(addDay({ programId: program, week: 1, label: 'Day 1 - Push', rows: [newRow('lib-dip')], scope: 'week' })).rejects.toThrow('already has a day called');
    await addDay({ programId: program, week: 4, label: 'Arms', rows: [newRow('lib-dip')], scope: 'week' });
    await expect(edit(1, () => ({ label: 'Arms' }), 'onward')).rejects.toThrow('Week 4 already has a day called Arms');
    expect(await edit(1, () => ({ label: 'Arms' }), 'week')).toBe(1);
  });
  test('a program whose file had two days with one name can still be edited', async () => {
    await db.programDays.update(await dayId(1, 1), { label: 'Day 1 - Push' });
    expect(await edit(1, (d) => ({ rows: d!.rows.map((r) => ({ ...r, rest: 45 })) }), 'week', 1)).toBe(1);
  });
  test('an exercise that no longer exists is refused', async () => {
    await expect(edit(1, (d) => ({ rows: [...d!.rows, newRow('gone')] }), 'week')).rejects.toThrow('no longer exists');
  });
  test('editing the deload week from there on leaves the sets of normal weeks alone', async () => {
    await edit(3, (d) => ({ rows: d!.rows.map((r) => ({ ...r, sets: 1, rest: 30 })) }), 'onward');
    expect(await plan(3)).toEqual(['barbell-bench-press 1x6-8', 'dumbbell-lateral-raise 1x12-15']);
    expect(await plan(4)).toEqual(['barbell-bench-press 4x6-8', 'dumbbell-lateral-raise 4x12-15']);
    expect((await readDay(await dayId(4)))!.rows[0]!.rest).toBe(30);
  });
});

describe('programs', () => {
  test('a new one starts empty, is not in use yet, and says what is missing', async () => {
    const id = await createProgram({ name: 'My plan', weeks: 6, days: 3, deloadWeeks: [5] });
    expect(await db.programs.get(id)).toMatchObject({ name: 'My plan', weeks: 6, repeating: false, deloadWeeks: [5], currentWeek: 1, active: 0 });
    expect(await labels(6, id)).toEqual(['Day 1', 'Day 2', 'Day 3']);
    expect((await db.programs.get(program))!.active).toBe(1);
    expect(await whyNotReady(id)).toBe('Day 1 has no exercises yet.');
    for (const order of [0, 1, 2]) await saveDay({ dayId: await dayId(1, order, id), label: `Day ${order + 1}`, rows: [newRow('lib-barbell-back-squat')], scope: 'onward' });
    expect(await whyNotReady(id)).toBeNull();
    expect([await plan(4, 2, id), await plan(5, 2, id)]).toEqual([['barbell-back-squat 3x8-12'], ['barbell-back-squat 2x8-12']]);
    await activateProgram(id);
    expect(await w.startSession({ dayId: await dayId(1, 0, id), week: 1, lowEnergy: false })).toBeTruthy();
  });
  test('an unfinished one cannot come into use by a side door', async () => {
    const id = await createProgram({ name: 'Draft', weeks: 2, days: 1, deloadWeeks: [] });
    await expect(activateProgram(id)).rejects.toThrow('Day 1 has no exercises yet.');
    await expect(restartProgram(id)).rejects.toThrow('Day 1 has no exercises yet.');
    expect((await db.programs.get(program))!.active).toBe(1);
    await deleteProgram(program);
    expect((await db.programs.get(id))!.active).toBe(0);
  });
  test('without a number of weeks it repeats', async () => {
    const id = await createProgram({ name: 'Forever', weeks: 0, days: 2, deloadWeeks: [] });
    expect(await db.programs.get(id)).toMatchObject({ weeks: 0, repeating: true });
    expect(await daysOf(id)).toHaveLength(2);
  });
  test('a copy has the same plan and rows of its own', async () => {
    const id = await copyProgram(program, 'Plan, take two');
    const [a, b] = [await exportProgram(program), await exportProgram(id)];
    expect(b).toEqual({ ...a, name: 'Plan, take two' });
    expect(await db.programs.get(id)).toMatchObject({ active: 0, currentWeek: 1 });
    await saveDay({ dayId: await dayId(1, 0, id), label: 'Changed', rows: [newRow('lib-dip')], scope: 'onward' });
    expect(await exportProgram(program)).toEqual(a);
  });
  test('more weeks copy the last normal week, fewer cut from the end but never the current one', async () => {
    await setWeeks(program, 6);
    expect(await db.programs.get(program)).toMatchObject({ weeks: 6, deloadWeeks: [3] });
    expect(await plan(6)).toEqual(await plan(4));
    await db.programs.update(program, { currentWeek: 2 });
    await setWeeks(program, 2);
    expect(await db.programs.get(program)).toMatchObject({ weeks: 2, deloadWeeks: [] });
    expect((await daysOf()).map((d) => d.week)).toEqual([1, 1, 2, 2]);
    expect(await db.plannedExercises.where({ programId: program }).count()).toBe(6);
    await expect(setWeeks(program, 1)).rejects.toThrow('week 2');
    await setWeeks(program, 3);
    expect(await plan(3)).toEqual(await plan(2));
  });
  test('a repeating one can get an end, and lose it again', async () => {
    const id = await createProgram({ name: 'Forever', weeks: 0, days: 1, deloadWeeks: [] });
    await db.programs.update(id, { currentWeek: 3 });
    await setWeeks(id, 8);
    expect(await db.programs.get(id)).toMatchObject({ weeks: 8, repeating: true });
    await setWeeks(id, 0);
    expect((await db.programs.get(id))!.weeks).toBe(0);
    expect(await daysOf(id)).toHaveLength(1);
    await expect(setWeeks(program, 0)).rejects.toThrow('at least one week');
  });
  test('repeating for ever keeps the deload weeks', async () => {
    const id = await createProgram({ name: 'R', weeks: 0, days: 1, deloadWeeks: [] });
    await db.programs.update(id, { weeks: 8, deloadWeeks: [4, 8] });
    await setWeeks(id, 0);
    expect((await db.programs.get(id))!.deloadWeeks).toEqual([4, 8]);
  });
  test('shortening only ever removes, also when the file skipped week numbers', async () => {
    const id = await saveProgram(parseSheets([{ name: 's', rows: [HEAD, ...week(1), ...week(2), ...week(6)] }], 'Gaps'), { resolutions: new Map(), startDate: '2026-12-21' });
    await setWeeks(id, 5);
    expect([...new Set((await daysOf(id)).map((d) => d.week))]).toEqual([1, 2]);
    expect((await db.programs.get(id))!.weeks).toBe(2);
    await setWeeks(id, 3);
    expect(await plan(3, 0, id)).toEqual(await plan(2, 0, id));
  });
});
