import { db } from '../db/db';
import { getSettings } from '../db/setup';
import type { Exercise, Session, SessionEntry, SetLog, Settings } from '../db/types';
import { ADDED_EXERCISE, DROPS } from '../engine/config';
import { snap } from '../engine/loads';
import { afterFinish, followingWeek } from '../engine/program';
import { lowEnergyPlan } from '../engine/lowEnergy';
import { recommend } from '../engine/progression';
import { needsWarmup, warmupSets } from '../engine/warmup';
import { localDate } from '../lib/dates';
import { newId } from '../lib/id';
import { fromDisplay, toDisplay } from '../lib/units';
import { blocks, restAfter } from './flow';
import { gridFor, loadPerformances } from './history';

const tables = [db.sessions, db.entries, db.sets, db.exercises, db.settings, db.programs, db.programDays, db.plannedExercises];
const write = <T>(fn: () => Promise<T>): Promise<T> => db.transaction('rw', tables, fn);

export type Plan = Pick<SessionEntry, 'exerciseId' | 'repMin' | 'repMax' | 'amrap' | 'rest' | 'superset' | 'dropSet' | 'optional' | 'notes'> & { sets: number };
type Mode = Pick<Session, 'deload' | 'lowEnergy'>;

export const activeSession = () => db.sessions.where('status').equals('active').first();

const entrySets = (entryId: string) => db.sets.where({ entryId }).sortBy('order');

async function getExercise(id: string): Promise<Exercise> {
  const exercise = await db.exercises.get(id);
  if (!exercise) throw new Error('That exercise no longer exists.');
  return exercise;
}

/* ---------- building ---------- */

/** One exercise of a session with its recommendation and a row for every set. */
export async function buildEntry(plan: Plan, mode: Mode, at: { sessionId: string; order: number }, settings: Settings): Promise<{ entry: SessionEntry; sets: SetLog[] }> {
  const exercise = await getExercise(plan.exerciseId);
  const { basis, ...rec } = recommend({
    equipment: exercise.equipment, grid: gridFor(exercise, settings), history: await loadPerformances(exercise.id, settings),
    repMin: plan.repMin, repMax: plan.repMax, amrap: plan.amrap, sets: plan.sets, steady: exercise.steady ?? false,
    deload: mode.deload, lowEnergy: mode.lowEnergy,
  });
  const toDb = (w: number | null) => (w == null ? null : fromDisplay(w, settings.units));
  const { sets: count, ...rest } = plan;
  const entry: SessionEntry = {
    id: newId(), ...at, ...rest, swappedFrom: null, skipped: false, rirDone: false, plannedSets: count,
    warmups: !exercise.steady && needsWarmup(at.order, plan.repMax),
    rec: { ...rec, weight: toDb(rec.weight), suggestLoad: toDb(rec.suggestLoad) },
    previous: basis?.sets.map((s) => ({ weight: toDb(s.weight)!, reps: s.reps })) ?? [],
  };
  const sets = Array.from({ length: count }, (_, i) => blankSet(entry, 'working', { weight: entry.rec.weight, targetReps: rec.targets[i] ?? null, setNumber: i + 1 }));
  const drops = plan.dropSet && sets.length ? dropsFor(entry, sets.at(-1)!, exercise, settings) : [];
  return { entry, sets: arrange([...warmupsFor(entry, entry.rec.weight, exercise, settings), ...sets, ...drops]) };
}

function warmupsFor(entry: SessionEntry, weight: number | null, exercise: Exercise, settings: Settings): SetLog[] {
  if (!entry.warmups || weight == null) return [];
  return warmupSets(toDisplay(weight, settings.units), gridFor(exercise, settings))
    .map((s) => blankSet(entry, 'warmup', { weight: fromDisplay(s.weight, settings.units), targetReps: s.reps }));
}

function blankSet(entry: Pick<SessionEntry, 'id' | 'sessionId' | 'exerciseId'>, type: SetLog['type'], values: Partial<SetLog>): SetLog {
  return {
    id: newId(), sessionId: entry.sessionId, entryId: entry.id, exerciseId: entry.exerciseId,
    order: 0, setNumber: 0, type, parentId: null, weight: null, targetReps: null, rir: null, at: null,
    ...values, reps: values.reps ?? values.targetReps ?? null,
  };
}

function dropWeight(weight: number | null, step: number, exercise: Exercise, settings: Settings): number | null {
  if (weight == null) return null;
  const grid = gridFor(exercise, settings);
  return fromDisplay(snap(toDisplay(weight, settings.units) * DROPS.share ** step, grid), settings.units);
}

