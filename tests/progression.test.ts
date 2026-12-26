import { describe, expect, test } from 'vitest';
import type { Grid } from '../src/engine/loads';
import { ceilingFor, recommend } from '../src/engine/progression';
import type { Performance, RecommendInput } from '../src/engine/types';

const barbell: Grid = { increment: 5, min: 45, barbell: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] } };
const dumbbell: Grid = { increment: 5, min: 5, barbell: null };
const added: Grid = { increment: 5, min: 0, barbell: null };

/** A past session: weight, reps per set. */
const did = (weight: number, reps: number[], more: Partial<Performance> = {}): Performance => ({
  sessionId: 's', date: '2026-12-01', lowEnergy: false, deload: false, repMin: 8, repMax: 12, amrap: false,
  plannedSets: reps.length, sets: reps.map((r) => ({ weight, reps: r, target: 8 })), rir: null, rebuild: false, ...more,
});
/** History is newest first. */
const next = (history: Performance[], more: Partial<RecommendInput> = {}) => recommend({
  equipment: 'barbell', grid: barbell, repMin: 8, repMax: 12, amrap: false, sets: 3, deload: false, lowEnergy: false, steady: false, history, ...more,
});

describe('rule 1: no history', () => {
  test('gives no weight and asks for one at the rep minimum with 2 in reserve', () => {
    const r = next([]);
    expect(r).toMatchObject({ rule: 'no-history', weight: null, targets: [8, 8, 8], stalled: false });
    expect(r.reason).toMatch(/8/);
    expect(r.reason).toMatch(/2/);
  });
  test('low-energy and deload sessions alone are not a normal history', () => {
    expect(next([did(185, [10, 10, 10], { lowEnergy: true })]).rule).toBe('no-history');
    expect(next([did(110, [8, 8, 8], { deload: true })]).rule).toBe('no-history');
  });
});

describe('rule 2: deload week', () => {
  test('60% of the last normal weight at the rep minimum, with the sets in the program', () => {
    const r = next([did(185, [12, 12, 12], { rir: 3 })], { deload: true, sets: 2 });
    expect(r).toMatchObject({ rule: 'deload', weight: 110, targets: [8, 8] }); // 111 rounds to 110
  });
  test('comes before a missed range or a stall', () => {
    expect(next([did(185, [6, 6, 6]), did(185, [6, 6, 6])], { deload: true }).rule).toBe('deload');
  });
  test('ignores the deload itself when the next normal week starts', () => {
    expect(next([did(110, [8, 8], { deload: true }), did(185, [9, 9, 9])])).toMatchObject({ rule: 'in-range', weight: 185, targets: [10, 10, 10] });
  });
});

describe('rule 3: missed the range', () => {
  const missed = did(185, [9, 8, 7], { sets: [9, 8, 7].map((reps, i) => ({ weight: 185, reps, target: [10, 9, 8][i]! })) });
  test('one set below the minimum keeps the weight and repeats the same targets', () => {
    expect(next([missed])).toMatchObject({ rule: 'missed', weight: 185, targets: [10, 9, 8] });
  });
  test('two normal sessions in a row reduce the weight by 10% at the rep minimum', () => {
    expect(next([missed, missed])).toMatchObject({ rule: 'missed-twice', weight: 165, targets: [8, 8, 8] }); // 166.5 rounds to 165
  });
  test('a good session in between resets the count', () => {
    expect(next([missed, did(185, [8, 8, 8]), missed]).rule).toBe('missed');
  });
  test('a low-energy session in between neither counts nor resets', () => {
    expect(next([missed, did(185, [8, 8], { lowEnergy: true }), missed]).rule).toBe('missed-twice');
  });
  test('a miss right after a reduction is a first miss, not a second one', () => {
    expect(next([did(165, [8, 7, 7]), did(185, [7, 7, 7]), did(185, [7, 7, 7])])).toMatchObject({ rule: 'missed', weight: 165 });
  });
  test('a miss after going heavier still counts as the second', () => {
    expect(next([did(190, [7, 7, 6]), did(185, [8, 7, 7])]).rule).toBe('missed-twice');
  });
  test('10% always removes at least one step, even on light weights', () => {
    const light = did(20, [7, 7, 7]);
    expect(next([light, light], { equipment: 'dumbbell', grid: dumbbell }).weight).toBe(15);
  });
  test('comes before topping the range', () => {
    expect(next([did(185, [15, 15, 7], { rir: 4 })]).rule).toBe('missed');
  });
});

