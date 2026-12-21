import { PROGRESSION } from './config';

/** Epley estimate. Used for charts, records and stall detection, never to set targets. */
export const epley = (weight: number, reps: number): number => weight * (1 + reps / 30);

export interface E1rm { value: number; rough: boolean; weight: number; reps: number }

/** The best estimate from a session's working sets. High-rep sets only count when there is nothing better. */
export function bestE1rm(sets: { weight: number; reps: number }[], cfg: { roughAboveReps: number } = PROGRESSION): E1rm | null {
  const usable = sets.filter((s) => s.weight > 0 && s.reps > 0);
  const solid = usable.filter((s) => s.reps <= cfg.roughAboveReps);
  const pool = solid.length ? solid : usable;
  const best = pool.reduce<{ weight: number; reps: number } | null>((a, b) => (!a || epley(b.weight, b.reps) > epley(a.weight, a.reps) ? b : a), null);
  return best && { value: epley(best.weight, best.reps), rough: !solid.length, weight: best.weight, reps: best.reps };
}
