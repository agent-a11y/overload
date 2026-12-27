import { stepFor, stepOf, STEPS, targetFor, type RankConfig, type Step, type Target } from '../engine/ranks';
import type { Standard } from '../engine/standards';

export interface RankNote {
  step: Step;
  /** A set in this workout got here. It counts once the workout is finished. */
  reached: boolean;
  target: Target | null;
}

/** Where an exercise stands in the open workout, and the set that would move it up. */
export function rankNote({ standard, rating, logged, next, bodyweight, config }: {
  standard: Standard | null;
  /** From before this workout. Null when the exercise has no rank yet. */
  rating: number | null;
  logged: { weight: number; reps: number }[];
  /** The next set as planned. */
  next: { weight: number | null; reps: number | null } | null;
  bodyweight: number | null;
  config: Pick<RankConfig, 'exponent' | 'reference'>;
}): RankNote | null {
  if (!standard) return null;
  const before = rating == null ? -1 : stepOf(rating).index;
  const best = Math.max(before, ...logged.map((s) => stepFor(standard, s, bodyweight, config)?.index ?? -1));
  if (best < 0) return null;
  const step = STEPS[best]!;
  const from = best > before ? step.from : rating!;
  const target = next?.weight != null && next.reps != null ? targetFor({ standard, rating: from, weight: next.weight, reps: next.reps, bodyweight, config }) : null;
  return { step, reached: best > before, target };
}