describe('rule 4: topped the range', () => {
  test('every set at the maximum adds one step and resets to the minimum', () => {
    expect(next([did(185, [12, 12, 12], { rir: 1 })])).toMatchObject({ rule: 'topped', weight: 190, targets: [8, 8, 8] });
  });
  test('8 then 10 then 12 then 5 lb more: the manual habit still works', () => {
    expect(next([did(185, [12, 12, 12])])).toMatchObject({ weight: 190, targets: [8, 8, 8] });
  });
  test('two steps when the last set had 3 or more in reserve', () => {
    expect(next([did(185, [12, 12, 12], { rir: 3 })]).weight).toBe(195);
    expect(next([did(185, [12, 12, 12], { rir: 4 })]).weight).toBe(195);
    expect(next([did(185, [12, 12, 12], { rir: 2 })]).weight).toBe(190);
  });
  test('one set short of the maximum is not topped', () => {
    expect(next([did(185, [12, 12, 11])]).rule).toBe('in-range');
  });
  test('a session cut short is not topped, whatever the logged sets show', () => {
    expect(next([did(185, [12, 12], { plannedSets: 3 })]).rule).toBe('in-range');
  });
  test('a set done lighter than the rest does not count as topped', () => {
    expect(next([did(185, [12, 12, 12], { sets: [[185, 12], [185, 12], [165, 12]].map(([weight, reps]) => ({ weight: weight!, reps: reps!, target: 8 })) })]).rule).toBe('in-range');
  });
});

describe('the ceiling on small lifts', () => {
  test('is the rep maximum plus 3 when one step is over 10% of the weight', () => {
    expect(ceilingFor(45, 5, 12)).toBe(15); // 11.1%
    expect(ceilingFor(50, 5, 12)).toBe(12); // exactly 10% is not more than 10%
    expect(ceilingFor(185, 5, 12)).toBe(12);
  });
  test('so 25 lb at 12 reps keeps building, and moves up at 15', () => {
    const light = { equipment: 'dumbbell' as const, grid: dumbbell };
    expect(next([did(25, [12, 12, 12])], light)).toMatchObject({ rule: 'in-range', weight: 25, targets: [13, 13, 13] });
    expect(next([did(25, [15, 15, 15])], light)).toMatchObject({ rule: 'topped', weight: 30, targets: [8, 8, 8] });
  });
});

describe('rule 5: stalled', () => {
  test('three normal sessions with no more reps flag the lift and take 10% off', () => {
    const r = next([did(185, [10, 9, 9]), did(185, [10, 9, 9]), did(185, [10, 9, 9])]);
    expect(r).toMatchObject({ rule: 'stalled', stalled: true, weight: 165, targets: [8, 8, 8] });
  });
  test('two sessions are not enough', () => {
    expect(next([did(185, [10, 9, 9]), did(185, [10, 9, 9])]).rule).toBe('in-range');
  });
  test('more total reps is progress', () => {
    expect(next([did(185, [10, 10, 9]), did(185, [10, 9, 9]), did(185, [10, 9, 9])]).rule).toBe('in-range');
  });
  test('a better estimated 1RM is progress even with fewer total reps', () => {
    expect(next([did(185, [11, 8, 8]), did(185, [10, 9, 9]), did(185, [10, 9, 9])]).rule).toBe('in-range');
  });
  test('getting back to where you started is not progress', () => {
    expect(next([did(185, [10, 9, 9]), did(185, [9, 9, 8]), did(185, [10, 9, 9])]).rule).toBe('stalled');
  });
  test('low-energy and deload sessions are not part of the count', () => {
    const easy = did(185, [8, 8], { lowEnergy: true });
    expect(next([did(185, [10, 9, 9]), easy, did(185, [10, 9, 9])]).rule).toBe('in-range');
    expect(next([did(185, [10, 9, 9]), easy, did(185, [10, 9, 9]), did(185, [10, 9, 9])]).rule).toBe('stalled');
  });
  test('a new weight starts a new count, so a lift that just went up is not stalled', () => {
    expect(next([did(190, [8, 8, 8]), did(190, [8, 8, 8]), did(185, [12, 12, 12])]).rule).toBe('in-range');
  });
  test('and neither is one that was just reduced', () => {
    expect(next([did(165, [8, 8, 8]), did(185, [10, 9, 9]), did(185, [10, 9, 9]), did(185, [10, 9, 9])]).rule).toBe('in-range');
  });
  test('doing fewer sets is compared set for set', () => {
    expect(next([did(185, [10, 10]), did(185, [10, 9, 9]), did(185, [10, 9, 9])]).rule).toBe('in-range');
  });
});