function dropsFor(entry: SessionEntry, parent: SetLog, exercise: Exercise, settings: Settings): SetLog[] {
  return Array.from({ length: DROPS.count }, (_, i) => blankSet(entry, 'drop', {
    parentId: parent.id, targetReps: entry.repMin, reps: entry.repMin, weight: dropWeight(parent.weight, i + 1, exercise, settings),
  }));
}

/** Puts rows in training order and numbers them. Drops share the number of the set they follow. */
function arrange(sets: SetLog[]): SetLog[] {
  const warmups = sets.filter((s) => s.type === 'warmup').map((s, i) => ({ ...s, setNumber: i + 1 }));
  const working = sets.filter((s) => s.type === 'working').flatMap((s, i) => [
    { ...s, setNumber: i + 1 },
    ...sets.filter((d) => d.parentId === s.id).map((d) => ({ ...d, setNumber: i + 1 })),
  ]);
  return [...warmups, ...working].map((s, order) => ({ ...s, order }));
}

/** Saves an entry's rows after one was added or removed. */
async function saveRows(entryId: string, sets: SetLog[]): Promise<void> {
  const rows = arrange(sets);
  const keep = new Set(rows.map((s) => s.id));
  await db.sets.bulkDelete((await entrySets(entryId)).filter((s) => !keep.has(s.id)).map((s) => s.id));
  await db.sets.bulkPut(rows);
  await db.entries.update(entryId, { plannedSets: rows.filter((s) => s.type === 'working').length });
}

async function plansForDay(dayId: string, lowEnergy: boolean, settings: Settings): Promise<Plan[]> {
  const planned = await db.plannedExercises.where({ dayId }).sortBy('order');
  const plans = planned.map((p) => ({
    exerciseId: p.exerciseId, sets: p.sets, repMin: p.repMin, repMax: p.repMax, amrap: p.amrap,
    rest: p.rest ?? settings.defaultRest, superset: p.superset, dropSet: p.dropSet, optional: p.optional, notes: p.notes,
  }));
  return lowEnergy ? lowEnergyPlan(plans) : plans;
}

/** What a day would look like if it started now. Saves nothing. */
export async function previewDay(dayId: string, mode: Mode): Promise<{ entry: SessionEntry; sets: SetLog[] }[]> {
  const settings = await getSettings();
  const plans = await plansForDay(dayId, mode.lowEnergy, settings);
  return Promise.all(plans.map((plan, order) => buildEntry(plan, mode, { sessionId: 'preview', order }, settings)));
}

export async function startSession({ dayId, week, lowEnergy, now = Date.now() }: { dayId: string; week: number; lowEnergy: boolean; now?: number }): Promise<string> {
  return write(async () => {
    const open = await activeSession();
    if (open) return open.id;
    const day = await db.programDays.get(dayId);
    const program = day && (await db.programs.get(day.programId));
    if (!day || !program) throw new Error('That workout is no longer in the program.');
    const settings = await getSettings();
    const session: Session = {
      id: newId(), date: localDate(new Date(now)), programId: program.id, programName: program.name, dayId, dayLabel: day.label, week,
      startedAt: now, endedAt: null, status: 'active', lowEnergy, deload: program.deloadWeeks.includes(week), timer: null,
      run: program.runStartedAt,
    };
    await db.sessions.add(session);
    const plans = await plansForDay(dayId, lowEnergy, settings);
    for (const [order, plan] of plans.entries()) {
      const { entry, sets } = await buildEntry(plan, session, { sessionId: session.id, order }, settings);
      await db.entries.add(entry);
      await db.sets.bulkAdd(sets);
    }
    return session.id;
  });
}

/* ---------- logging ---------- */

interface Values { weight: number | null; reps: number | null }

/** Changes a row. A new weight also moves the later rows that still had the old one, unless it is for this row alone. */
async function applyValues(set: SetLog, { weight, reps }: Values, alone = false): Promise<void> {
  await db.sets.update(set.id, { weight, reps });
  if (set.type !== 'working' || weight === set.weight) return;
  const settings = await getSettings();
  const exercise = await getExercise(set.exerciseId);
  const all = await entrySets(set.entryId);
  const changed = new Set([set.id]);
  if (!alone) for (const s of all) {
    if (s.type === 'working' && s.at == null && s.order > set.order && (s.weight == null || s.weight === set.weight)) {
      changed.add(s.id);
      await db.sets.update(s.id, { weight });
    }
  }
  for (const parent of changed) {
    const drops = all.filter((s) => s.parentId === parent);
    for (const [i, d] of drops.entries()) if (d.at == null) await db.sets.update(d.id, { weight: dropWeight(weight, i + 1, exercise, settings) });
  }
}

