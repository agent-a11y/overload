/** Every progression threshold in one place. Change a number here and the tests tell you what moved. */
export const PROGRESSION = {
  /** Weight cut after repeated misses or a stall. */
  reduction: 0.1,
  /** Normal sessions in a row below the rep minimum before the weight comes down. */
  missesBeforeReduction: 2,
  /** Reps in reserve that count as "too easy". */
  easyRir: 3,
  /** Increments added when every set tops the range, and when it was also too easy. */
  stepsUp: 1,
  stepsUpWhenEasy: 2,
  /** Reps added to each set inside the range, and when the last session was too easy. */
  repsUp: 1,
  repsUpWhenEasy: 2,
  /** A step bigger than this share of the weight has to be earned with extra reps. */
  bigStepShare: 0.1,
  bigStepExtraReps: 3,
  /** Normal sessions in a row without progress before an exercise is stalled. */
  stallSessions: 3,
  /** Share of the last normal weight used in a deload week. */
  deloadShare: 0.6,
  /** Sets above this many reps give only a rough estimated 1RM. */
  roughAboveReps: 12,
} as const;
export type ProgressionConfig = { [K in keyof typeof PROGRESSION]: number };

export const DROPS = { count: 2, share: 0.8 } as const;
export const LOW_ENERGY = { share: 0.5, minimumSets: 2 } as const;
export const WARMUP = {
  /** Exercises with a rep maximum at or below this get warm-ups wherever they are in the day. */
  heavyRepMax: 6,
  bar: { reps: 10 },
  steps: [{ share: 0.5, reps: 5 }, { share: 0.7, reps: 3 }, { share: 0.85, reps: 1 }],
} as const;
export const ADDED_EXERCISE = { sets: 3, repMin: 8, repMax: 12 } as const;
