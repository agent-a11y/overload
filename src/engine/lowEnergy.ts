import { LOW_ENERGY } from './config';

/** Half the sets, rounded up, at least two, and never more than planned. */
export const lowEnergySets = (sets: number): number =>
  Math.min(sets, Math.max(LOW_ENERGY.minimumSets, Math.ceil(sets * LOW_ENERGY.share)));

export const lowEnergyPlan = <T extends { sets: number; optional: boolean }>(plans: T[]): T[] =>
  plans.filter((p) => !p.optional).map((p) => ({ ...p, sets: lowEnergySets(p.sets) }));
