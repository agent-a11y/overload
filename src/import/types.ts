import type { Equipment, Muscle } from '../db/types';

export interface ParsedExercise {
  name: string;
  sets: number;
  repMin: number | null;
  repMax: number | null;
  amrap: boolean;
  rest: number | null;
  superset: string | null;
  dropSet: boolean;
  optional: boolean;
  notes: string;
}
export interface ParsedDay { label: string; exercises: ParsedExercise[] }
export interface ParsedWeek { week: number; deload: boolean; days: ParsedDay[] }

/** One row that was dropped (error) or read with a change (warning). */
export interface RowIssue { where: string; text: string; reason: string }

export interface ExerciseDetails {
  name: string;
  primary: Muscle;
  secondary: Muscle[];
  equipment: Equipment;
  increment?: number | null;
}

export interface ParsedProgram {
  name: string;
  /** The file had no week information, so its one week repeats. */
  repeating: boolean;
  /** Total weeks. 0 means repeat until stopped. */
  weekCount: number;
  weeks: ParsedWeek[];
  errors: RowIssue[];
  warnings: RowIssue[];
  /** Muscle and equipment supplied by the file, so the app does not have to ask. */
  details: ExerciseDetails[];
}

export type Cell = string | number | boolean | Date | null | undefined;
export interface Sheet { name: string; rows: Cell[][] }

/** The file as a whole cannot be used. The message is shown to the user. */
export class ImportError extends Error {}