export async function editSet(setId: string, values: Values): Promise<void> {
  await write(async () => {
    const set = await db.sets.get(setId);
    if (!set) return;
    await applyValues(set, values);
    if (set.type === 'working' && set.setNumber === 1 && set.at == null && values.weight !== set.weight) await refreshWarmups(set.entryId, values.weight);
  });
}

/** Another weight for one set. The ones after it stay as planned, so a go at a rank does not turn the rest into misses. */
export async function trySet(setId: string, values: Values): Promise<void> {
  await write(async () => {
    const set = await db.sets.get(setId);
    if (set?.at === null) await applyValues(set, values, true);
  });
}

/** Warm-ups follow the first working weight until one of them is logged. */
async function refreshWarmups(entryId: string, weight: number | null): Promise<void> {
  const entry = await db.entries.get(entryId);
  const sets = await entrySets(entryId);
  if (!entry?.warmups || sets.some((s) => s.at != null)) return;
  const fresh = warmupsFor(entry, weight, await getExercise(entry.exerciseId), await getSettings());
  await saveRows(entryId, [...fresh, ...sets.filter((s) => s.type !== 'warmup')]);
}

/** Puts the same numbers in every working set that is not logged yet. */
export async function fillOpenSets(entryId: string, values: Values): Promise<void> {
  await write(async () => {
    for (const s of await entrySets(entryId)) if (s.type === 'working' && s.at == null) await applyValues(s, values);
  });
}

export async function logSet(setId: string, { weight, reps }: Values, now = Date.now()): Promise<void> {
  if (weight == null || weight < 0) throw new Error('Enter a weight first.');
  if (reps == null || reps < 1) throw new Error('Enter the reps first.');
  await write(async () => {
    const set = await db.sets.get(setId);
    if (!set) return;
    await applyValues(set, { weight, reps });
    await db.sets.update(setId, { at: now });
    const entries = await db.entries.where({ sessionId: set.sessionId }).toArray();
    const sets = await db.sets.where({ sessionId: set.sessionId }).toArray();
    const rest = restAfter(entries, sets, { ...set, at: now }, await getSettings());
    await db.sessions.update(set.sessionId, { timer: rest ? { startedAt: now, endsAt: now + rest * 1000, setId } : null });
  });
}

export async function unlogSet(setId: string): Promise<void> {
  await write(async () => {
    const set = await db.sets.get(setId);
    if (!set) return;
    await db.sets.update(setId, { at: null, rir: null });
    if (set.type !== 'warmup') await reopenRir(set.entryId);
    const session = await db.sessions.get(set.sessionId);
    if (session?.timer?.setId === setId) await db.sessions.update(session.id, { timer: null });
  });
}

/** The answer belongs to the last set, so it is asked again when the sets change. */
async function reopenRir(entryId: string): Promise<void> {
  await db.entries.update(entryId, { rirDone: false });
  await db.sets.where({ entryId }).modify({ rir: null });
}

export async function answerRir(entryId: string, rir: number | null): Promise<void> {
  await write(async () => {
    const last = (await entrySets(entryId)).findLast((s) => s.type === 'working');
    if (last && rir != null) await db.sets.update(last.id, { rir });
    await db.entries.update(entryId, { rirDone: true });
  });
}

/* ---------- rest ---------- */

export async function adjustRest(sessionId: string, seconds: number, now = Date.now()): Promise<void> {
  await db.sessions.where({ id: sessionId }).modify((s) => {
    if (!s.timer) return;
    const from = seconds > 0 ? Math.max(s.timer.endsAt, now) : s.timer.endsAt;
    s.timer = { ...s.timer, endsAt: Math.max(now, from + seconds * 1000) };
  });
}

export async function clearRest(sessionId: string): Promise<void> {
  await db.sessions.update(sessionId, { timer: null });
}

/* ---------- changing the workout ---------- */

export async function addSet(entryId: string): Promise<void> {
  await write(async () => {
    const entry = await db.entries.get(entryId);
    if (!entry) return;
    const sets = await entrySets(entryId);
    const last = sets.findLast((s) => s.type === 'working');
    await saveRows(entryId, [...sets, blankSet(entry, 'working', { weight: last?.weight ?? entry.rec.weight, targetReps: last?.targetReps ?? entry.repMin })]);
    await reopenRir(entryId);
  });
}

export async function removeSet(setId: string): Promise<void> {
  await write(async () => {
    const set = await db.sets.get(setId);
    if (set) await saveRows(set.entryId, (await entrySets(set.entryId)).filter((s) => s.id !== setId && s.parentId !== setId));
  });
}

