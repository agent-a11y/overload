import { carryRows, tidyRows, type Row } from '../engine/editDay';
import { localDate } from '../lib/dates';
import { newId } from '../lib/id';
import { db } from './db';
import type { PlannedExercise, Program, ProgramDay } from './types';

/*
 * Changing a program from inside the app. Workouts keep their own copy of the plan they were started
 * from, so nothing here touches one that is finished or open.
 */

/** How far a change goes: this week, or this one and every later one. */
export type Scope = 'week' | 'onward';

const write = <T>(fn: () => Promise<T>): Promise<T> => db.transaction('rw', db.programs, db.programDays, db.plannedExercises, fn);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const daysIn = async (programId: string, week: number) => (await db.programDays.where('[programId+week]').equals([programId, week]).toArray()).sort((a, b) => a.order - b.order);
const rowsOf = async (dayId: string): Promise<Row[]> =>
  (await db.plannedExercises.where({ dayId }).sortBy('order')).map(({ programId: _p, dayId: _d, order: _o, ...row }) => row);

async function find(dayId: string): Promise<{ program: Program; day: ProgramDay }> {
  const day = await db.programDays.get(dayId);
  const program = day && (await db.programs.get(day.programId));
  if (!day || !program) throw new Error('That day is no longer in the program.');
  return { program, day };
}

/** The later weeks a change reaches. A repeating program has one week that stands for all. */
async function laterWeeks(program: Program, week: number, scope: Scope): Promise<number[]> {
  if (scope === 'week' || program.repeating) return [];
  const weeks = (await db.programDays.where({ programId: program.id }).toArray()).map((d) => d.week);
  return [...new Set(weeks)].filter((w) => w > week).sort((a, b) => a - b);
}

/** The same day in another week: the one with the same name, by its turn when a week has it twice. */
function counterpart(day: ProgramDay, own: ProgramDay[], other: ProgramDay[]): ProgramDay | undefined {
  const turn = own.filter((d) => same(d.label, day.label)).findIndex((d) => d.id === day.id);
  return other.filter((d) => same(d.label, day.label))[turn];
}

async function putRows(day: ProgramDay, rows: Row[]): Promise<void> {
  await db.plannedExercises.where({ dayId: day.id }).delete();
  await db.plannedExercises.bulkAdd(rows.map((r, order): PlannedExercise => ({ ...r, programId: day.programId, dayId: day.id, order })));
}

const renumber = (days: ProgramDay[]) => db.programDays.bulkPut(days.map((d, order) => ({ ...d, order })));

function check(label: string, rows: Row[]): void {
  const whole = (n: number | null, from: number, to: number) => n != null && Number.isInteger(n) && n >= from && n <= to;
  if (!label.trim()) throw new Error('Give the day a name.');
  if (!rows.length) throw new Error('A day needs at least one exercise.');
  for (const r of rows) {
    if (!whole(r.sets, 1, 20)) throw new Error('Sets go from 1 to 20.');
    if (!r.amrap && (!whole(r.repMin, 1, 100) || !whole(r.repMax, 1, 100) || r.repMin! > r.repMax!)) throw new Error('Reps go from 1 to 100, lowest first.');
    if (r.rest != null && !whole(r.rest, 0, 1800)) throw new Error('Rest goes up to 1800 seconds.');
  }
}

/** A name twice in one week would make it unclear which day a later change is for. */
async function checkName(program: Program, label: string, weeks: number[], own: number, except: (days: ProgramDay[]) => string | undefined): Promise<void> {
  for (const week of weeks) {
    const days = await daysIn(program.id, week);
    const skip = except(days);
    if (days.some((d) => d.id !== skip && same(d.label, label))) throw new Error(`${week === own ? 'This week' : `Week ${week}`} already has a day called ${label.trim()}.`);
  }
}

async function checkExercises(rows: Row[]): Promise<void> {
  const found = await db.exercises.bulkGet([...new Set(rows.map((r) => r.exerciseId))]);
  if (found.some((e) => !e)) throw new Error('One of these exercises no longer exists. Remove it first.');
}

export interface DayToEdit { program: Program; day: ProgramDay; rows: Row[]; later: number }

