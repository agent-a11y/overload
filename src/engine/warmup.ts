import { WARMUP } from './config';
import { snap, type Grid } from './loads';

/** The first exercise of the day, and anything heavy enough to have a low rep maximum. */
export const needsWarmup = (position: number, repMax: number | null): boolean =>
  position === 0 || (repMax != null && repMax <= WARMUP.heavyRepMax);

/** Built from the first working weight. Steps that repeat or reach that weight are left out. */
export function warmupSets(workingWeight: number, grid: Grid): { weight: number; reps: number }[] {
  if (workingWeight <= 0) return [];
  const steps = WARMUP.steps.map(({ share, reps }) => ({ weight: snap(workingWeight * share, grid), reps }));
  const all = grid.barbell ? [{ weight: grid.barbell.bar, reps: WARMUP.bar.reps }, ...steps] : steps;
  const out: { weight: number; reps: number }[] = [];
  for (const s of all) if (s.weight > (out.at(-1)?.weight ?? 0) && s.weight < workingWeight) out.push(s);
  return out;
}
