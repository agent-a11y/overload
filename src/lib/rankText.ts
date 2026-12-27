import type { StoredRank, Units } from '../db/types';
import { groupName, moreFor, nextStep, rankMax, stepOf, type MuscleGroup, type RankConfig, type RankUp } from '../engine/ranks';
import type { Standard } from '../engine/standards';
import { formatDate } from './dates';
import { plural } from './format';
import { toDisplay } from './units';

type Best = NonNullable<StoredRank['best']>;

/** "12 lb more for Gold I", or null at the very top. Weights are one-rep max, not weight on the bar. */
export function describeMore(rating: number, best: Best, standard: Standard, { units, bodyweight, config }: {
  units: Units; bodyweight: number | null; config: Pick<RankConfig, 'exponent' | 'reference'>;
}): string | null {
  const next = nextStep(rating);
  if (!next) return null;
  const more = moreFor(next, best.value, standard, bodyweight, config);
  // A change in bodyweight since that set can put the step below it. It still takes a better set.
  const atLeastOne = (n: number) => Math.max(1, Math.ceil(n - 1e-6));
  if (standard.kind === 'reps') return `${plural(atLeastOne(more), 'more rep')} for ${next.label}`;
  if (standard.kind === 'assisted') {
    const less = more / rankMax(1, best.reps);
    return less >= best.weight ? `No help at all, and more, for ${next.label}` : `${atLeastOne(toDisplay(less, units))} ${units} less help at ${plural(best.reps, 'rep')} for ${next.label}`;
  }
  return `${atLeastOne(toDisplay(more, units))} ${units} more for ${next.label}`;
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

/** The big line on the finish screen. */
export function headline(up: RankUp, exercise: string): string {
  const now = up.from ? 'now ' : '';
  if (up.kind === 'overall') return `You are ${now}${up.to.label} overall`;
  if (up.kind === 'lift') return `${exercise} is ${now}${up.to.label}`;
  const muscle = groupName(up.id as MuscleGroup).toLowerCase();
  return `Your ${muscle} ${muscle.endsWith('s') ? 'are' : 'is'} ${now}${up.to.label}`;
}

/** What a season did to the overall rank. */
export function describeSeason(start: number | null, end: number | null, current: boolean): string {
  if (end == null) return 'No overall rank';
  if (start == null) return `${current ? 'Now' : 'Ended'} ${stepOf(end).label}, ${end}`;
  if (start === end) return `${stepOf(end).label}, no change${current ? ' yet' : ''}`;
  return `${stepOf(start).label} to ${stepOf(end).label}, ${end > start ? 'up' : 'down'} ${Math.abs(end - start)}`;
}