describe('rule 6: in the range', () => {
  test('keeps the weight and adds a rep to each set', () => {
    expect(next([did(185, [10, 9, 8])])).toMatchObject({ rule: 'in-range', weight: 185, targets: [11, 10, 9] });
  });
  test('adds two when the last set had 3 or more in reserve', () => {
    expect(next([did(185, [10, 9, 8], { rir: 3 })]).targets).toEqual([12, 11, 10]);
  });
  test('never past the ceiling', () => {
    expect(next([did(185, [12, 11, 11], { rir: 4 })]).targets).toEqual([12, 12, 12]);
  });
  test('an extra set gets the last set’s target', () => {
    expect(next([did(185, [10, 9, 8])], { sets: 5 }).targets).toEqual([11, 10, 9, 9, 9]);
  });
  test('a set done lighter than the working weight aims for the minimum at the working weight', () => {
    const mixed = did(185, [10, 9, 9], { sets: [{ weight: 185, reps: 10, target: 8 }, { weight: 185, reps: 9, target: 8 }, { weight: 155, reps: 11, target: 8 }] });
    expect(next([mixed])).toMatchObject({ weight: 185, targets: [11, 10, 8] });
  });
});

test('when a session was split evenly between two weights, the heavier one counts', () => {
  const split = did(185, [10, 9, 10, 9], { sets: [[165, 10], [165, 9], [185, 10], [185, 9]].map(([weight, reps]) => ({ weight: weight!, reps: reps!, target: 8 })) });
  expect(next([split], { sets: 4 })).toMatchObject({ weight: 185, targets: [8, 8, 11, 10] });
});

describe('low energy', () => {
  test('keeps the weight and aims for the rep minimum', () => {
    expect(next([did(185, [10, 9, 9])], { lowEnergy: true, sets: 2 })).toMatchObject({ rule: 'low-energy', weight: 185, targets: [8, 8] });
  });
  test('does not add weight on a low day, even after topping the range', () => {
    expect(next([did(185, [12, 12, 12])], { lowEnergy: true }).weight).toBe(185);
  });
  test('still takes a reduction that was due', () => {
    expect(next([did(185, [7, 7, 7]), did(185, [7, 7, 7])], { lowEnergy: true }).weight).toBe(165);
  });
  test('a deload week keeps its deload weight', () => {
    expect(next([did(185, [10, 9, 9])], { lowEnergy: true, deload: true }).weight).toBe(110);
  });
});

describe('AMRAP', () => {
  const amrap = { amrap: true, repMin: null, repMax: null };
  const last = did(25, [14, 11, 9], amrap);
  test('aims for one more rep per set and never changes the weight', () => {
    expect(next([last], { ...amrap, equipment: 'bodyweight', grid: added })).toMatchObject({ rule: 'amrap', weight: 25, targets: [15, 12, 10] });
    expect(next([{ ...last, rir: 4 }, last, last], { ...amrap, grid: added, equipment: 'bodyweight' }).weight).toBe(25);
  });
  test('keeps the weight in a deload week too, without asking for more reps', () => {
    expect(next([last], { ...amrap, equipment: 'bodyweight', grid: added, deload: true })).toMatchObject({ weight: 25, targets: [14, 11, 9] });
  });
  test('the first time has no target', () => {
    expect(next([], { ...amrap, equipment: 'bodyweight', grid: added })).toMatchObject({ rule: 'no-history', weight: 0, targets: [null, null, null] });
  });
});

describe('bodyweight exercises', () => {
  const body = { equipment: 'bodyweight' as const, grid: added };
  test('start with no added load', () => {
    expect(next([], body)).toMatchObject({ rule: 'no-history', weight: 0, targets: [8, 8, 8] });
  });
  test('progress by reps while the added load is 0', () => {
    expect(next([did(0, [10, 9, 8])], body)).toMatchObject({ weight: 0, targets: [11, 10, 9], suggestLoad: null });
  });
  test('suggest load only once every set passes the rep maximum', () => {
    expect(next([did(0, [12, 12, 12])], body)).toMatchObject({ weight: 0, targets: [13, 13, 13], suggestLoad: null });
    const r = next([did(0, [14, 13, 13])], body);
    expect(r).toMatchObject({ weight: 0, suggestLoad: 5, targets: [15, 14, 14] });
    expect(r.reason).toMatch(/12/);
  });
  test('never add load on their own, however high the reps go', () => {
    expect(next([did(0, [20, 18, 16])], body)).toMatchObject({ weight: 0, suggestLoad: 5, targets: [21, 19, 17] });
  });
  test('follow the normal rules once load is added', () => {
    expect(next([did(60, [12, 12, 12])], body)).toMatchObject({ rule: 'topped', weight: 65 });
  });
  test('missing the range twice at 0 load repeats, because there is nothing to take off', () => {
    expect(next([did(0, [7, 6, 5]), did(0, [7, 6, 5])], body)).toMatchObject({ weight: 0, targets: [8, 8, 8] });
  });
});

