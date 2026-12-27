import data from '../data/standards.json';
import { LIBRARY } from '../db/library';
import type { Equipment, Exercise, Muscle, Sex } from '../db/types';
import { nameKey } from '../import/names';

/*
 * Which numbers an exercise is ranked against. All of them are in data/standards.json, and
 * docs/ranks.md says where they come from.
 */

/** What a set is measured by: the weight, you plus the weight, you minus the help, the weight alone, or reps. */
export type StandardKind = 'load' | 'bodyweight' | 'assisted' | 'distance' | 'reps';

export interface Standard {
  kind: StandardKind;
  /** Beginner, Novice, Intermediate, Advanced, Elite, for the reference bodyweight. */
  levels: number[];
  /** Set when the exercise has no numbers of its own and borrows those of a similar one. */
  like: string | null;
}

type Levels = { men: number[]; women: number[] };
const measured = data.measured as Record<string, Levels & { exercise: string }>;
const estimated = data.estimated as Record<string, { like: string; men: number; women: number }>;
const loaded = data.bodyweightPlusLoad as Record<string, Levels>;
const reps = data.reps as Record<string, Levels>;
const assisted = data.assisted as Record<string, string>;
const closest = data.closest as Record<Muscle, Partial<Record<Equipment, string>>>;

function lookUp(name: string, sex: Sex): Standard | null {
  const own = Object.values(measured).find((m) => m.exercise === name);
  if (own) return { kind: 'load', levels: own[sex], like: null };
  const guess = estimated[name];
  if (guess) return { kind: data.distance.includes(name) ? 'distance' : 'load', levels: measured[guess.like]![sex].map((l) => l * guess[sex]), like: null };
  if (loaded[name]) return { kind: 'bodyweight', levels: loaded[name][sex], like: null };
  if (assisted[name]) return { kind: 'assisted', levels: loaded[assisted[name]]![sex], like: null };
  if (reps[name]) return { kind: 'reps', levels: reps[name][sex], like: null };
  return null;
}

const NAMES = [
  ...Object.values(measured).map((m) => m.exercise), ...Object.keys(estimated), ...Object.keys(loaded), ...Object.keys(assisted), ...Object.keys(reps), ...data.unranked,
];
const byKey = new Map(NAMES.map((name) => [nameKey(name), name]));

/** A built-in exercise keeps its id when you rename it. */
const builtIn = new Map(LIBRARY.map((e) => [e.id, e.key]));

/** Every exercise name the file knows, for checking it against the library. */
export const RANKED_NAMES: readonly string[] = NAMES;

/**
 * The standard for an exercise, or null when it is not ranked. One the file does not name uses the
 * closest exercise with the same main muscle and equipment. Jumps and carries never borrow.
 */
export function standardFor(exercise: Pick<Exercise, 'key' | 'aliases' | 'primary' | 'equipment' | 'steady' | 'rankScale'> & { id?: string }, sex: Sex): Standard | null {
  const name = [exercise.key, builtIn.get(exercise.id ?? '') ?? '', ...(exercise.aliases ?? [])].map((k) => byKey.get(k)).find((n) => n != null);
  const like = name == null && !exercise.steady ? closest[exercise.primary]?.[exercise.equipment] : undefined;
  const found = name != null ? lookUp(name, sex) : like != null ? lookUp(like, sex) : null;
  if (!found) return null;
  const scale = exercise.rankScale ?? 1;
  return { ...found, levels: found.levels.map((l) => l * scale), like: like ?? null };
}
