import type {
  BodyweightEntry, Exercise, PlannedExercise, Program, ProgramDay, Session, SessionEntry, SetLog, Settings,
} from './types';
import { EQUIPMENT, MUSCLES } from './types';

type Rule = (v: unknown) => boolean;
type Fields<T> = { [K in keyof T]-?: Rule };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text: Rule = (v) => typeof v === 'string';
const number: Rule = (v) => Number.isFinite(v);
const flag: Rule = (v) => typeof v === 'boolean';
const date: Rule = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
const oneOf = (values: readonly unknown[]): Rule => (v) => values.includes(v);
const listOf = (rule: Rule): Rule => (v) => Array.isArray(v) && v.every(rule);
const orNull = (rule: Rule): Rule => (v) => v === null || rule(v);
/** For fields that older versions did not save. */
const added = (rule: Rule): Rule => (v) => v === undefined || rule(v);
const firstBad = (fields: Record<string, Rule>, row: Record<string, unknown>) => Object.keys(fields).find((k) => !fields[k]!(row[k]));
const shape = (fields: Record<string, Rule>): Rule => (v) => isObject(v) && !firstBad(fields, v);

const exercise: Fields<Exercise> = {
  id: text, name: text, key: text, aliases: added(listOf(text)), primary: oneOf(MUSCLES), secondary: listOf(oneOf(MUSCLES)),
  equipment: oneOf(EQUIPMENT), increment: orNull(number), barWeight: added(orNull(number)), steady: added(flag),
  rankScale: added(orNull(number)), notes: text, custom: flag,
};
const program: Fields<Program> = {
  id: text, name: text, weeks: number, repeating: flag, startDate: date, deloadWeeks: listOf(number), currentWeek: number,
  active: oneOf([0, 1]), createdAt: number, runStartedAt: number,
};
const programDay: Fields<ProgramDay> = { id: text, programId: text, week: number, label: text, order: number };
const plannedExercise: Fields<PlannedExercise> = {
  id: text, programId: text, dayId: text, order: number, exerciseId: text, sets: number, repMin: orNull(number), repMax: orNull(number),
  amrap: flag, rest: orNull(number), superset: orNull(text), dropSet: flag, optional: flag, notes: text,
};
const session: Fields<Session> = {
  id: text, date, programId: orNull(text), programName: text, dayId: orNull(text), dayLabel: text, week: number, startedAt: number,
  endedAt: orNull(number), status: oneOf(['active', 'done']), lowEnergy: flag, deload: flag,
  timer: orNull(shape({ startedAt: number, endsAt: number, setId: text })), run: added(number),
};
const entry: Fields<SessionEntry> = {
  id: text, sessionId: text, order: number, exerciseId: text, swappedFrom: orNull(text), repMin: orNull(number), repMax: orNull(number),
  amrap: flag, rest: number, superset: orNull(text), dropSet: flag, optional: flag, notes: text, skipped: flag, warmups: flag, plannedSets: number,
  // The rule is any text: a later version may know rules that this one does not.
  rec: shape({ rule: text, reason: text, stalled: flag, weight: orNull(number), targets: listOf(orNull(number)), suggestLoad: orNull(number) }),
  previous: listOf(shape({ weight: number, reps: number })), rirDone: flag,
};
const set: Fields<SetLog> = {
  id: text, sessionId: text, entryId: text, exerciseId: text, order: number, setNumber: number, type: oneOf(['warmup', 'working', 'drop']),
  parentId: orNull(text), weight: orNull(number), reps: orNull(number), targetReps: orNull(number), rir: orNull(number), at: orNull(number),
};
const bodyweight: Fields<BodyweightEntry> = { id: text, date, weight: number };
const settings: Fields<Settings> = {
  id: oneOf(['app']), units: oneOf(['lb', 'kg']), barWeight: number, plates: listOf(number), defaultRest: number, warmupRest: number,
  increments: shape(Object.fromEntries(EQUIPMENT.map((e) => [e, number]))),
  volume: shape(Object.fromEntries(MUSCLES.map((m) => [m, added(shape({ min: number, max: number }))]))),
  lastBackupAt: orNull(number), library: added(number), createdAt: number, sex: added(orNull(oneOf(['men', 'women']))),
  bodyweightExponent: added(number), referenceBodyweight: added(orNull(number)),
};

/**
 * What each table must hold for the screens to work. A field added to a type needs a rule here, and
 * `added` around it, because older backups do not have it. Ranks are left out: they are worked out again.
 */
const TABLES: Record<string, { one: string; fields: Record<string, Rule> }> = {
  exercises: { one: 'Exercise', fields: exercise },
  programs: { one: 'Program', fields: program },
  programDays: { one: 'Program day', fields: programDay },
  plannedExercises: { one: 'Planned exercise', fields: plannedExercise },
  sessions: { one: 'Workout', fields: session },
  entries: { one: 'Workout exercise', fields: entry },
  sets: { one: 'Set', fields: set },
  bodyweight: { one: 'Bodyweight entry', fields: bodyweight },
  settings: { one: 'Settings row', fields: settings },
};

/** The first thing wrong with a backup's data, as a sentence, or null when all of it can be used. */
export function findDamage(data: unknown): string | null {
  if (!isObject(data)) return 'It holds no data.';
  for (const [table, { one, fields }] of Object.entries(TABLES)) {
    const rows = data[table];
    if (!Array.isArray(rows)) return `The list “${table}” is missing.`;
    if (table === 'settings' && rows.length !== 1) return 'The settings are missing.';
    for (const [i, row] of rows.entries()) {
      const where = `${one} ${i + 1} of ${rows.length}`;
      if (!isObject(row)) return `${where} is empty.`;
      const bad = firstBad(fields, row);
      if (bad) return `${where} has no usable “${bad}”.`;
    }
  }
  return null;
}
