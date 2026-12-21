import type { Exercise, SessionEntry, SetLog, Units } from '../db/types';
import { formatWeight, toDisplay } from './units';

/** "185", or for bodyweight exercises "BW" and "+25". */
export function formatLoad(weight: number | null | undefined, exercise: Pick<Exercise, 'equipment'> | undefined, units: Units): string {
  if (exercise?.equipment === 'bodyweight' && weight != null) return toDisplay(weight, units) === 0 ? 'BW' : `+${formatWeight(weight, units)}`;
  return formatWeight(weight, units);
}

/** The same with its unit, for sentences and headings. */
export function formatLoadUnit(weight: number | null | undefined, exercise: Pick<Exercise, 'equipment'> | undefined, units: Units): string {
  const text = formatLoad(weight, exercise, units);
  return text === 'BW' ? 'Bodyweight' : text === '–' ? text : `${text} ${units}`;
}

export function formatRange(e: Pick<SessionEntry, 'amrap' | 'repMin' | 'repMax'>): string {
  if (e.amrap || e.repMin == null) return 'AMRAP';
  return e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`;
}

export const setLabel = (s: Pick<SetLog, 'type' | 'setNumber'>) => (s.type === 'warmup' ? 'W' : s.type === 'drop' ? '↳' : String(s.setNumber));

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
