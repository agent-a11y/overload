import type { Muscle, Sex } from '../db/types';
import { addDays } from '../lib/dates';
import { averageOn, type Weighed } from './bodyweight';
import { epley } from './e1rm';
import type { Standard, StandardKind } from './standards';

/*
 * Strength ranks. They read the log and never feed back into the progression engine.
 * A set gets a rating from 0 to 3000 against its exercise's standard. A lift is its best set of the
 * last 8 weeks, a muscle its two best lifts, and the overall rank the average of the muscles.
 */

export type Tier = 'Iron' | 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
export const TIERS: { tier: Tier; from: number }[] = [
  { tier: 'Iron', from: 0 }, { tier: 'Bronze', from: 500 }, { tier: 'Silver', from: 1000 },
  { tier: 'Gold', from: 1500 }, { tier: 'Platinum', from: 2000 }, { tier: 'Diamond', from: 2500 },
];
const PER_LEVEL = 500;
const TOP = 3000;
const WINDOW_DAYS = 56;
const LIFTS_PER_MUSCLE = 2;
export const MUSCLES_NEEDED = 5;
/** Above this many reps each extra one counts half, and past the last one not at all. */
const FULL_REPS = 10;
const LAST_REP = 20;
/** Reps past the plan that still make a target for today. */
const REACH = 3;
/** Default reference bodyweight in pounds. */
export const REFERENCE: Record<Sex, number> = { men: 170, women: 145 };

export interface Step { index: number; tier: Tier; division: 'III' | 'II' | 'I'; label: string; from: number }
/** Iron III up to Diamond I: three steps to a tier. */
export const STEPS: Step[] = TIERS.flatMap(({ tier, from }, t) =>
  (['III', 'II', 'I'] as const).map((division, d) => ({ index: t * 3 + d, tier, division, label: `${tier} ${division}`, from: from + Math.ceil((d * PER_LEVEL) / 3) })));
export const stepOf = (rating: number): Step => STEPS.findLast((s) => rating >= s.from) ?? STEPS[0]!;
export const nextStep = (rating: number): Step | null => STEPS[stepOf(rating).index + 1] ?? null;
export const tierOf = (rating: number): Tier => stepOf(rating).tier;

export const GROUPS = [
  { id: 'chest', name: 'Chest', muscles: ['chest'] },
  { id: 'back', name: 'Back', muscles: ['lats', 'upper back', 'traps', 'lower back'] },
  { id: 'shoulders', name: 'Shoulders', muscles: ['front delts', 'side delts', 'rear delts'] },
  { id: 'biceps', name: 'Biceps', muscles: ['biceps'] },
  { id: 'triceps', name: 'Triceps', muscles: ['triceps'] },
  { id: 'forearms', name: 'Forearms', muscles: ['forearms'] },
  { id: 'abs', name: 'Abs', muscles: ['abs'] },
  { id: 'quads', name: 'Quads', muscles: ['quads', 'adductors'] },
  { id: 'hamstrings', name: 'Hamstrings', muscles: ['hamstrings'] },
  { id: 'glutes', name: 'Glutes', muscles: ['glutes'] },
  { id: 'calves', name: 'Calves', muscles: ['calves'] },
] as const satisfies readonly { id: string; name: string; muscles: readonly Muscle[] }[];
export type MuscleGroup = (typeof GROUPS)[number]['id'];
const groupByMuscle = new Map<Muscle, MuscleGroup>(GROUPS.flatMap((g) => g.muscles.map((m) => [m, g.id] as const)));
export const groupOf = (muscle: Muscle): MuscleGroup => groupByMuscle.get(muscle)!;
export const groupName = (id: MuscleGroup): string => GROUPS.find((g) => g.id === id)!.name;

export interface RankConfig {
  sex: Sex;
  exponent: number;
  /** Reference bodyweight in pounds. */
  reference: number;
}
type Adjustment = Pick<RankConfig, 'exponent' | 'reference'>;

export const adjust = (value: number, bodyweight: number, { exponent, reference }: Adjustment): number => value * (reference / bodyweight) ** exponent;

/** Straight lines through 0 and the five levels, on past Elite at the last slope, up to the cap. */
export function rate(value: number, levels: number[]): number {
  let lower = 0;
  for (const [i, upper] of levels.entries()) {
    if (value <= upper || i === levels.length - 1) return Math.min(TOP, Math.max(0, PER_LEVEL * (i + (value - lower) / (upper - lower))));
    lower = upper;
  }
  return 0;
}

