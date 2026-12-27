import { nameKey } from '../import/names';
import { convertBar } from '../lib/units';
import { db } from './db';
import { LIBRARY } from './library';
import type { Exercise, Units } from './types';

const library = (name: string) => LIBRARY.find((e) => e.key === nameKey(name))!;
const saved = (name: string) => db.exercises.where('key').equals(nameKey(name)).first();

/**
 * Corrects exercises that an older version saved wrong. A new library only reaches new installs, so
 * phones and backups from before need this once. It changes only what still holds the old wrong value.
 */
export async function repairExercises(units: Units): Promise<void> {
  const fix = async (name: string, changes: (e: Exercise) => Partial<Exercise> | Promise<Partial<Exercise>>) => {
    const e = await saved(name);
    if (e) await db.exercises.put({ ...e, ...(await changes(e)) });
  };
  // Imports used to save these two as barbell lifts, because the library did not know them yet.
  const details = (e: Exercise, right: Exercise) => (e.secondary.length ? {} : { secondary: right.secondary });

  await fix('T-Bar Row', (e) => (e.equipment === 'barbell' ? { equipment: 'machine' } : {}));
  await fix('Meadows Row', (e) => (e.equipment === 'barbell' ? { equipment: 'machine', ...details(e, library(e.name)) } : {}));
  await fix('EZ-Bar Curl', (e) => ({ barWeight: e.barWeight ?? convertBar(library(e.name).barWeight!, 'lb', units) }));
  await fix("Farmer's Carry", () => ({ steady: true }));
  await fix('Box Jump', async (e) => {
    const right = library(e.name);
    // On a bodyweight exercise a logged weight would read as weight added to you.
    const weighted = await db.sets.where({ exerciseId: e.id }).filter((s) => s.at != null && (s.weight ?? 0) > 0).count();
    return {
      steady: true,
      ...(e.primary === 'chest' ? { primary: right.primary, ...details(e, right) } : {}),
      ...(e.equipment === 'barbell' && !weighted ? { equipment: right.equipment } : {}),
    };
  });
}

/** Notes on each workout which run of its program it belongs to, while the program still says when its run began. */
export async function noteRuns(): Promise<void> {
  const started = new Map((await db.programs.toArray()).map((p) => [p.id, p.runStartedAt]));
  await db.sessions.filter((s) => s.programId != null && s.run == null).modify((s) => {
    const run = started.get(s.programId!);
    s.run = run != null && s.startedAt >= run ? run : 0;
  });
}