export async function readDay(dayId: string): Promise<DayToEdit | null> {
  const day = await db.programDays.get(dayId);
  const program = day && (await db.programs.get(day.programId));
  if (!day || !program) return null;
  const own = await daysIn(program.id, day.week);
  let later = 0;
  for (const week of await laterWeeks(program, day.week, 'onward')) if (counterpart(day, own, await daysIn(program.id, week))) later++;
  return { program, day, rows: await rowsOf(dayId), later };
}

export const NEW_DAY = 'new';
/** A day to fill in. It joins the program when it is saved, not before. */
export async function blankDay(programId: string, week: number): Promise<DayToEdit | null> {
  const program = await db.programs.get(programId);
  if (!program) return null;
  const days = await db.programDays.where({ programId }).toArray();
  const own = days.filter((d) => d.week === week).length;
  const highest = Math.max(own, ...days.map((d) => Number(d.label.match(/^day\s*(\d+)/i)?.[1] ?? 0)));
  return { program, day: { id: NEW_DAY, programId, week, label: `Day ${highest + 1}`, order: own }, rows: [], later: (await laterWeeks(program, week, 'onward')).length };
}

/** Saves a day. Returns how many weeks were changed. */
export async function saveDay({ dayId, label, rows, scope }: { dayId: string; label: string; rows: Row[]; scope: Scope }): Promise<number> {
  check(label, rows);
  await checkExercises(rows);
  return write(async () => {
    const { program, day } = await find(dayId);
    const before = await rowsOf(dayId);
    const after = tidyRows(rows);
    const own = await daysIn(program.id, day.week);
    const weeks = await laterWeeks(program, day.week, scope);
    if (!same(label, day.label)) await checkName(program, label, [day.week, ...weeks], day.week, (days) => (days.some((d) => d.id === dayId) ? dayId : counterpart(day, own, days)?.id));
    let changed = 1;
    for (const week of weeks) {
      const other = counterpart(day, own, await daysIn(program.id, week));
      if (!other) continue;
      await putRows(other, carryRows({ before, after, target: await rowsOf(other.id), deload: program.deloadWeeks.includes(week), fromDeload: program.deloadWeeks.includes(day.week) }));
      if (label.trim() !== day.label) await db.programDays.update(other.id, { label: label.trim() });
      changed++;
    }
    await putRows(day, after);
    await db.programDays.update(dayId, { label: label.trim() });
    return changed;
  });
}

/** Adds a day at the end of the week. Returns how many weeks got it. */
export async function addDay({ programId, week, label, rows, scope }: { programId: string; week: number; label: string; rows: Row[]; scope: Scope }): Promise<number> {
  check(label, rows);
  await checkExercises(rows);
  return write(async () => {
    const program = await db.programs.get(programId);
    if (!program) throw new Error('That program no longer exists.');
    const weeks = [week, ...(await laterWeeks(program, week, scope))];
    await checkName(program, label, weeks, week, () => undefined);
    const after = tidyRows(rows);
    const fromDeload = program.deloadWeeks.includes(week);
    for (const w of weeks) {
      const day: ProgramDay = { id: newId(), programId, week: w, label: label.trim(), order: (await daysIn(programId, w)).length };
      await db.programDays.add(day);
      await putRows(day, w === week ? after : carryRows({ before: [], after, target: [], deload: program.deloadWeeks.includes(w), fromDeload }));
    }
    return weeks.length;
  });
}

export async function moveDay({ dayId, direction, scope }: { dayId: string; direction: 1 | -1; scope: Scope }): Promise<void> {
  await write(async () => {
    const { program, day } = await find(dayId);
    const own = await daysIn(program.id, day.week);
    for (const week of [day.week, ...(await laterWeeks(program, day.week, scope))]) {
      const days = await daysIn(program.id, week);
      const from = days.findIndex((d) => d.id === counterpart(day, own, days)?.id);
      const to = from + direction;
      if (from < 0 || !days[to]) continue;
      [days[from], days[to]] = [days[to]!, days[from]!];
      await renumber(days);
    }
  });
}

/** Takes a day out of the plan. Workouts done on it stay in the history. */
export async function removeDay({ dayId, scope }: { dayId: string; scope: Scope }): Promise<void> {
  await write(async () => {
    const { program, day } = await find(dayId);
    const own = await daysIn(program.id, day.week);
    if (own.length < 2) throw new Error('A week needs a day. Delete the program instead.');
    for (const week of [day.week, ...(await laterWeeks(program, day.week, scope))]) {
      const days = await daysIn(program.id, week);
      const gone = counterpart(day, own, days);
      if (!gone || days.length < 2) continue;
      await db.plannedExercises.where({ dayId: gone.id }).delete();
      await db.programDays.delete(gone.id);
      await renumber(days.filter((d) => d.id !== gone.id));
    }
  });
}

