import type { Exercise, SessionEntry, SetLog, Settings } from '../db/types';
import { stepFrom } from '../engine/loads';
import { nextWeightTarget, stepFor, stepOf, STEPS, targetFor, type RankConfig, type Step, type Target } from '../engine/ranks';
import type { Standard, StandardKind } from '../engine/standards';
import { fromDisplay, toDisplay } from '../lib/units';
import { gridFor } from './history';

export interface RankNote {
  step: Step;
  /** A set in this workout got here. It counts once the workout is finished. */
  reached: boolean;
  target: Target | null;
  /** Set when the target takes another weight than the planned one. */
  change: 'heavier' | 'less help' | null;
}

/** Another weight to try, with the reps it has to stay between. */
export interface OtherWeight { weight: number; repMin: number; repMax: number }

/** Where an exercise stands in the open workout, and the set that would move it up. */
export function rankNote({ standard, rating, logged, next, repMin, other = null, bodyweight, config }: {
  standard: Standard | null;
  /** From before this workout. Null when the exercise has no rank yet. */
  rating: number | null;
  logged: { weight: number; reps: number }[];
  /** The next set as planned. */
  next: { weight: number | null; reps: number | null } | null;
  /** Where its rep range starts. Empty for as many reps as possible. */
  repMin?: number | null;
  /** Only used when the planned weight cannot get there. */
  other?: OtherWeight | null;
  bodyweight: number | null;
  config: Pick<RankConfig, 'exponent' | 'reference'>;
}): RankNote | null {
  if (!standard) return null;
  const before = rating == null ? -1 : stepOf(rating).index;
  const best = Math.max(before, ...logged.map((s) => stepFor(standard, s, bodyweight, config)?.index ?? -1));
  if (best < 0) return null;
  const step = STEPS[best]!;
  const note = { step, reached: best > before, change: null };
  if (next?.weight == null || next.reps == null) return { ...note, target: null };
  const plan = { standard, rating: best > before ? step.from : rating!, weight: next.weight, reps: next.reps, bodyweight, config };
  const target = targetFor({ ...plan, repMin });
  if (target || !other) return { ...note, target };
  const instead = nextWeightTarget({ ...plan, next: other.weight, repMin: other.repMin, repMax: other.repMax });
  return { ...note, target: instead, change: instead && (standard.kind === 'assisted' ? 'less help' : 'heavier') };
}

/**
 * One weight step up from the next set, or one step less help. Null when heavier would be poor advice: the
 * plan just held the weight back or took some off, a set today fell short, or the exercise is held steady.
 */
export function nextWeight({ entry, exercise, kind, next, logged, settings }: {
  entry: Pick<SessionEntry, 'repMin' | 'repMax'> & { rec: Pick<SessionEntry['rec'], 'rule'> };
  exercise: Pick<Exercise, 'equipment' | 'increment' | 'barWeight' | 'steady'>;
  kind: StandardKind;
  next: Pick<SetLog, 'weight'> | null;
  logged: Pick<SetLog, 'reps' | 'targetReps'>[];
  settings: Settings;
}): OtherWeight | null {
  if (next?.weight == null || entry.repMin == null || entry.repMax == null || exercise.steady) return null;
  if (['missed', 'missed-twice', 'stalled'].includes(entry.rec.rule)) return null;
  if (logged.some((s) => (s.reps ?? 0) < (s.targetReps ?? 0))) return null;
  const now = toDisplay(next.weight, settings.units);
  const less = kind === 'assisted';
  const weight = stepFrom(now, gridFor(exercise, settings), less ? -1 : 1);
  // With no help left to take off, the step down lands on the lightest plate again.
  return (less ? weight >= now : weight <= now) ? null : { weight: fromDisplay(weight, settings.units), repMin: entry.repMin, repMax: entry.repMax };
}
