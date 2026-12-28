import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { buildBackup, parseBackup, restoreBackup, type Backup } from '../src/db/backup';
import { db } from '../src/db/db';
import { ensureSeeded } from '../src/db/setup';
import { readProgram } from '../src/import/read';
import { saveProgram } from '../src/import/save';
import * as w from '../src/workout/session';

type Row = Record<string, unknown>;
const T = new Date(2026, 11, 21, 17, 30).getTime();
let good = '';

/** A backup with at least one row in every table: one finished workout, one still open. */
beforeAll(async () => {
  await db.delete(); await db.open(); await ensureSeeded();
  await saveProgram(await readProgram('push-pull-legs.json', new Uint8Array(readFileSync('samples/push-pull-legs.json')).buffer), { resolutions: new Map(), startDate: '2026-12-21' });
  const days = (await db.programDays.toArray()).sort((a, b) => a.order - b.order);
  const first = await w.startSession({ dayId: days[0]!.id, week: 1, lowEnergy: false, now: T });
  for (const s of await db.sets.where({ sessionId: first }).toArray()) await w.logSet(s.id, { weight: 100, reps: 8 }, T + 60_000);
  await w.finishSession(first, T + 3_600_000);
  await w.startSession({ dayId: days[1]!.id, week: 1, lowEnergy: false, now: T + 86_400_000 });
  await db.bodyweight.add({ id: 'bw', date: '2026-12-21', weight: 172.4 });
  good = JSON.stringify(await buildBackup(T));
});

const changed = (change: (b: Backup) => void): string => {
  const b = JSON.parse(good) as Backup;
  change(b);
  return JSON.stringify(b);
};
const row = (b: Backup, table: string) => b.data[table]!.at(-1) as Row;

/** What every version of the app has always saved. Anything newer is in the next list. */
const ALWAYS: Record<string, string[]> = {
  exercises: ['id', 'name', 'key', 'primary', 'secondary', 'equipment', 'increment', 'notes', 'custom'],
  programs: ['id', 'name', 'weeks', 'repeating', 'startDate', 'deloadWeeks', 'currentWeek', 'active', 'createdAt', 'runStartedAt'],
  programDays: ['id', 'programId', 'week', 'label', 'order'],
  plannedExercises: ['id', 'programId', 'dayId', 'order', 'exerciseId', 'sets', 'repMin', 'repMax', 'amrap', 'rest', 'superset', 'dropSet', 'optional', 'notes'],
  sessions: ['id', 'date', 'programId', 'programName', 'dayId', 'dayLabel', 'week', 'startedAt', 'endedAt', 'status', 'lowEnergy', 'deload', 'timer'],
  entries: ['id', 'sessionId', 'order', 'exerciseId', 'swappedFrom', 'repMin', 'repMax', 'amrap', 'rest', 'superset', 'dropSet', 'optional', 'notes', 'skipped', 'warmups', 'plannedSets', 'rec', 'previous', 'rirDone'],
  sets: ['id', 'sessionId', 'entryId', 'exerciseId', 'order', 'setNumber', 'type', 'parentId', 'weight', 'reps', 'targetReps', 'rir', 'at'],
  bodyweight: ['id', 'date', 'weight'],
};
const LATER: [string, string][] = [
  ['exercises', 'aliases'], ['exercises', 'barWeight'], ['exercises', 'steady'], ['exercises', 'rankScale'], ['sessions', 'run'],
  ['settings', 'library'], ['settings', 'sex'], ['settings', 'bodyweightExponent'], ['settings', 'referenceBodyweight'],
];

