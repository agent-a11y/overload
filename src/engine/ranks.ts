import data from '../data/standards.json';
import type { Sex } from '../db/types';
import { nameKey } from '../import/names';
import { addDays } from '../lib/dates';
import { averageOn, type Weighed } from './bodyweight';
import { epley } from './e1rm';

/*
 * Strength ranks. They read the log and never feed back into the progression engine.
 * Standards, lift names and groups are in data/standards.json.
 */

export type Tier = 'Iron' | 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
export const TIERS: { tier: Tier; from: number }[] = [
  { tier: 'Iron', from: 0 }, { tier: 'Bronze', from: 500 }, { tier: 'Silver', from: 1000 },
  { tier: 'Gold', from: 1500 }, { tier: 'Platinum', from: 2000 }, { tier: 'Diamond', from: 2500 },
];
const STEP = 500;
const TOP = 3000;
const WINDOW_DAYS = 56;
const MAX_REPS = 10;
const GROUPS_NEEDED = 3;
/** Default reference bodyweight in pounds. */
export const REFERENCE: Record<Sex, number> = { men: 170, women: 145 };

export interface Lift {
  id: string;
  name: string;
  /** Null ranks the lift on its own, outside the overall rank. */
  group: string | null;
  /** Any exercise with one of these names, in any spelling the importer accepts, is this lift. */
  names: string[];
  /** Pull-ups and dips: rate bodyweight plus the added load. */
  addBodyweight?: boolean;
  perDumbbell?: boolean;
  /** Beginner, Novice, Intermediate, Advanced, Elite: 1RM in pounds. */
  men?: number[];
  women?: number[];
}
export const LIFTS = data.lifts as Lift[];
export const GROUPS = [...new Set(LIFTS.map((l) => l.group).filter((g): g is string => g != null))];

const byName = new Map(LIFTS.flatMap((l) => l.names.map((n) => [nameKey(n), l] as const)));

/** The ranked lift an exercise counts as, or null when it is unranked. */
export const liftFor = (exercise: { key: string; aliases?: string[] }): Lift | null =>
  byName.get(exercise.key) ?? (exercise.aliases ?? []).map((a) => byName.get(a)).find((l) => l != null) ?? null;

export interface RankConfig {
  sex: Sex;
  exponent: number;
  /** Reference bodyweight in pounds. */
  reference: number;
}

export const adjust = (e1rm: number, bodyweight: number, { exponent, reference }: Pick<RankConfig, 'exponent' | 'reference'>): number =>
  e1rm * (reference / bodyweight) ** exponent;

/** Straight lines through 0 and the five standards, on past Elite at the last slope, up to the cap. */
export function rate(adjusted: number, standards: number[]): number {
  let lower = 0;
  for (const [i, upper] of standards.entries()) {
    if (adjusted <= upper || i === standards.length - 1) {
      return Math.min(TOP, Math.max(0, STEP * (i + (adjusted - lower) / (upper - lower))));
    }
    lower = upper;
  }
  return 0;
}

/** Turns a rating back into the adjusted 1RM that earns it. */
function weightFor(rating: number, standards: number[]): number {
  const i = Math.min(standards.length - 1, Math.floor(rating / STEP));
  const lower = i === 0 ? 0 : standards[i - 1]!;
  return lower + (rating / STEP - i) * (standards[i]! - lower);
}

export const tierOf = (rating: number): Tier => TIERS.findLast((t) => rating >= t.from)!.tier;
export function nextTier(rating: number): { tier: Tier; at: number } | null {
  const next = TIERS.find((t) => t.from > rating);
  return next ? { tier: next.tier, at: next.from } : null;
}

/** How much more estimated 1RM the next tier takes at this bodyweight. Null at the top. */
export function poundsToNext({ e1rm, rating, bodyweight, standards, config }: {
  e1rm: number; rating: number; bodyweight: number | null; standards: number[]; config: Pick<RankConfig, 'exponent' | 'reference'>;
}): number | null {
  const next = nextTier(rating);
  if (!next) return null;
  const needed = weightFor(next.at, standards);
  return (bodyweight == null ? needed : needed / adjust(1, bodyweight, config)) - e1rm;
}

/** The 7-day average on that day. Without one, the last weigh-in before it, then the first after it. */
export function bodyweightOn(entries: Weighed[], date: string): number | null {
  const average = averageOn(entries, date);
  if (average != null) return average;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return (sorted.findLast((e) => e.date <= date) ?? sorted[0])?.weight ?? null;
}