const blank = (name: string, more: Partial<Program>): Program => ({
  id: newId(), name: name.trim() || 'My program', weeks: 0, repeating: false, startDate: localDate(), deloadWeeks: [],
  currentWeek: 1, active: 0, createdAt: Date.now(), runStartedAt: Date.now(), ...more,
});

/** Days to fill in. It is not in use until you say so. No number of weeks means it repeats until you stop. */
export async function createProgram({ name, weeks, days, deloadWeeks }: { name: string; weeks: number; days: number; deloadWeeks: number[] }): Promise<string> {
  return write(async () => {
    const program = blank(name, { weeks, repeating: weeks === 0, deloadWeeks: deloadWeeks.filter((w) => w <= weeks).sort((a, b) => a - b) });
    await db.programs.add(program);
    await db.programDays.bulkAdd(Array.from({ length: Math.max(1, weeks) }, (_, w) =>
      Array.from({ length: days }, (_d, order): ProgramDay => ({ id: newId(), programId: program.id, week: w + 1, label: `Day ${order + 1}`, order }))).flat());
    return program.id;
  });
}

async function copyDay(day: ProgramDay, to: Partial<ProgramDay>): Promise<void> {
  const copy = { ...day, ...to, id: newId() };
  await db.programDays.add(copy);
  await putRows(copy, (await rowsOf(day.id)).map((r) => ({ ...r, id: newId() })));
}

export async function copyProgram(programId: string, name: string): Promise<string> {
  return write(async () => {
    const program = await db.programs.get(programId);
    if (!program) throw new Error('That program no longer exists.');
    const days = await db.programDays.where({ programId }).toArray();
    const copy = blank(name, { weeks: program.weeks, repeating: program.repeating, deloadWeeks: [...program.deloadWeeks], currentWeek: Math.min(...days.map((d) => d.week)) });
    await db.programs.add(copy);
    for (const d of days) await copyDay(d, { programId: copy.id });
    return copy.id;
  });
}

/** Makes a program longer, with copies of its last normal week, or cuts weeks from the end. */
export async function setWeeks(programId: string, weeks: number): Promise<void> {
  await write(async () => {
    const program = await db.programs.get(programId);
    if (!program) throw new Error('That program no longer exists.');
    if (!weeks && !program.repeating) throw new Error('A program needs at least one week.');
    if (weeks && weeks < program.currentWeek) throw new Error(`You are in week ${program.currentWeek}, so it cannot be shorter than that.`);
    if (!program.repeating) {
      const days = await db.programDays.where({ programId }).toArray();
      const cut = days.filter((d) => d.week > weeks);
      await db.plannedExercises.where('dayId').anyOf(cut.map((d) => d.id)).delete();
      await db.programDays.bulkDelete(cut.map((d) => d.id));
      const left = [...new Set(days.map((d) => d.week))].filter((w) => w <= weeks).sort((a, b) => a - b);
      const model = left.findLast((w) => !program.deloadWeeks.includes(w)) ?? left.at(-1)!;
      for (let w = program.weeks + 1; w <= weeks; w++) for (const d of days.filter((x) => x.week === model)) await copyDay(d, { week: w });
      // A file can skip week numbers. The program ends with the last week it has.
      if (weeks < program.weeks) weeks = left.at(-1)!;
    }
    await db.programs.update(programId, { weeks, ...(weeks ? { deloadWeeks: program.deloadWeeks.filter((w) => w <= weeks) } : {}) });
  });
}

/** Why a program cannot be used yet, or null when it can. */
export async function whyNotReady(programId: string): Promise<string | null> {
  const filled = new Set((await db.plannedExercises.where({ programId }).toArray()).map((p) => p.dayId));
  const days = (await db.programDays.where({ programId }).toArray()).sort((a, b) => a.week - b.week || a.order - b.order);
  const empty = days.find((d) => !filled.has(d.id));
  if (!empty) return null;
  return `${empty.label} ${empty.week > 1 ? `in week ${empty.week} ` : ''}has no exercises yet.`;
}