describe('a damaged backup is refused', () => {
  test('a good one is not', () => {
    expect(() => parseBackup(good)).not.toThrow();
  });
  test.each(Object.entries(ALWAYS))('%s: every field is needed, and of the right kind', (table, fields) => {
    expect((JSON.parse(good) as Backup).data[table]!.length).toBeGreaterThan(0);
    for (const field of fields) {
      expect(() => parseBackup(changed((b) => { delete row(b, table)[field]; })), `${field} missing`).toThrow(/damaged/);
      expect(() => parseBackup(changed((b) => { row(b, table)[field] = { odd: 1 }; })), `${field} wrong`).toThrow(/damaged/);
    }
  });
  test.each(LATER)('%s without %s is an older backup, not a damaged one', (table, field) => {
    expect(() => parseBackup(changed((b) => { for (const r of b.data[table] as Row[]) delete r[field]; }))).not.toThrow();
    expect(() => parseBackup(changed((b) => { row(b, table)[field] = { odd: 1 }; })), `${field} wrong`).toThrow(/damaged/);
  });
  test.each(['exercises', 'programs', 'programDays', 'plannedExercises', 'sessions', 'entries', 'sets', 'bodyweight', 'settings'])('the whole %s list is missing', (table) => {
    expect(() => parseBackup(changed((b) => { delete b.data[table]; }))).toThrow(/damaged/);
  });
  test('ranks may be missing or odd, because they are worked out again', () => {
    expect(() => parseBackup(changed((b) => { delete b.data.ranks; }))).not.toThrow();
    expect(() => parseBackup(changed((b) => { b.data.ranks = [{ id: 'overall' }]; }))).not.toThrow();
  });
  test('every other table has rules, so a new one cannot be forgotten', () => {
    const tables = db.tables.map((t) => t.name).filter((n) => n !== 'photos' && n !== 'ranks');
    for (const table of tables) {
      expect(() => parseBackup(changed((b) => { b.data[table] = [{ id: 'app' }, { id: 'x', plates: 1 }]; })), table).toThrow(/damaged/);
    }
  });
  test.each<[string, (b: Backup) => void]>([
    ['a date that is not one', (b) => { row(b, 'sessions').date = '2026-13-45'; }],
    ['a date in words', (b) => { row(b, 'bodyweight').date = 'yesterday'; }],
    ['no export date', (b) => { delete (b as Partial<Backup>).exportedAt; }],
    ['a muscle that does not exist', (b) => { row(b, 'exercises').primary = 'wings'; }],
    ['a recommendation without targets', (b) => { delete (row(b, 'entries').rec as Row).targets; }],
    ['an earlier set without reps', (b) => { row(b, 'entries').previous = [{ weight: 5 }]; }],
    ['a timer without an end', (b) => { row(b, 'sessions').timer = { startedAt: 1, setId: 'x' }; }],
    ['settings with no steps for machines', (b) => { delete (row(b, 'settings').increments as Row).machine; }],
    ['settings with no plates', (b) => { row(b, 'settings').plates = null; }],
    ['no settings row', (b) => { b.data.settings = []; }],
    ['an empty row', (b) => { b.data.sets!.push(null); }],
  ])('%s', (_, change) => {
    expect(() => parseBackup(changed(change))).toThrow(/damaged/);
  });
  test('the message says where, and that nothing was used', () => {
    const count = (JSON.parse(good) as Backup).data.sets!.length;
    expect(() => parseBackup(changed((b) => { delete (b.data.sets![2] as Row).order; })))
      .toThrow(`This backup is damaged and was not used. Set 3 of ${count} has no usable “order”.`);
  });
});

test('if the corrections after a restore fail, the old data is still there', async () => {
  await db.delete(); await db.open(); await ensureSeeded();
  await db.bodyweight.add({ id: 'mine', date: '2026-12-25', weight: 170 });
  // Without this field the data is from an older version, so built-in exercises get corrected.
  const backup = parseBackup(changed((b) => { delete row(b, 'settings').library; }));
  const broken = () => { throw new Error('correction failed'); };
  db.exercises.hook('updating', broken);
  try {
    await expect(restoreBackup(backup)).rejects.toThrow('correction failed');
  } finally {
    db.exercises.hook('updating').unsubscribe(broken);
  }
  expect((await db.bodyweight.toArray()).map((r) => r.id)).toEqual(['mine']);
});
