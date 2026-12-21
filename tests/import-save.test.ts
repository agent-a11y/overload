import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { ensureSeeded } from '../src/db/setup';
import { exportProgram, parseProgramJson } from '../src/import/json';
import { matchNames, saveProgram, type Resolution } from '../src/import/save';
import { parseSheets } from '../src/import/spreadsheet';
import { ImportError } from '../src/import/types';

beforeEach(async () => { await db.delete(); await db.open(); await ensureSeeded(); });
const lib = () => db.exercises.toArray();
const sheet = (rows: unknown[][]) => parseSheets([{ name: 's', rows: rows as never }], 'Block A.csv');
const HEAD = ['Week', 'Day', 'Exercise', 'Sets', 'Reps', 'Rest', 'Superset', 'Notes'];

const minimal = {
  format: 'overload-program', version: 1, name: 'Mini',
  weeks: [{ week: 1, days: [{ label: 'Day 1 - Push', exercises: [{ name: 'Bench Press', sets: 3, reps: '8-12' }] }] }],
};

describe('matching names', () => {
  test('known names map to the library, unknown names are listed once each', async () => {
    const p = sheet([HEAD, [1, 'D1', 'DB Bench Press', 3, 8], [1, 'D1', 'Zercher Thing', 3, 8], [2, 'D1', 'zercher things', 3, 8]]);
    const { matched, unknown } = matchNames(p, await lib());
    expect(matched.get('DB Bench Press')?.name).toBe('Dumbbell Bench Press');
    expect(unknown.map((u) => u.name)).toEqual(['Zercher Thing']);
  });
});

describe('saving', () => {
  test('stores weeks, days and exercises in order and makes the program active', async () => {
    const first = await saveProgram(sheet([HEAD, [1, 'Old', 'Squat', 3, 5]]), { resolutions: new Map(), startDate: '2026-12-01' });
    const p = sheet([HEAD, [1, 'D1', 'Bench Press', 4, '6-8', 150, 'SS1', 'Pause'], [1, 'D1', 'Barbell Row', 4, 'AMRAP', '', 'SS1'], [2, 'D1', 'Squat', 3, 5, 120, '', 'DELOAD']]);
    const id = await saveProgram(p, { resolutions: new Map(), startDate: '2026-12-21' });
    expect(await db.programs.get(id)).toMatchObject({ name: 'Block A', weeks: 2, repeating: false, deloadWeeks: [2], currentWeek: 1, active: 1, startDate: '2026-12-21' });
    expect((await db.programs.get(first))!.active).toBe(0);
    const [day] = await db.programDays.where({ programId: id, week: 1 }).toArray();
    const planned = await db.plannedExercises.where({ dayId: day!.id }).sortBy('order');
    expect(planned).toMatchObject([
      { exerciseId: 'lib-barbell-bench-press', sets: 4, repMin: 6, repMax: 8, rest: 150, superset: 'SS1', notes: 'Pause' },
      { exerciseId: 'lib-barbell-row', amrap: true, repMin: null, rest: null, superset: 'SS1' },
    ]);
  });
  test('an unknown exercise is created with your answers, and is known the next time', async () => {
    const p = sheet([HEAD, [1, 'D1', 'Zercher Thing', 3, 8]]);
    const key = matchNames(p, await lib()).unknown[0]!.key;
    const resolutions = new Map<string, Resolution>([[key, { kind: 'create', details: { name: 'Zercher Thing', primary: 'quads', secondary: ['abs'], equipment: 'barbell' } }]]);
    await saveProgram(p, { resolutions, startDate: '2026-12-21' });
    expect(await db.exercises.where('key').equals(key).first()).toMatchObject({ name: 'Zercher Thing', primary: 'quads', custom: true });
    expect(matchNames(p, await lib()).unknown).toEqual([]);
  });
  test('an unknown name can be tied to an existing exercise, and the link is remembered', async () => {
    const p = sheet([HEAD, [1, 'D1', 'My Bench Thing', 3, 8]]);
    const key = matchNames(p, await lib()).unknown[0]!.key;
    await saveProgram(p, { resolutions: new Map([[key, { kind: 'existing', exerciseId: 'lib-barbell-bench-press' }]]), startDate: '2026-12-21' });
    expect(matchNames(p, await lib()).matched.get('My Bench Thing')?.id).toBe('lib-barbell-bench-press');
  });
  test('refuses to save while a name is unresolved, and writes nothing', async () => {
    const p = sheet([HEAD, [1, 'D1', 'Zercher Thing', 3, 8]]);
    await expect(saveProgram(p, { resolutions: new Map(), startDate: '2026-12-21' })).rejects.toThrow(/Zercher Thing/);
    expect(await db.programs.count()).toBe(0);
  });
});