describe('the same exercise in two rep ranges', () => {
  const heavy = (weight: number, reps: number[]) => did(weight, reps, { repMin: 4, repMax: 6 });
  test('each range follows its own last session', () => {
    const history = [heavy(225, [5, 5, 5]), did(185, [10, 9, 9])];
    expect(next(history)).toMatchObject({ rule: 'in-range', weight: 185, targets: [11, 10, 10] });
    expect(next(history, { repMin: 4, repMax: 6 })).toMatchObject({ weight: 225, targets: [6, 6, 6] });
  });
  test('a heavy day does not count as missing the range of the light day', () => {
    expect(next([heavy(225, [5, 5, 5]), heavy(225, [5, 4, 4]), did(185, [10, 9, 9])]).weight).toBe(185);
  });
  test('a new range uses the old weight when your reps already fit it', () => {
    // 8-12 changes to 6-8: ten reps is over the top of the new range, so add weight.
    expect(next([did(185, [10, 9, 9])], { repMin: 6, repMax: 8 })).toMatchObject({ rule: 'topped', weight: 190, targets: [6, 6, 6] });
  });
  test('a new range starts from the closest range you have trained, not the latest session', () => {
    // Newest is the 8-12 day, but 6-8 is the better guide to 4-6.
    const history = [did(170, [12, 12, 12]), did(185, [8, 8, 8], { repMin: 6, repMax: 8 })];
    expect(next(history, { repMin: 4, repMax: 6 })).toMatchObject({ rule: 'topped', weight: 190, targets: [4, 4, 4] });
    expect(next([heavy(225, [5, 5, 5]), did(170, [10, 9, 9])], { repMin: 8, repMax: 10 })).toMatchObject({ rule: 'in-range', weight: 170, targets: [10, 10, 10] });
  });
  test('and says that the range is new', () => {
    const r = next([did(185, [8, 8, 8], { repMin: 6, repMax: 8 })], { repMin: 4, repMax: 6 });
    expect(r.reason).toMatch(/^New rep range/);
    expect(r.reason).toContain('185');
    expect(next([did(185, [9, 9, 9], { repMin: 8, repMax: 12 })], { repMin: 8, repMax: 10 }).reason).toMatch(/^New rep range/);
  });
  test('and asks for a weight when the old reps are too few to judge it', () => {
    const r = next([heavy(225, [5, 5, 5])]);
    expect(r).toMatchObject({ rule: 'new-range', weight: null, targets: [8, 8, 8] });
    expect(r.reason).toContain('225');
  });
});

describe('rounding', () => {
  test('a kept weight that is off the grid rounds down, never up', () => {
    // 43 is nearer to 45, but keeping a weight must not quietly add to it.
    expect(next([did(43, [10, 9, 9])], { equipment: 'machine', grid: dumbbell }).weight).toBe(40);
  });
  test('a barbell weight is always loadable', () => {
    const noSmall: Grid = { increment: 5, min: 45, barbell: { bar: 45, plates: [45, 25, 10, 5] } };
    expect(next([did(185, [12, 12, 12])], { grid: noSmall }).weight).toBe(195);
  });
});

test('every recommendation has a one-line reason', () => {
  const cases = [
    next([]), next([did(185, [12, 12, 12])]), next([did(185, [12, 12, 12], { rir: 4 })]), next([did(185, [10, 9, 9])]), next([did(185, [7, 7, 7])]),
    next([did(185, [7, 7, 7]), did(185, [7, 7, 7])]), next([did(185, [9, 9, 9]), did(185, [9, 9, 9]), did(185, [9, 9, 9])]),
    next([did(185, [9, 9, 9])], { deload: true }), next([did(185, [9, 9, 9])], { lowEnergy: true }), next([did(25, [15, 15, 15])], { grid: dumbbell, equipment: 'dumbbell' }),
  ];
  for (const r of cases) {
    expect(r.reason.length, r.rule).toBeGreaterThan(10);
    expect(r.reason.length, r.reason).toBeLessThanOrEqual(90);
    expect(r.reason).not.toContain('\n');
  }
  expect(new Set(cases.map((r) => r.reason)).size).toBe(cases.length);
});

