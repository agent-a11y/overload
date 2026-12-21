import { describe, expect, test } from 'vitest';
import { parseSheets, readCsv, readXlsx } from '../src/import/spreadsheet';
import { ImportError, type Cell } from '../src/import/types';
import writeXlsx from 'write-excel-file/node';

const HEAD = ['Day', 'Exercise', 'Sets', 'Reps', 'Rest (seconds)', 'Superset', 'Notes'];
const D1 = 'Day 1 - Chest & Back (Strength)';
const row = (day: Cell, ex: Cell, sets: Cell = 3, reps: Cell = '8-12', rest: Cell = 90, ss: Cell = null, notes: Cell = null): Cell[] => [day, ex, sets, reps, rest, ss, notes];
const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe('one tab per week', () => {
  const tabs = Array.from({ length: 16 }, (_, i) => ({
    name: `Week ${i + 1}`,
    rows: [HEAD, row(D1, 'Bench Press', 4, '6-8', 150, 'SS1', i === 7 ? 'DELOAD - go light' : null), row(D1, 'Barbell Row', 4, '6–8', 150, 'SS1'), row('Day 2 - Legs', 'Squat', 3, 'AMRAP')],
  }));
  test('reads all 16 tabs as 16 weeks', () => {
    const p = parseSheets(tabs, 'My Program.xlsx');
    expect(p).toMatchObject({ name: 'My Program', repeating: false, weekCount: 16, errors: [] });
    expect(p.weeks.map((w) => w.week)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(p.weeks[0]!.days.map((d) => d.label)).toEqual([D1, 'Day 2 - Legs']);
    expect(p.weeks[0]!.days[0]!.exercises[0]).toEqual({
      name: 'Bench Press', sets: 4, repMin: 6, repMax: 8, amrap: false, rest: 150, superset: 'SS1', dropSet: false, optional: false, notes: '',
    });
  });
  test('only the week whose notes say DELOAD is a deload week', () => {
    expect(parseSheets(tabs, 'x').weeks.filter((w) => w.deload).map((w) => w.week)).toEqual([8]);
  });
  test('uses the number in the tab name, not the tab position', () => {
    const p = parseSheets([tabs[2]!, tabs[0]!, tabs[1]!], 'x');
    expect(p.weeks.map((w) => w.week)).toEqual([1, 2, 3]);
  });
  test('falls back to tab order when names have no numbers', () => {
    const p = parseSheets([{ ...tabs[0]!, name: 'Intro' }, { ...tabs[1]!, name: 'Build' }], 'x');
    expect(p.weeks.map((w) => w.week)).toEqual([1, 2]);
  });
  test('skips a tab that is not a workout table, and says so', () => {
    const p = parseSheets([{ name: 'Read me', rows: [['Welcome to the program']] }, ...tabs], 'x');
    expect(p.weekCount).toBe(16);
    expect(p.warnings).toEqual([expect.objectContaining({ where: 'Tab “Read me”' })]);
  });
});

describe('one sheet with a Week column', () => {
  test('groups rows by week', () => {
    const rows: Cell[][] = [['Week', ...HEAD], [1, ...row(D1, 'Bench Press')], [2, ...row(D1, 'Bench Press')], [2, ...row('Day 2 - Legs', 'Squat', 3, 5, 90, null, 'deload')]];
    const p = parseSheets([{ name: 'Sheet1', rows }], 'x.csv');
    expect(p).toMatchObject({ repeating: false, weekCount: 2 });
    expect(p.weeks.map((w) => [w.week, w.deload, w.days.length])).toEqual([[1, false, 1], [2, true, 2]]);
  });
  test('columns match in any case and any order', () => {
    const p = parseSheets([{ name: 's', rows: [['REPS', 'exercise', 'DAY', 'sEtS', 'WEEK'], ['5', 'Squat', 'Day 1', 3, 'Week 1']] }], 'x');
    expect(p.weeks[0]!.days[0]!.exercises[0]).toMatchObject({ name: 'Squat', sets: 3, repMin: 5, rest: null, superset: null });
  });
});

describe('no week information', () => {
  test('one repeating week', () => {
    const p = parseSheets([{ name: 'Sheet1', rows: [HEAD, row(D1, 'Bench Press')] }], 'x.csv');
    expect(p).toMatchObject({ repeating: true, weekCount: 0 });
    expect(p.weeks).toHaveLength(1);
  });
});

describe('awkward files', () => {
  test('merged day cells carry down, and blank rows are ignored', () => {
    const p = parseSheets([{ name: 's', rows: [HEAD, row(D1, 'Bench Press'), row(null, 'Barbell Row'), [], row('Day 2', 'Squat'), row('', 'Leg Press')] }], 'x');
    expect(p.weeks[0]!.days.map((d) => d.exercises.length)).toEqual([2, 2]);
    expect(p.errors).toEqual([]);
  });
  test('finds the header under a title row', () => {
    const p = parseSheets([{ name: 's', rows: [['My 16 week plan'], [], HEAD, row(D1, 'Bench Press')] }], 'x');
    expect(p.weeks[0]!.days[0]!.exercises).toHaveLength(1);
  });
  test('a bad row is reported with its spreadsheet row number and reason, and the rest still import', () => {
    const p = parseSheets([{ name: 'Week 1', rows: [HEAD, row(D1, 'Bench Press'), row(D1, 'Plank', 3, '30 sec'), row(D1, null, 3, 8), row(D1, 'Squat', null)] }, { name: 'Week 2', rows: [HEAD, row(D1, 'Squat')] }], 'x');
    expect(p.weeks[0]!.days[0]!.exercises.map((e) => e.name)).toEqual(['Bench Press']);
    expect(p.errors.map((e) => e.where)).toEqual(['Week 1, row 3', 'Week 1, row 4', 'Week 1, row 5']);
    expect(p.errors[0]).toMatchObject({ text: expect.stringContaining('Plank'), reason: expect.stringMatching(/time/i) });
    expect(p.errors[1]!.reason).toMatch(/exercise/i);
    expect(p.errors[2]!.reason).toMatch(/sets/i);
  });
  test('a rest-day row is not an error', () => {
    const p = parseSheets([{ name: 's', rows: [HEAD, row(D1, 'Bench Press'), row('Day 2', 'Rest', null, null, null)] }], 'x');
    expect(p.errors).toEqual([]);
    expect(p.weeks[0]!.days).toHaveLength(1);
  });
  test('superset rows with the same tag become neighbours, on their own day only', () => {
    const p = parseSheets([{ name: 's', rows: [HEAD, row(D1, 'Bench Press', 3, 8, 90, 'SS1'), row(D1, 'Squat'), row(D1, 'Barbell Row', 3, 8, 90, 'ss1 '), row('Day 2', 'Leg Press', 3, 8, 90, 'SS1'), row('Day 2', 'Leg Curl', 3, 8, 90, 'SS1')] }], 'x');
    expect(p.weeks[0]!.days[0]!.exercises.map((e) => [e.name, e.superset])).toEqual([['Bench Press', 'SS1'], ['Barbell Row', 'SS1'], ['Squat', null]]);
    expect(p.weeks[0]!.days[1]!.exercises.map((e) => e.superset)).toEqual(['SS1', 'SS1']);
  });
  test('reads drop sets and optional exercises from the notes', () => {
    const p = parseSheets([{ name: 's', rows: [HEAD, row(D1, 'Bench Press', 3, 8, 90, null, 'Last set is a drop set'), row(D1, 'Squat', 3, 8, 90, null, 'Optional'), row(D1, 'Leg Press', 3, 8, 90, null, 'no drop set today')] }], 'x');
    expect(p.weeks[0]!.days[0]!.exercises.map((e) => [e.dropSet, e.optional])).toEqual([[true, false], [false, true], [false, false]]);
  });
  test('a file with no usable table says what is missing', () => {
    expect(() => parseSheets([{ name: 's', rows: [['Name', 'Phone'], ['a', 'b']] }], 'x')).toThrow(ImportError);
    expect(() => parseSheets([{ name: 's', rows: [['Exercise', 'Sets'], ['Squat', 3]] }], 'x')).toThrow(/Reps/);
    expect(() => parseSheets([], 'x')).toThrow(ImportError);
  });
});

describe('real bytes', () => {
  test('CSV with quotes, a BOM and an en dash', () => {
    const sheet = readCsv(bytes('﻿Day,Exercise,Sets,Reps\n"Day 1 - Push, heavy",Bench Press,3,8–12\n'), 'a.csv');
    expect(parseSheets([sheet], 'a.csv').weeks[0]!.days[0]).toMatchObject({ label: 'Day 1 - Push, heavy', exercises: [{ repMin: 8, repMax: 12 }] });
  });
  test('CSV saved by Excel on Windows, where the en dash is byte 0x96', () => {
    const buf = new Uint8Array([...new TextEncoder().encode('Day,Exercise,Sets,Reps\nDay 1,Squat,3,8'), 0x96, ...new TextEncoder().encode('12\n')]);
    expect(parseSheets([readCsv(buf.buffer, 'a.csv')], 'a').weeks[0]!.days[0]!.exercises[0]).toMatchObject({ repMin: 8, repMax: 12 });
  });
  test('CSV with semicolons', () => {
    const sheet = readCsv(bytes('Day;Exercise;Sets;Reps\nDay 1;Squat;3;5\n'), 'a.csv');
    expect(parseSheets([sheet], 'a').weeks[0]!.days[0]!.exercises[0]).toMatchObject({ name: 'Squat', repMin: 5 });
  });
  test('a real .xlsx with two tabs, a merged day cell and a date in the Reps column', async () => {
    const tab = (d: Date) => [
      HEAD.map((value) => ({ value })),
      [{ value: D1, rowSpan: 2 }, { value: 'Bench Press' }, { value: 4 }, { value: d, type: Date, format: 'd-mmm' }, { value: 90 }, null, null],
      [null, { value: 'Barbell Row' }, { value: 4 }, { value: '10' }, { value: 90 }, null, null],
    ];
    const buffer = await writeXlsx([
      { data: tab(new Date(Date.UTC(2026, 7, 12))), sheet: 'Week 1' },
      { data: tab(new Date(Date.UTC(2026, 9, 12))), sheet: 'Week 2' },
    ] as never).toBuffer();
    const p = parseSheets(await readXlsx(new Uint8Array(buffer).buffer), 'x.xlsx');
    expect(p.errors).toEqual([]);
    expect(p.weeks.map((w) => w.days[0]!.exercises.map((e) => [e.repMin, e.repMax]))).toEqual([[[8, 12], [10, 10]], [[10, 12], [10, 10]]]);
  });
});
