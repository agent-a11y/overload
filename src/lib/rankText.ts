import type { Equipment, StoredRank, Units } from '../db/types';
import { moreFor, nextStep, type RankConfig } from '../engine/ranks';
import type { Standard } from '../engine/standards';
import { formatDate } from './dates';
import { plural } from './format';
import { toDisplay } from './units';

type Best = NonNullable<StoredRank['best']>;

/** "12 lb more for Gold I", or null at the very top. Weights are one-rep max, not weight on the bar. */
export function describeMore(rating: number, best: Best, standard: Standard, { equipment, units, bodyweight, config }: {
  equipment: Equipment; units: Units; bodyweight: number | null; config: Pick<RankConfig, 'exponent' | 'reference'>;
}): string | null {
  const next = nextStep(rating);
  if (!next) return null;
  const more = moreFor(next, best.value, standard, bodyweight, config);
  // A change in bodyweight since that set can put the step below it. It still takes a better set.
  if (standard.kind === 'reps') return `${plural(Math.max(1, Math.ceil(more - 1e-6)), 'more rep')} for ${next.label}`;
  return `${Math.max(1, Math.ceil(toDisplay(more, units) - 1e-6))} ${units} more${equipment === 'dumbbell' ? ' per hand' : ''} for ${next.label}`;
}

/** The set behind a rank, and what it counts as. */
export function describeBest(best: Best, standard: Standard, units: Units): string {
  const weight = toDisplay(best.weight, units);
  const reps = plural(best.reps, 'rep');
  const date = formatDate(best.date);
  if (standard.kind === 'reps') return `${best.weight ? `${reps} with ${weight} ${units}` : reps} on ${date}`;
  if (standard.kind === 'distance') return `${weight} ${units} on ${date}`;
  const load = standard.kind === 'bodyweight' ? (best.weight ? `you + ${weight}` : 'bodyweight') : standard.kind === 'assisted' ? `you with ${weight} ${units} of help` : `${weight} ${units}`;
  return `${load} × ${best.reps} on ${date}. Counts as ${Math.round(toDisplay(best.value, units))} ${units} for one rep`;
}