test('the same history always gives the same answer', () => {
  const h = [did(185, [10, 9, 9]), did(180, [12, 12, 12])];
  expect(next(h)).toEqual(next(structuredClone(h)));
});

describe('a stall that cannot take weight off', () => {
  const pullUp = { equipment: 'bodyweight', grid: added } as const;
  const flat = [did(0, [10, 9, 8]), did(0, [10, 9, 8]), did(0, [10, 9, 8])];
  test('goes back to the rep minimum once', () => {
    expect(next(flat, pullUp)).toMatchObject({ rule: 'stalled', weight: 0, targets: [8, 8, 8] });
  });
  test('then builds up again instead of repeating the minimum', () => {
    expect(next([did(0, [8, 8, 8], { rebuild: true }), ...flat], pullUp)).toMatchObject({ rule: 'in-range', targets: [9, 9, 9] });
    expect(next([did(0, [9, 9, 9]), did(0, [8, 8, 8], { rebuild: true }), ...flat], pullUp)).toMatchObject({ rule: 'in-range', targets: [10, 10, 10] });
  });
  test('works the same on the lightest dumbbell', () => {
    const light = [5, 5, 5].map((w) => did(w, [10, 9, 9]));
    const on = { equipment: 'dumbbell', grid: dumbbell } as const;
    expect(next(light, on)).toMatchObject({ rule: 'stalled', weight: 5 });
    expect(next([did(5, [8, 8, 8], { rebuild: true }), ...light], on)).toMatchObject({ rule: 'in-range', weight: 5, targets: [9, 9, 9] });
  });
  test('three flat sessions after the rebuild are a new stall', () => {
    expect(next([did(0, [8, 8, 8]), did(0, [8, 8, 8]), did(0, [8, 8, 8], { rebuild: true }), ...flat], pullUp).rule).toBe('stalled');
  });
});

describe('a weight lighter than the bar', () => {
  test('is kept after a miss, never raised to the empty bar', () => {
    expect(next([did(40, [9, 8, 7])])).toMatchObject({ rule: 'missed', weight: 40 });
    expect(next([did(40, [9, 8, 7]), did(40, [9, 8, 7])]).weight).toBe(40);
  });
  test('is never raised by a deload or a low-energy day', () => {
    expect(next([did(40, [9, 9, 9])], { deload: true }).weight).toBe(40);
    expect(next([did(40, [9, 9, 9])], { lowEnergy: true }).weight).toBe(40);
  });
});

describe('held steady: jumps and carries', () => {
  test('reps stay where the program put them', () => {
    const jump = did(0, [3, 3, 3, 3], { repMin: 3, repMax: 3 });
    expect(next([jump, jump, jump, jump], { equipment: 'bodyweight', grid: added, repMin: 3, repMax: 3, sets: 4, steady: true }))
      .toMatchObject({ rule: 'steady', weight: 0, targets: [3, 3, 3, 3], stalled: false, suggestLoad: null });
  });
  test('weight stays at what was used last time, up or down', () => {
    const carry = (w: number) => did(w, [1, 1, 1], { repMin: 1, repMax: 1, rir: 4 });
    const on = { equipment: 'dumbbell', grid: dumbbell, repMin: 1, repMax: 1, steady: true } as const;
    expect(next([carry(60), carry(60), carry(60)], on)).toMatchObject({ rule: 'steady', weight: 60, targets: [1, 1, 1] });
    expect(next([carry(70), carry(60)], on).weight).toBe(70);
    expect(next([carry(45), carry(45), carry(45)], on)).toMatchObject({ weight: 45, targets: [1, 1, 1] });
  });
  test('the first time, a deload and a low-energy day work as usual', () => {
    const on = { equipment: 'dumbbell', grid: dumbbell, repMin: 1, repMax: 1, steady: true } as const;
    const carry = did(60, [1, 1, 1], { repMin: 1, repMax: 1 });
    expect(next([], on)).toMatchObject({ rule: 'no-history', weight: null, reason: 'First time. Pick the weight you want. It stays there until you change it.' });
    expect(next([carry], { ...on, deload: true })).toMatchObject({ rule: 'deload', weight: 35 });
    expect(next([carry], { ...on, lowEnergy: true })).toMatchObject({ rule: 'low-energy', weight: 60 });
  });
});
