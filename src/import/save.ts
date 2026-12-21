import { db } from '../db/db';
import type { Exercise, PlannedExercise, ProgramDay } from '../db/types';
import { newId } from '../lib/id';
import { ExerciseIndex, guessDetails, nameKey } from './names';
import { ImportError, type ExerciseDetails, type ParsedProgram } from './types';

export interface UnknownName { name: string; key: string; guess: ExerciseDetails }
export type Resolution = { kind: 'create'; details: ExerciseDetails } | { kind: 'existing'; exerciseId: string };

/** Splits the file's names into those the library knows and those it has to ask about. */
export function matchNames(parsed: ParsedProgram, library: Iterable<Exercise>): { matched: Map<string, Exercise>; unknown: UnknownName[] } {
  const index = new ExerciseIndex(library);
  const described = new Set(parsed.details.map((d) => nameKey(d.name)));
  const matched = new Map<string, Exercise>();
  const unknown = new Map<string, UnknownName>();
  for (const week of parsed.weeks) for (const day of week.days) for (const { name } of day.exercises) {
    const known = index.find(name);
    const key = nameKey(name);
    if (known) matched.set(name, known);
    else if (!described.has(key) && !unknown.has(key)) unknown.set(key, { name, key, guess: { name, secondary: [], ...guessDetails(name) } });
  }
  return { matched, unknown: [...unknown.values()] };
}

/** Saves the whole program or nothing, and makes it the active one. Returns its id. */
export async function saveProgram(
  parsed: ParsedProgram,
  { resolutions, startDate }: { resolutions: Map<string, Resolution>; startDate: string },
): Promise<string> {
  return db.transaction('rw', db.exercises, db.programs, db.programDays, db.plannedExercises, async () => {
    const byKey = new Map<string, Resolution>(parsed.details.map((d) => [nameKey(d.name), { kind: 'create', details: d }]));
    for (const [key, r] of resolutions) byKey.set(key, r);

    const { matched, unknown } = matchNames({ ...parsed, details: [] }, await db.exercises.toArray());
    const ids = new Map<string, string>([...matched].map(([name, e]) => [nameKey(name), e.id]));
    for (const { key, name } of unknown) {
      const r = byKey.get(key);
      if (!r) throw new ImportError(`Choose a muscle and equipment for ${name} first.`);
      if (r.kind === 'existing') {
        await db.exercises.where('id').equals(r.exerciseId).modify((e) => { e.aliases = [...new Set([...(e.aliases ?? []), key])]; });
        ids.set(key, r.exerciseId);
      } else {
        const id = newId();
        await db.exercises.add({
          id, key, name: r.details.name, aliases: [], primary: r.details.primary, secondary: r.details.secondary,
          equipment: r.details.equipment, increment: r.details.increment ?? null, notes: '', custom: true,
        });
        ids.set(key, id);
      }
    }

    const programId = newId();
    const days: ProgramDay[] = [];
    const planned: PlannedExercise[] = [];
    for (const week of parsed.weeks) {
      week.days.forEach((d, order) => {
        const dayId = newId();
        days.push({ id: dayId, programId, week: week.week, label: d.label, order });
        d.exercises.forEach(({ name, ...e }, i) => planned.push({ id: newId(), programId, dayId, order: i, exerciseId: ids.get(nameKey(name))!, ...e }));
      });
    }
    const now = Date.now();
    await db.programs.where('active').equals(1).modify({ active: 0 });
    await db.programs.add({
      id: programId, name: parsed.name, weeks: parsed.weekCount, repeating: parsed.repeating, startDate,
      deloadWeeks: parsed.weeks.filter((w) => w.deload).map((w) => w.week),
      currentWeek: parsed.weeks[0]!.week, active: 1, createdAt: now, runStartedAt: now,
    });
    await db.programDays.bulkAdd(days);
    await db.plannedExercises.bulkAdd(planned);
    return programId;
  });
}