/** One logged working set. `weight` is what was on the bar or belt, in pounds. */
export interface RankSet { liftId: string; sessionId: string; date: string; weight: number; reps: number }
export interface BestSet { weight: number; reps: number; date: string; e1rm: number; bodyweight: number | null }
export interface LiftRank { lift: Lift; rating: number | null; peak: number; peakDate: string; best: BestSet | null }
export interface Overall { rating: number | null; groups: number; peak: number | null; peakDate: string }
export interface Ranks { lifts: LiftRank[]; overall: Overall; needsBodyweight: boolean }

const whole = (n: number) => Math.floor(n + 1e-6);

export function computeRanks({ sets, bodyweights, config, today }: { sets: RankSet[]; bodyweights: Weighed[]; config: RankConfig; today: string }): Ranks {
  const needsBodyweight = !bodyweights.length && (config.exponent > 0 || sets.some((s) => LIFTS.find((l) => l.id === s.liftId)?.addBodyweight));
  const onDay = new Map<string, number | null>();
  const bodyweight = (date: string) => {
    if (!onDay.has(date)) onDay.set(date, bodyweightOn(bodyweights, date));
    return onDay.get(date)!;
  };

  // Every usable set with the rating it would earn on its own.
  const rated = LIFTS.flatMap((lift) => {
    const standards = lift[config.sex];
    if (!standards) return [];
    const list = sets.filter((s) => s.liftId === lift.id && s.reps >= 1 && s.reps <= MAX_REPS && s.date <= today).flatMap((s) => {
      const bw = bodyweight(s.date);
      if (bw == null && (config.exponent > 0 || lift.addBodyweight)) return [];
      const e1rm = epley(s.weight + (lift.addBodyweight ? bw! : 0), s.reps);
      if (e1rm <= 0) return [];
      const adjusted = bw == null ? e1rm : adjust(e1rm, bw, config);
      return [{ date: s.date, rating: whole(rate(adjusted, standards)), best: { weight: s.weight, reps: s.reps, date: s.date, e1rm, bodyweight: bw } }];
    });
    return list.length ? [{ lift, list }] : [];
  });
  type Rated = (typeof rated)[number];

  const bestAsOf = ({ list }: Rated, date: string) => {
    const from = addDays(date, -WINDOW_DAYS);
    return list.filter((s) => s.date > from && s.date <= date).reduce<Rated['list'][number] | null>((a, b) => (!a || b.best.e1rm > a.best.e1rm ? b : a), null);
  };
  const overallAsOf = (date: string) => {
    const groups = new Map<string, number>();
    for (const r of rated) {
      const now = r.lift.group && bestAsOf(r, date);
      if (now) groups.set(r.lift.group!, Math.max(groups.get(r.lift.group!) ?? 0, now.rating));
    }
    const total = [...groups.values()].reduce((a, b) => a + b, 0);
    return { groups: groups.size, rating: groups.size >= GROUPS_NEEDED ? whole(total / groups.size) : null };
  };

  // Peaks come from replaying the log, so deleting a mistyped set also removes its false peak.
  const dates = [...new Set(rated.flatMap((r) => r.list.map((s) => s.date)))].sort();
  const peakOver = (days: string[], at: (date: string) => number | null) => {
    let peak: number | null = null;
    let peakDate = '';
    for (const date of days) {
      const rating = at(date);
      if (rating != null && (peak == null || rating > peak)) { peak = rating; peakDate = date; }
    }
    return { peak, peakDate };
  };

  return {
    needsBodyweight,
    lifts: rated.map((r) => {
      const now = bestAsOf(r, today);
      const { peak, peakDate } = peakOver([...new Set(r.list.map((s) => s.date))].sort(), (d) => bestAsOf(r, d)?.rating ?? null);
      return { lift: r.lift, rating: now?.rating ?? null, best: now?.best ?? null, peak: peak ?? 0, peakDate };
    }),
    overall: { ...overallAsOf(today), ...peakOver([...new Set([...dates, today])], (d) => overallAsOf(d).rating) },
  };
}

export interface RankUp { name: string; from: Tier; to: Tier; rating: number }

/** Tiers crossed between two moments, overall first. A first rating is not a rank up. */
export function rankUps(before: Ranks, after: Ranks): RankUp[] {
  const crossed = (name: string, a: number | null | undefined, b: number | null): RankUp[] =>
    a != null && b != null && b > a && tierOf(a) !== tierOf(b) ? [{ name, from: tierOf(a), to: tierOf(b), rating: b }] : [];
  return [
    ...crossed('Overall', before.overall.rating, after.overall.rating),
    ...after.lifts.flatMap((l) => crossed(l.lift.name, before.lifts.find((x) => x.lift.id === l.lift.id)?.rating, l.rating)),
  ];
}
