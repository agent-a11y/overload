export const MUSCLES = [
  'chest', 'lats', 'upper back', 'traps', 'lower back',
  'front delts', 'side delts', 'rear delts',
  'biceps', 'triceps', 'forearms', 'abs',
  'quads', 'hamstrings', 'glutes', 'adductors', 'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export type Units = 'lb' | 'kg';
export type SetType = 'warmup' | 'working' | 'drop';

/** Every weight in the database is in pounds. Settings hold values in the display unit. */
export interface Exercise {
  id: string;
  name: string;
  /** Normalised name, unique across the library. See import/names.ts. */
  key: string;
  aliases?: string[];
  primary: Muscle;
  secondary: Muscle[];
  equipment: Equipment;
  /** Weight step in the display unit. Null means the default for the equipment type. */
  increment: number | null;
  /** Barbell lifts on another bar, such as an EZ bar: its weight in the display unit. Empty means the bar in Settings. */
  barWeight?: number | null;
  /** Jumps, carries and the like: repeat last time's weight and the program's reps, never progress. */
  steady?: boolean;
  /** Your own Gold mark as a share of the usual one, for a machine that runs heavy or light. Empty means the usual. */
  rankScale?: number | null;
  /** Seat height, pin position and so on. */
  notes: string;
  custom: boolean;
}

export interface Program {
  id: string;
  name: string;
  /** Total weeks. 0 means it repeats until you stop. */
  weeks: number;
  /** The file had one week, and every week of the program uses it. */
  repeating: boolean;
  startDate: string;
  deloadWeeks: number[];
  currentWeek: number;
  active: 0 | 1;
  createdAt: number;
  /** Sessions before this belong to an earlier run of the same program. */
  runStartedAt: number;
}

export interface ProgramDay {
  id: string;
  programId: string;
  week: number;
  label: string;
  order: number;
}

export interface PlannedExercise {
  id: string;
  programId: string;
  dayId: string;
  order: number;
  exerciseId: string;
  sets: number;
  /** Both null when the sets are AMRAP. */
  repMin: number | null;
  repMax: number | null;
  amrap: boolean;
  /** Null means the default rest from settings. */
  rest: number | null;
  superset: string | null;
  dropSet: boolean;
  optional: boolean;
  notes: string;
}

export interface RestTimer {
  startedAt: number;
  endsAt: number;
  setId: string;
}

export interface Session {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  programId: string | null;
  programName: string;
  dayId: string | null;
  dayLabel: string;
  week: number;
  startedAt: number;
  endedAt: number | null;
  status: 'active' | 'done';
  lowEnergy: boolean;
  deload: boolean;
  timer: RestTimer | null;
  /** When that run of the program started. Tells one season from the next. 0 for runs from before it was noted. */
  run?: number;
}

export type RuleName =
  | 'no-history' | 'deload' | 'missed' | 'missed-twice' | 'topped'
  | 'stalled' | 'in-range' | 'amrap' | 'low-energy' | 'new-range' | 'steady';

export interface StoredRecommendation {
  rule: RuleName;
  reason: string;
  stalled: boolean;
  weight: number | null;
  targets: (number | null)[];
  /** Bodyweight exercises only: added load worth trying next. */
  suggestLoad: number | null;
}

/** One exercise inside one session, with the plan it was started from. */
export interface SessionEntry {
  id: string;
  sessionId: string;
  order: number;
  exerciseId: string;
  swappedFrom: string | null;
  repMin: number | null;
  repMax: number | null;
  amrap: boolean;
  rest: number;
  superset: string | null;
  dropSet: boolean;
  optional: boolean;
  notes: string;
  skipped: boolean;
  /** Gets warm-up sets once its first working weight is known. */
  warmups: boolean;
  /** Working sets the entry should have when it is finished. */
  plannedSets: number;
  rec: StoredRecommendation;
  /** The session the recommendation is based on, shown beside each set. */
  previous: { weight: number; reps: number }[];
  /** True once the reps-in-reserve question has been answered or skipped. */
  rirDone: boolean;
}

/** A set row. `at` is null until the set is logged. */
export interface SetLog {
  id: string;
  sessionId: string;
  entryId: string;
  exerciseId: string;
  order: number;
  setNumber: number;
  type: SetType;
  parentId: string | null;
  weight: number | null;
  reps: number | null;
  targetReps: number | null;
  rir: number | null;
  at: number | null;
}

export interface BodyweightEntry { id: string; date: string; weight: number }

export const POSES = ['front', 'side', 'back', 'other'] as const;
export type Pose = (typeof POSES)[number];
export interface Photo {
  id: string;
  date: string;
  pose: Pose;
  mime: string;
  data: ArrayBuffer;
  createdAt: number;
}

export type Sex = 'men' | 'women';

/** Kept up to date from the log. `id` is an exercise, "muscle:" and a group, or "overall". */
export interface StoredRank {
  id: string;
  kind: 'lift' | 'muscle' | 'overall';
  /** Null when there is nothing from the last 8 weeks to rate. */
  rating: number | null;
  peak: number;
  peakDate: string;
  /** Lifts only: the set behind the current rating. Weights in pounds. */
  best: { weight: number; reps: number; date: string; value: number; bodyweight: number | null } | null;
  /** Muscles only: the exercises behind the current rating, best first. */
  lifts: string[];
}

export interface VolumeBand { min: number; max: number }

export interface Settings {
  id: 'app';
  units: Units;
  barWeight: number;
  plates: number[];
  defaultRest: number;
  warmupRest: number;
  increments: Record<Equipment, number>;
  volume: Partial<Record<Muscle, VolumeBand>>;
  lastBackupAt: number | null;
  /** Which one-time corrections this data has had. See db/repair.ts. */
  library: number;
  createdAt: number;
  /** Which strength standards to rate against. Null until chosen. */
  sex: Sex | null;
  /** 0 ignores bodyweight, 1 is pound for pound. */
  bodyweightExponent: number;
  /** In pounds. Null uses the default for the chosen sex. */
  referenceBodyweight: number | null;
}
