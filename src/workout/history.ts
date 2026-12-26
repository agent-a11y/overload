import { db } from '../db/db';
import { incrementFor } from '../db/setup';
import type { Exercise, Settings } from '../db/types';
import type { Grid } from '../engine/loads';
import type { Performance } from '../engine/types';
import { toDisplay } from '../lib/units';

export function gridFor(exercise: Pick<Exercise, 'equipment' | 'increment' | 'barWeight'>, settings: Settings): Grid {
  const increment = incrementFor(exercise, settings);
  if (exercise.equipment === 'barbell') {
    const bar = exercise.barWeight ?? settings.barWeight;
    return { increment, min: bar, barbell: { bar, plates: settings.plates } };
  }
  return { increment, min: exercise.equipment === 'bodyweight' ? 0 : increment, barbell: null };
}

/** Finished sessions of an exercise, newest first, in the display unit. */
export async function loadPerformances(exerciseId: string, settings: Settings): Promise<Performance[]> {
  const entries = await db.entries.where({ exerciseId }).toArray();
  const sessions = new Map((await db.sessions.bulkGet([...new Set(entries.map((e) => e.sessionId))])).filter((s) => s?.status === 'done').map((s) => [s!.id, s!]));
  const sets = await db.sets.where({ exerciseId }).toArray();
  return entries
    .filter((e) => sessions.has(e.sessionId))
    .map((e) => {
      const session = sessions.get(e.sessionId)!;
      const working = sets
        .filter((s) => s.entryId === e.id && s.type === 'working' && s.at != null && s.reps != null)
        .sort((a, b) => a.order - b.order);
      return {
        startedAt: session.startedAt,
        order: e.order,
        performance: {
          sessionId: session.id, date: session.date, lowEnergy: session.lowEnergy, deload: session.deload,
          repMin: e.repMin, repMax: e.repMax, amrap: e.amrap, plannedSets: e.plannedSets,
          sets: working.map((s) => ({ weight: toDisplay(s.weight ?? 0, settings.units), reps: s.reps!, target: s.targetReps })),
          rir: working.findLast((s) => s.rir != null)?.rir ?? null,
          rebuild: e.rec.rule === 'stalled',
        } satisfies Performance,
      };
    })
    .filter((x) => x.performance.sets.length > 0)
    .sort((a, b) => b.startedAt - a.startedAt || b.order - a.order)
    .map((x) => x.performance);
}