describe('program JSON', () => {
  test('reads a minimal program', () => {
    expect(parseProgramJson(JSON.stringify(minimal), 'x.json')).toMatchObject({
      name: 'Mini', repeating: false, weekCount: 1,
      weeks: [{ week: 1, deload: false, days: [{ label: 'Day 1 - Push', exercises: [{ name: 'Bench Press', sets: 3, repMin: 8, repMax: 12, rest: null, superset: null, dropSet: false }] }] }],
    });
  });
  test('a repeating program uses one week for every week', () => {
    expect(parseProgramJson(JSON.stringify({ ...minimal, repeat: 8 }), 'x')).toMatchObject({ repeating: true, weekCount: 8 });
    expect(parseProgramJson(JSON.stringify({ ...minimal, repeat: true }), 'x')).toMatchObject({ repeating: true, weekCount: 0 });
  });
  test('muscle and equipment in the file mean no question for that exercise', async () => {
    const file = structuredClone(minimal) as any;
    file.weeks[0].days[0].exercises.push({ name: 'Zercher Thing', sets: 3, reps: 5 });
    file.exercises = [{ name: 'Zercher Thing', muscle: 'quads', secondary: ['abs'], equipment: 'barbell' }];
    const p = parseProgramJson(JSON.stringify(file), 'x');
    expect(matchNames(p, await lib()).unknown).toEqual([]);
    await saveProgram(p, { resolutions: new Map(), startDate: '2026-12-21' });
    expect(await db.exercises.filter((e) => e.name === 'Zercher Thing').first()).toMatchObject({ primary: 'quads', secondary: ['abs'] });
  });
  test('a bad exercise is reported with its place in the file, and the rest import', () => {
    const file = structuredClone(minimal) as any;
    file.weeks[0].days[0].exercises.push({ name: 'Squat', sets: 'lots', reps: 5 });
    const p = parseProgramJson(JSON.stringify(file), 'x');
    expect(p.weeks[0]!.days[0]!.exercises).toHaveLength(1);
    expect(p.errors).toEqual([{ where: 'Week 1, Day 1 - Push, exercise 2', text: 'Squat', reason: expect.stringMatching(/lots/) }]);
  });
  test.each([
    ['{oops', /JSON/], ['[]', /overload-program/], [JSON.stringify({ format: 'overload-backup' }), /backup/i],
    [JSON.stringify({ ...minimal, version: 9 }), /version/i], [JSON.stringify({ ...minimal, weeks: [] }), /weeks/i],
  ])('%s is refused with a clear reason', (text, reason) => {
    expect(() => parseProgramJson(text as string, 'x')).toThrow(ImportError);
    expect(() => parseProgramJson(text as string, 'x')).toThrow(reason as RegExp);
  });
  test('export then import gives back the same program', async () => {
    const p = sheet([HEAD, [1, 'D1', 'Bench Press', 4, '6-8', 150, 'SS1', 'last set drop set'], [1, 'D1', 'Barbell Row', 4, 'AMRAP', '', 'SS1'], [1, 'D2', 'Zercher Thing', 3, 5, 90, '', 'Optional'], [2, 'D1', 'Squat', 3, 5, 120, '', 'DELOAD']]);
    const key = matchNames(p, await lib()).unknown[0]!.key;
    const id = await saveProgram(p, { resolutions: new Map([[key, { kind: 'create', details: { name: 'Zercher Thing', primary: 'quads', secondary: [], equipment: 'barbell' } }]]), startDate: '2026-12-21' });
    const again = parseProgramJson(JSON.stringify(await exportProgram(id)), 'x');
    expect(again.errors).toEqual([]);
    expect(again.details.map((d) => d.name)).toEqual(['Zercher Thing']);
    const strip = (w: typeof p.weeks) => w.map((x) => ({ ...x, days: x.days.map((d) => ({ ...d, exercises: d.exercises.map(({ name, ...e }) => e) })) }));
    expect(strip(again.weeks)).toEqual(strip(p.weeks));
    expect(again.weeks[0]!.days[0]!.exercises.map((e) => e.name)).toEqual(['Barbell Bench Press', 'Barbell Row']);
  });
  test('the example in docs/program-format.md is valid', () => {
    const doc = readFileSync('docs/program-format.md', 'utf8');
    const example = doc.match(/```json\n([\s\S]+?)\n```/)![1]!;
    const p = parseProgramJson(example, 'doc.json');
    expect(p.errors).toEqual([]);
    expect(p.weeks.length).toBeGreaterThan(0);
  });
});