export async function toggleDrop(setId: string): Promise<void> {
  await write(async () => {
    const set = await db.sets.get(setId);
    const entry = set && (await db.entries.get(set.entryId));
    if (!set || !entry) return;
    const sets = await entrySets(set.entryId);
    const has = sets.some((s) => s.parentId === setId);
    await saveRows(set.entryId, has
      ? sets.filter((s) => s.parentId !== setId)
      : [...sets, ...dropsFor(entry, set, await getExercise(set.exerciseId), await getSettings())]);
  });
}

export async function addExercise(sessionId: string, exerciseId: string): Promise<void> {
  await write(async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) return;
    const settings = await getSettings();
    const entries = await db.entries.where({ sessionId }).toArray();
    // Use the rep range you last trained it with.
    const last = (await loadPerformances(exerciseId, settings))[0];
    const range = last ? { repMin: last.repMin, repMax: last.repMax, amrap: last.amrap } : { repMin: ADDED_EXERCISE.repMin, repMax: ADDED_EXERCISE.repMax, amrap: false };
    const { entry, sets } = await buildEntry(
      { exerciseId, sets: ADDED_EXERCISE.sets, ...range, rest: settings.defaultRest, superset: null, dropSet: false, optional: false, notes: '' },
      session, { sessionId, order: Math.max(-1, ...entries.map((e) => e.order)) + 1 }, settings,
    );
    await db.entries.add(entry);
    await db.sets.bulkAdd(sets);
  });
}

/** Moves an exercise up (-1) or down (1). A superset moves as one. */
export async function moveEntry(entryId: string, direction: 1 | -1): Promise<void> {
  await write(async () => {
    const entry = await db.entries.get(entryId);
    if (!entry) return;
    const list = blocks(await db.entries.where({ sessionId: entry.sessionId }).toArray());
    const from = list.findIndex((b) => b.some((e) => e.id === entryId));
    const to = from + direction;
    if (to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to]!, list[from]!];
    await db.entries.bulkPut(list.flat().map((e, order) => ({ ...e, order })));
  });
}

/** Replaces an exercise in this workout only. The program and both histories stay as they are. */
export async function swapEntry(entryId: string, exerciseId: string): Promise<void> {
  await write(async () => {
    const entry = await db.entries.get(entryId);
    const session = entry && (await db.sessions.get(entry.sessionId));
    if (!entry || !session) return;
    const old = await entrySets(entryId);
    if (old.some((s) => s.at != null)) throw new Error('A set is already logged. Skip the rest and add the other exercise instead.');
    const original = entry.swappedFrom ?? entry.exerciseId;
    const { exerciseId: _, repMin, repMax, amrap, rest, superset, dropSet, optional, notes } = entry;
    const built = await buildEntry({ exerciseId, repMin, repMax, amrap, rest, superset, dropSet, optional, notes, sets: entry.plannedSets }, session, { sessionId: session.id, order: entry.order }, await getSettings());
    await db.sets.bulkDelete(old.map((s) => s.id));
    await db.entries.put({ ...built.entry, id: entryId, warmups: entry.warmups, swappedFrom: exerciseId === original ? null : original });
    await db.sets.bulkAdd(built.sets.map((s) => ({ ...s, entryId })));
  });
}

export async function skipEntry(entryId: string, skipped: boolean): Promise<void> {
  await db.entries.update(entryId, { skipped });
}

/* ---------- ending ---------- */

/** Keeps what was logged and drops the rest, then moves the program on if its week is complete. */
export async function finishSession(sessionId: string, now = Date.now()): Promise<void> {
  await write(async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) return;
    await db.sets.where({ sessionId }).filter((s) => s.at == null).delete();
    const kept = new Set((await db.sets.where({ sessionId }).toArray()).map((s) => s.entryId));
    await db.entries.where({ sessionId }).filter((e) => !kept.has(e.id)).delete();
    await db.sessions.update(sessionId, { status: 'done', endedAt: now, timer: null });

    const program = session.programId ? await db.programs.get(session.programId) : undefined;
    if (!program) return;
    const days = await db.programDays.where({ programId: program.id }).toArray();
    const sessions = await db.sessions.where({ programId: program.id }).toArray();
    if (afterFinish(program, days, sessions, { ...session, status: 'done' }) === 'advance') {
      const week = followingWeek(program, days);
      if (week) await db.programs.update(program.id, { currentWeek: week });
    }
  });
}

export async function discardSession(sessionId: string): Promise<void> {
  await write(async () => {
    await db.sets.where({ sessionId }).delete();
    await db.entries.where({ sessionId }).delete();
    await db.sessions.delete(sessionId);
  });
}
