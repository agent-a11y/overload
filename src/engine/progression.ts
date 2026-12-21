import type { Recommendation, RecommendInput } from './types';

/** Placeholder until phase 4: repeat the last weight at the rep minimum. */
export function recommend(input: RecommendInput): Recommendation {
  const basis = input.history[0] ?? null;
  const weight = basis?.sets[0]?.weight ?? (input.equipment === 'bodyweight' ? 0 : null);
  return { rule: 'in-range', reason: '', stalled: false, weight, targets: Array(input.sets).fill(input.repMin), suggestLoad: null, basis };
}
