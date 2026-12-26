import { PROGRESSION, type ProgressionConfig } from './config';
import { bestE1rm } from './e1rm';
import { snap, stepFrom, type Grid } from './loads';
import type { Performance, Recommendation, RecommendInput } from './types';

/*
 * Double progression inside each exercise's rep range, adjusted by reps in reserve.
 * Pure and deterministic: the same history always gives the same answer.
 * Rules are checked in this order: no history, deload, held steady, missed, topped, stalled, in range.
 */

/** Reps every set needs before weight goes up. Small lifts earn a big jump with extra reps. */
export function ceilingFor(weight: number, increment: number, repMax: number, cfg: ProgressionConfig = PROGRESSION): number {
  return increment > weight * cfg.bigStepShare + 1e-9 ? repMax + cfg.bigStepExtraReps : repMax;
}

/** The weight most sets were done at. A tie goes to the heavier one. */
export function sessionWeight(p: Performance): number {
  const counts = new Map<number, number>();
  for (const s of p.sets) counts.set(s.weight, (counts.get(s.weight) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
}

const sameRange = (p: Performance, i: RecommendInput) => (i.amrap ? p.amrap : !p.amrap && p.repMin === i.repMin && p.repMax === i.repMax);
/** The latest session from the rep range nearest to the one coming up. */
function closestRange(normal: Performance[], i: RecommendInput): Performance[] {
  const distance = (p: Performance) =>
    p.repMin == null || p.repMax == null || i.repMin == null || i.repMax == null ? Infinity : Math.abs(p.repMin - i.repMin) + Math.abs(p.repMax - i.repMax);
  // The list is newest first and the comparison is strict, so a tie keeps the newer session.
  const best = normal.reduce<Performance | null>((a, b) => (!a || distance(b) < distance(a) ? b : a), null);
  return best ? [best] : [];
}

const missedRange = (p: Performance, repMin: number) => p.sets.some((s) => s.reps < repMin);

/** A kept weight never creeps up: off-grid numbers round down, and one below the lightest step stays as it is. */
function keep(weight: number, grid: Grid): number {
  const down = snap(weight, grid, 'down');
  return down > 0 && down < weight ? down : weight;
}

/** A cut always removes at least one step, unless the weight is already at the bottom. */
function reduce(weight: number, grid: Grid, cfg: ProgressionConfig): number {
  const cut = snap(weight * (1 - cfg.reduction), grid);
  return cut < weight ? cut : Math.min(weight, stepFrom(weight, grid, -1));
}

/** Normal sessions in a row that missed the range. A lighter session after a cut starts a new count. */
function missesInARow(pool: Performance[], repMin: number): number {
  let n = 0;
  while (pool[n] && missedRange(pool[n]!, repMin) && (n === 0 || sessionWeight(pool[n - 1]!) >= sessionWeight(pool[n]!))) n++;
  return n;
}

/**
 * True when the last few sessions at one weight never beat an earlier one in total reps or estimated 1RM.
 * A rebuild starts a new count. Without that, a lift with no weight to take off would look stalled forever.
 */
function isStalled(pool: Performance[], cfg: ProgressionConfig): boolean {
  const rebuilt = pool.findIndex((p) => p.rebuild);
  const recent = pool.slice(0, rebuilt < 0 ? cfg.stallSessions : Math.min(cfg.stallSessions, rebuilt + 1)).reverse();
  if (recent.length < cfg.stallSessions) return false;
  const weight = sessionWeight(recent[0]!);
  if (recent.some((p) => sessionWeight(p) !== weight)) return false;
  const count = Math.min(...recent.map((p) => p.sets.length));
  const totals = recent.map((p) => p.sets.slice(0, count).reduce((n, s) => n + s.reps, 0));
  const maxes = recent.map((p) => bestE1rm(p.sets, cfg)?.value ?? 0);
  const improves = (list: number[]) => list.some((v, i) => i > 0 && v > Math.max(...list.slice(0, i)) + 1e-9);
  return !improves(totals) && !improves(maxes);
}

export function recommend(input: RecommendInput, cfg: ProgressionConfig = PROGRESSION): Recommendation {
  const { grid, sets } = input;
  const bodyweight = input.equipment === 'bodyweight';
  const each = <T>(fn: (i: number) => T): T[] => Array.from({ length: sets }, (_, i) => fn(i));
  const make = (r: Partial<Recommendation> & Pick<Recommendation, 'rule' | 'reason' | 'weight' | 'targets'>): Recommendation =>
    ({ stalled: false, suggestLoad: null, basis: null, ...r });

  const normal = input.history.filter((p) => !p.lowEnergy && !p.deload && p.sets.length > 0);
  const matching = normal.filter((p) => sameRange(p, input));
  // Heavy and light days of one lift each follow their own range. A new range starts from the closest one.
  const newRange = !matching.length;
  const pool = newRange ? closestRange(normal, input) : matching;
  const basis = pool[0] ?? null;

  if (input.amrap || input.repMin == null || input.repMax == null) {
    if (!basis) {
      return make({ rule: 'no-history', weight: bodyweight ? 0 : null, targets: each(() => null), reason: bodyweight ? 'First time. Do as many as you can with good form.' : 'First time. Pick a weight, then do as many reps as you can.' });
    }
    const easy = input.deload || input.lowEnergy;
    const reps = (i: number) => (basis.sets[i] ?? basis.sets.at(-1)!).reps + (easy ? 0 : cfg.repsUp);
    return make({
      rule: 'amrap', basis, weight: sessionWeight(basis), targets: each(reps),
      reason: easy ? 'Light day. Match last time and leave it there.' : 'As many reps as you can. Beat last time by one.',
    });
  }

  const { repMin, repMax } = input;
  const atMin = each(() => repMin);

  // Rule 1: no history.
  if (!basis) {
    return make(bodyweight
      ? { rule: 'no-history', weight: 0, targets: atMin, reason: `First time. Bodyweight only, aiming for ${repMin} reps a set.` }
      : { rule: 'no-history', weight: null, targets: atMin, reason: input.steady ? 'First time. Pick the weight you want. It stays there until you change it.' : `First time. Pick a weight you can lift ${repMin} times with about 2 left in the tank.` });
  }

  const last = sessionWeight(basis);

  // Rule 2: deload week.
  if (input.deload) {
    const weight = last === 0 ? 0 : Math.min(last, snap(last * cfg.deloadShare, grid));
    return make({ rule: 'deload', basis, weight, targets: atMin, reason: last === 0 ? `Deload week. Stop at ${repMin} reps.` : `Deload week: ${Math.round(cfg.deloadShare * 100)}% of ${last}, for ${repMin} reps.` });
  }

  const normalDay = normalRecommendation();
  if (!input.lowEnergy || normalDay.weight == null) return normalDay;
  // A low day never adds weight, but it does take a cut that was already due.
  return make({ rule: 'low-energy', basis, weight: Math.min(normalDay.weight, keep(last, grid)), targets: atMin, reason: `Low energy: same weight, stop at ${repMin} reps.` });

  function normalRecommendation(): Recommendation {
    const kept = keep(last, grid);
    const easy = basis!.rir != null && basis!.rir >= cfg.easyRir;
    const rounded = kept !== last ? ` ${last} rounds to ${kept}.` : '';

    if (input.steady) {
      return make({
        rule: 'steady', basis, weight: kept,
        targets: each((i) => Math.min(repMax, Math.max(repMin, (basis!.sets[i] ?? basis!.sets.at(-1)!).reps))),
        reason: last > 0 ? `Held steady: same weight and reps as last time. Go heavier when you want to.${rounded}` : 'Held steady: the same reps every time.',
      });
    }

    if (newRange && missedRange(basis!, repMin)) {
      return make({
        rule: 'new-range', basis, weight: bodyweight && last === 0 ? 0 : null, targets: atMin,
        reason: `New rep range. Last time was ${last} × ${basis!.sets[0]!.reps}. Pick a weight for ${repMin}, 2 in reserve.`,
      });
    }

    // Rule 3: missed the range.
    if (missedRange(basis!, repMin)) {
      if (missesInARow(pool, repMin) >= cfg.missesBeforeReduction) {
        const weight = last === 0 ? 0 : reduce(last, grid, cfg);
        return make({
          rule: 'missed-twice', basis, weight, targets: atMin,
          reason: weight < last ? `Under ${repMin} reps ${cfg.missesBeforeReduction} sessions running. Down from ${last} to ${weight}.` : `Under ${repMin} reps again. Build back up to ${repMin} a set.`,
        });
      }
      return make({
        rule: 'missed', basis, weight: kept, targets: each((i) => Math.max(repMin, (basis!.sets[i] ?? basis!.sets.at(-1)!).target ?? repMin)),
        reason: `A set fell under ${repMin} last time. Same weight, same targets.${rounded}`,
      });
    }

    const ceiling = ceilingFor(last, grid.increment, repMax, cfg);
    const full = basis!.sets.length >= basis!.plannedSets;
    const up = easy ? cfg.repsUpWhenEasy : cfg.repsUp;

    // Rule 4: topped the range. At bodyweight there is no weight to add, so it is a suggestion below.
    if (last > 0 && full && basis!.sets.every((s) => s.weight >= last && s.reps >= ceiling)) {
      const weight = stepFrom(last, grid, easy ? cfg.stepsUpWhenEasy : cfg.stepsUp);
      return make({
        rule: 'topped', basis, weight, targets: atMin,
        reason: newRange ? `New rep range. You did ${last} × ${basis!.sets.at(-1)!.reps}, so ${weight} for ${repMin}.` : `Every set hit ${ceiling}${easy ? ` with ${cfg.easyRir}+ to spare` : ''}. Up from ${last} to ${weight}, back to ${repMin} reps.`,
      });
    }

    // Rule 5: stalled.
    if (!newRange && isStalled(pool, cfg)) {
      const weight = last === 0 ? 0 : reduce(last, grid, cfg);
      return make({
        rule: 'stalled', stalled: true, basis, weight, targets: atMin,
        reason: `Stalled for ${cfg.stallSessions} sessions. ${weight < last ? `Down from ${last} to ${weight}` : `Back to ${repMin} reps`} to rebuild.`,
      });
    }

    // Rule 6: in the range.
    const cap = last > 0 ? ceiling : Infinity;
    const targets: number[] = [];
    for (let i = 0; i < sets; i++) {
      const s = basis!.sets[i];
      targets.push(!s ? (targets.at(-1) ?? repMin) : s.weight < last ? repMin : Math.max(repMin, Math.min(cap, s.reps + up)));
    }
    const suggestLoad = last === 0 && full && basis!.sets.every((s) => s.reps > repMax) ? grid.increment : null;
    return make({
      rule: 'in-range', basis, weight: kept, targets, suggestLoad,
      reason: newRange ? `New rep range. Your ${last} fits it, so stay there and add reps.${rounded}`
        : suggestLoad ? `Every set passed ${repMax}. Try adding ${suggestLoad}, or keep adding reps.`
        : easy ? `You had ${cfg.easyRir}+ to spare. Add ${up} reps to each set.${rounded}`
        : `In range. Add ${up === 1 ? 'a rep' : `${up} reps`} to each set.${rounded}`,
    });
  }
}