/** Turns a rating back into the value that earns it. */
function valueFor(rating: number, levels: number[]): number {
  const i = Math.min(levels.length - 1, Math.floor(rating / PER_LEVEL));
  const lower = i === 0 ? 0 : levels[i - 1]!;
  return lower + (rating / PER_LEVEL - i) * (levels[i]! - lower);
}

/** Estimated one-rep max for ranking. High-rep sets count, but each rep past 10 proves less. */
export function rankMax(weight: number, reps: number): number {
  if (reps <= FULL_REPS) return epley(weight, reps);
  return epley(weight, FULL_REPS) + (weight * (Math.min(reps, LAST_REP) - FULL_REPS)) / 60;
}

/** What a set is worth on its standard's own scale. Null when it cannot be known without a bodyweight. */
export function valueOf(kind: StandardKind, { weight, reps }: { weight: number; reps: number }, bodyweight: number | null): number | null {
  switch (kind) {
    case 'load': return rankMax(weight, reps);
    case 'distance': return weight;
    // Weight held while doing reps counts as a share of your own.
    case 'reps': return bodyweight == null ? reps : reps * (1 + weight / bodyweight);
    case 'bodyweight': return bodyweight == null ? null : rankMax(bodyweight + weight, reps);
    case 'assisted': return bodyweight == null ? null : rankMax(Math.max(0, bodyweight - weight), reps);
  }
}

const whole = (n: number) => Math.floor(n + 1e-6);

/** Reps are the same for everyone. Weights are adjusted for bodyweight. Null when it is needed and missing. */
function ratingOf(standard: Standard, set: { weight: number; reps: number }, bodyweight: number | null, config: Adjustment): number | null {
  const value = valueOf(standard.kind, set, bodyweight);
  if (value == null || value <= 0) return null;
  if (standard.kind === 'reps' || config.exponent === 0) return whole(rate(value, standard.levels));
  return bodyweight == null ? null : whole(rate(adjust(value, bodyweight, config), standard.levels));
}

const unadjusted = (value: number, standard: Standard, bodyweight: number | null, config: Adjustment): number =>
  standard.kind === 'reps' || bodyweight == null ? value : value / adjust(1, bodyweight, config);

/** How much more a step takes at this bodyweight, on the standard's own scale: pounds of one-rep max, or reps. */
export function moreFor(step: Step, value: number, standard: Standard, bodyweight: number | null, config: Adjustment): number {
  return unadjusted(valueFor(step.from, standard.levels), standard, bodyweight, config) - value;
}

/** The value where Gold starts for you: the number to check when a machine feels off. */
export const goldAt = (standard: Standard, bodyweight: number | null, config: Adjustment): number => unadjusted(standard.levels[2]!, standard, bodyweight, config);

export interface Target { weight: number; reps: number; step: Step }
/**
 * A set at this weight that moves the lift up today: the highest step the planned reps reach, with the
 * fewest reps in the rep range that reach it, or the next step when it is only a few reps past the plan.
 */
export function targetFor({ standard, rating, weight, reps, repMin, bodyweight, config }: {
  standard: Standard; rating: number; weight: number; reps: number; repMin?: number | null; bodyweight: number | null; config: Adjustment;
}): Target | null {
  const reached = (r: number) => stepFor(standard, { weight, reps: r }, bodyweight, config);
  const planned = reached(reps)?.index ?? -1;
  const goal = Math.max(planned, stepOf(rating).index + 1);
  for (let r = Math.max(1, Math.min(repMin ?? 1, reps)); r <= reps + REACH; r++) {
    const step = reached(r);
    if (step && step.index >= goal) return { weight, reps: r, step };
  }
  return null;
}

/** What a set moves in all, to compare how hard two sets are. Null for exercises counted in reps or distance. */
function loadOf(kind: StandardKind, weight: number, bodyweight: number | null): number | null {
  if (kind === 'load') return weight;
  if (bodyweight == null || kind === 'reps' || kind === 'distance') return null;
  return kind === 'bodyweight' ? bodyweight + weight : Math.max(0, bodyweight - weight);
}

/**
 * The next step up with the next weight instead, for when more reps at the planned one do not get there:
 * each rep past 10 proves less, so a little more weight can be the easier way. It stays inside the rep
 * range, and is never harder than the extra reps that `targetFor` allows.
 */
