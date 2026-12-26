import type { Equipment, RuleName } from '../db/types';
import type { Grid } from './loads';

/** One past session of one exercise. Weights are in the display unit. */
export interface Performance {
  sessionId: string;
  date: string;
  lowEnergy: boolean;
  deload: boolean;
  repMin: number | null;
  repMax: number | null;
  amrap: boolean;
  /** Working sets the session called for, so a cut-short session is not mistaken for a full one. */
  plannedSets: number;
  /** Logged working sets only, in order. */
  sets: { weight: number; reps: number; target: number | null }[];
  /** Reps in reserve on the last set, or null when not answered. */
  rir: number | null;
  /** The app called a stall here and went back to the rep minimum, so the count starts again. */
  rebuild: boolean;
}

export interface RecommendInput {
  equipment: Equipment;
  grid: Grid;
  repMin: number | null;
  repMax: number | null;
  amrap: boolean;
  /** Working sets planned for the coming session. */
  sets: number;
  deload: boolean;
  lowEnergy: boolean;
  /** Never progress: jumps, carries and the like. */
  steady: boolean;
  /** Newest first. */
  history: Performance[];
}

export interface Recommendation {
  rule: RuleName;
  reason: string;
  stalled: boolean;
  weight: number | null;
  targets: (number | null)[];
  suggestLoad: number | null;
  /** The past session the numbers come from. */
  basis: Performance | null;
}
