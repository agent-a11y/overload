import { beforeEach, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { activateProgram, deleteProgram, restartProgram } from '../src/db/programs';
import { ensureSeeded } from '../src/db/setup';
import { programName, parseSheets } from '../src/import/spreadsheet';
import { saveProgram } from '../src/import/save';
import { aSession } from './rows';

const make = (name: string) => saveProgram(
  parseSheets([{ name: 's', rows: [['Week', 'Day', 'Exercise', 'Sets', 'Reps'], [1, 'D1', 'Squat', 3, 5], [2, 'D1', 'Squat', 3, 5]] }], name),
  { resolutions: new Map(), startDate: '2026-12-21' },
);
let a = ''; let b = '';
beforeEach(async () => { await db.delete(); await db.open(); await ensureSeeded(); a = await make('A.csv'); b = await make('B.csv'); });
const active = async () => (await db.programs.where('active').equals(1).toArray()).map((p) => p.id);

test('exactly one program is active', async () => {
  expect(await active()).toEqual([b]);
  await activateProgram(a);
  expect(await active()).toEqual([a]);
});
test('deleting a program removes its plan, keeps its workouts and activates another', async () => {
  await db.sessions.add(aSession({ id: 's', programId: b, date: '2026-12-21' }));
  await deleteProgram(b);
  expect(await active()).toEqual([a]);
  expect(await db.plannedExercises.where({ programId: b }).count()).toBe(0);
  expect(await db.plannedExercises.where({ programId: a }).count()).toBe(2);
  expect(await db.sessions.count()).toBe(1);
});
test('restarting goes back to week 1 and starts a new run', async () => {
  await db.programs.update(b, { currentWeek: 2, runStartedAt: 5 });
  await restartProgram(b);
  const p = (await db.programs.get(b))!;
  expect(p.currentWeek).toBe(1);
  expect(p.runStartedAt).toBeGreaterThan(5);
});
test('file names become readable program names', () => {
  expect(programName('four-day-16-weeks.xlsx')).toBe('Four day 16 weeks');
  expect(programName('My Plan - v2.csv')).toBe('My Plan - v2');
  expect(programName('.csv')).toBe('My program');
});