export function nextWeightTarget({ standard, rating, weight, reps, next, repMin, repMax, bodyweight, config }: {
  standard: Standard; rating: number; weight: number; reps: number; next: number; repMin: number; repMax: number; bodyweight: number | null; config: Adjustment;
}): Target | null {
  const planned = loadOf(standard.kind, weight, bodyweight);
  const load = loadOf(standard.kind, next, bodyweight);
  if (planned == null || load == null) return null;
  const hardest = epley(planned, reps + REACH) + 1e-6;
  const goal = stepOf(rating).index + 1;
  for (let r = repMin; r <= repMax && epley(load, r) <= hardest; r++) {
    const step = stepFor(standard, { weight: next, reps: r }, bodyweight, config);
    if (step && step.index >= goal) return { weight: next, reps: r, step };
  }
  return null;
}

/** The step one set earns on its own. */
export function stepFor(standard: Standard, set: { weight: number; reps: number }, bodyweight: number | null, config: Adjustment): Step | null {
  const rating = ratingOf(standard, set, bodyweight, config);
  return rating == null ? null : stepOf(rating);
}

/** The 7-day average on that day. Without one, the last weigh-in before it, then the first after it. */
export function bodyweightOn(entries: Weighed[], date: string): number | null {
  const average = averageOn(entries, date);
  if (average != null) return average;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return (sorted.findLast((e) => e.date <= date) ?? sorted[0])?.weight ?? null;
}

/** One logged working set. `weight` is what was on the bar, stack or belt, in pounds. */
export interface RankSet { liftId: string; date: string; weight: number; reps: number }
/** An exercise with a standard. */
export interface RankLift { id: string; group: MuscleGroup; standard: Standard }
export interface BestSet { weight: number; reps: number; date: string; value: number; bodyweight: number | null }
export interface LiftRank { id: string; group: MuscleGroup; rating: number | null; peak: number; peakDate: string; best: BestSet | null }
export interface MuscleRank {
  group: MuscleGroup; rating: number | null; peak: number; peakDate: string;
  /** The lifts behind the rating, best first. */
  lifts: string[];
}
export interface Overall { rating: number | null; muscles: number; peak: number | null; peakDate: string }
export interface Ranks { lifts: LiftRank[]; muscles: MuscleRank[]; overall: Overall; needsBodyweight: boolean }

const mean = (list: number[]) => whole(list.reduce((a, b) => a + b, 0) / list.length);

/**
 * Ranks as of a day. Peaks come from replaying the log, so deleting a mistyped set also removes its
 * false peak. Walks the days on which something can change, which are training days and the days a set
 * turns 8 weeks old, and keeps the best of the last 8 weeks for each lift.
 */
export function computeRanks({ sets, lifts, bodyweights, config, today }: { sets: RankSet[]; lifts: RankLift[]; bodyweights: Weighed[]; config: RankConfig; today: string }): Ranks {
  const byId = new Map(lifts.map((l) => [l.id, l]));
  const usable = sets.filter((s) => byId.has(s.liftId) && s.reps >= 1 && s.date <= today);
  const onDay = new Map<string, number | null>();
  const bodyweight = (date: string) => {
    if (!onDay.has(date)) onDay.set(date, bodyweightOn(bodyweights, date));
    return onDay.get(date)!;
  };

  // The best set of each lift on each day.
  interface Day { date: string; rating: number; best: BestSet }
  const daily = new Map<string, Map<string, Day>>();
  for (const s of usable) {
    const { standard } = byId.get(s.liftId)!;
    const bw = bodyweight(s.date);
    const rating = ratingOf(standard, s, bw, config);
    if (rating == null) continue;
    const days = daily.get(s.liftId) ?? daily.set(s.liftId, new Map()).get(s.liftId)!;
    const value = valueOf(standard.kind, s, bw)!;
    const seen = days.get(s.date);
    if (!seen || rating > seen.rating || (rating === seen.rating && value > seen.best.value)) {
      days.set(s.date, { date: s.date, rating, best: { weight: s.weight, reps: s.reps, date: s.date, value, bodyweight: bw } });
    }
  }

  const tracks = [...daily].map(([id, days]) => ({
    lift: byId.get(id)!, days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    next: 0,
    // Days that can still be the best of the window, strongest first. Older and weaker ones never can.
    window: [] as Day[],
    peak: -1, peakDate: '',
  }));
  const muscles = new Map<MuscleGroup, { rating: number | null; peak: number; peakDate: string; lifts: string[] }>();
  const overall: Overall = { rating: null, muscles: 0, peak: null, peakDate: '' };

  const training = [...new Set(tracks.flatMap((t) => t.days.map((d) => d.date)))];
  // An average can rise when its weaker part drops out, so those days count for peaks too.
  for (const date of [...new Set([...training, ...training.map((d) => addDays(d, WINDOW_DAYS)), today])].filter((d) => d <= today).sort()) {
    const from = addDays(date, -WINDOW_DAYS);
    const now = new Map<MuscleGroup, { id: string; rating: number }[]>();
    for (const t of tracks) {
      for (; t.next < t.days.length && t.days[t.next]!.date <= date; t.next++) {
        const day = t.days[t.next]!;
        while (t.window.length && t.window.at(-1)!.rating <= day.rating) t.window.pop();
        t.window.push(day);
      }
      while (t.window.length && t.window[0]!.date <= from) t.window.shift();
      const best = t.window[0];
      if (!best) continue;
      if (best.rating > t.peak) { t.peak = best.rating; t.peakDate = date; }
      (now.get(t.lift.group) ?? now.set(t.lift.group, []).get(t.lift.group)!).push({ id: t.lift.id, rating: best.rating });
    }
    for (const m of muscles.values()) { m.rating = null; m.lifts = []; }
    for (const [group, list] of now) {
      const top = list.sort((a, b) => b.rating - a.rating).slice(0, LIFTS_PER_MUSCLE);
      const rating = mean(top.map((l) => l.rating));
      const m = muscles.get(group) ?? muscles.set(group, { rating, peak: -1, peakDate: '', lifts: [] }).get(group)!;
      m.rating = rating;
      m.lifts = top.map((l) => l.id);
      if (rating > m.peak) { m.peak = rating; m.peakDate = date; }
    }
    overall.muscles = now.size;
    overall.rating = now.size >= MUSCLES_NEEDED ? mean([...muscles.values()].flatMap((m) => m.rating ?? [])) : null;
    if (overall.rating != null && (overall.peak == null || overall.rating > overall.peak)) { overall.peak = overall.rating; overall.peakDate = date; }
  }

  return {
    needsBodyweight: !bodyweights.length && usable.some((s) => { const { kind } = byId.get(s.liftId)!.standard; return kind !== 'reps' && (config.exponent > 0 || kind === 'bodyweight' || kind === 'assisted'); }),
    lifts: tracks.map((t) => ({ id: t.lift.id, group: t.lift.group, rating: t.window[0]?.rating ?? null, best: t.window[0]?.best ?? null, peak: t.peak, peakDate: t.peakDate })),
    muscles: GROUPS.flatMap((g) => { const m = muscles.get(g.id); return m ? [{ group: g.id, ...m }] : []; }),
    overall,
  };
}

export interface RankUp {
  kind: 'overall' | 'muscle' | 'lift';
  /** "overall", a muscle group or an exercise. */
  id: string;
  /** Null when it is ranked for the first time. */
  from: Step | null;
  to: Step;
  rating: number;
}

/**
 * Steps climbed between two moments: overall, then muscles, then lifts, highest first. A muscle or the
 * overall rank also counts when it is placed for the first time. Coming back after a long break does not.
 */
export function rankUps(before: Ranks, after: Ranks): RankUp[] {
  const moved = (kind: RankUp['kind'], id: string, was: { rating: number | null; peak: number | null } | undefined, rating: number | null): RankUp[] => {
    if (rating == null) return [];
    const to = stepOf(rating);
    if (was?.rating != null) return to.index > stepOf(was.rating).index ? [{ kind, id, from: stepOf(was.rating), to, rating }] : [];
    return kind !== 'lift' && was?.peak == null ? [{ kind, id, from: null, to, rating }] : [];
  };
  const highest = (list: RankUp[]) => list.sort((a, b) => b.rating - a.rating);
  return [
    ...moved('overall', 'overall', before.overall, after.overall.rating),
    ...highest(after.muscles.flatMap((m) => moved('muscle', m.group, before.muscles.find((x) => x.group === m.group), m.rating))),
    ...highest(after.lifts.flatMap((l) => moved('lift', l.id, before.lifts.find((x) => x.id === l.id), l.rating))),
  ];
}
