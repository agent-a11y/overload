import { describe, expect, test } from 'vitest';
import { LIBRARY } from '../src/db/library';
import {
  adjust, bodyweightOn, computeRanks, GROUPS, liftFor, LIFTS, nextTier, poundsToNext, rankUps, rate, REFERENCE, tierOf, type RankSet,
} from '../src/engine/ranks';
import { ExerciseIndex } from '../src/import/names';

const lift = (id: string) => LIFTS.find((l) => l.id === id)!;
const BENCH = [107, 154, 212, 280, 353];
const men = { sex: 'men' as const, exponent: 0.67, reference: 170 };
const benchAt = (bodyweight: number, exponent = 0.67) => rate(adjust(225, bodyweight, { exponent, reference: 170 }), BENCH);

describe('rating', () => {
  test('a 225 lb bench rates about 1664 at 160 lb and about 1412 at 200 lb', () => {
    expect(Math.abs(benchAt(160) - 1664)).toBeLessThan(1.5);
    expect(Math.abs(benchAt(200) - 1412)).toBeLessThan(1.5);
  });
  test('with the exponent at 0, both rate the same', () => {
    expect(benchAt(160, 0)).toBe(benchAt(200, 0));
    expect(adjust(225, 160, { exponent: 0, reference: 170 })).toBe(225);
  });
  test('with the exponent at 1 it is pure pound for pound', () => {
    expect(adjust(200, 100, { exponent: 1, reference: 170 })).toBeCloseTo(340, 6);
  });
  test('each standard lands on its own number', () => {
    expect(BENCH.map((w) => rate(w, BENCH))).toEqual([500, 1000, 1500, 2000, 2500]);
  });
  test('straight lines between, from zero below, and on past Elite up to 3000', () => {
    expect(rate(0, BENCH)).toBe(0);
    expect(rate(53.5, BENCH)).toBeCloseTo(250, 6);
    expect(rate(183, BENCH)).toBeCloseTo(1250, 6);
    expect(rate(353 + 36.5, BENCH)).toBeCloseTo(2750, 6);
    expect(rate(353 + 73, BENCH)).toBe(3000);
    expect(rate(900, BENCH)).toBe(3000);
  });
});

describe('tiers', () => {
  test.each([[0, 'Iron'], [499, 'Iron'], [500, 'Bronze'], [999, 'Bronze'], [1000, 'Silver'], [1500, 'Gold'], [2000, 'Platinum'], [2499, 'Platinum'], [2500, 'Diamond'], [3000, 'Diamond']])('%i is %s', (rating, tier) => {
    expect(tierOf(rating)).toBe(tier);
  });
  test('the next tier, until there is none', () => {
    expect(nextTier(1664)).toEqual({ tier: 'Platinum', at: 2000 });
    expect(nextTier(120)).toEqual({ tier: 'Bronze', at: 500 });
    expect(nextTier(2500)).toBeNull();
  });
  test('pounds to the next tier take bodyweight into account', () => {
    // At 170 lb the numbers in the table are exact: 212 to 280 is 68 lb.
    expect(poundsToNext({ e1rm: 212, rating: 1500, bodyweight: 170, standards: BENCH, config: men })).toBeCloseTo(68, 6);
    const heavier = poundsToNext({ e1rm: 212, rating: 1500, bodyweight: 200, standards: BENCH, config: men })!;
    expect(rate(adjust(212 + heavier, 200, men), BENCH)).toBeCloseTo(2000, 6);
    expect(poundsToNext({ e1rm: 400, rating: 2800, bodyweight: 170, standards: BENCH, config: men })).toBeNull();
  });
});

describe('standards file', () => {
  test('is complete and in order', () => {
    expect(LIFTS).toHaveLength(12);
    for (const l of LIFTS) {
      for (const s of [l.men, l.women]) if (s) { expect(s, l.name).toHaveLength(5); expect([...s].sort((a, b) => a - b), l.name).toEqual(s); }
      expect(l.men ?? l.women, l.name).toBeDefined();
      if (l.group) expect(GROUPS, l.name).toContain(l.group);
    }
    expect(new Set(LIFTS.map((l) => l.id)).size).toBe(LIFTS.length);
    expect(REFERENCE).toEqual({ men: 170, women: 145 });
  });
  test('name variants reach one entry', () => {
    const index = new ExerciseIndex(LIBRARY);
    for (const [name, id] of [['Bench Press', 'bench-press'], ['Flat Barbell Bench Press', 'bench-press'], ['BB Row', 'bent-over-row'], ['Bent Over Row', 'bent-over-row'], ['Squat', 'squat'], ['RDL', 'romanian-deadlift'],
      ['Weighted Pull Up', 'pull-up'], ['OHP', 'overhead-press'], ['Military Press', 'overhead-press'], ['DB Bench Press', 'dumbbell-bench-press'], ['JM Press', 'jm-press'], ['Hip Thrust', 'hip-thrust'], ['Front Squat', 'front-squat'], ['Incline Bench Press', 'incline-bench-press'], ['Deadlift', 'deadlift']] as const) {
      expect(liftFor(index.find(name)!)?.id, name).toBe(id);
    }
  });
  test('a different lift with a similar name is unranked', () => {
    const index = new ExerciseIndex(LIBRARY);
    for (const name of ['Smith Machine Bench Press', 'Machine Chest Press', 'Close Grip Bench Press', 'Lat Pulldown', 'Dip', 'Goblet Squat']) expect(liftFor(index.find(name)!), name).toBeNull();
  });
});

describe('bodyweight on a day', () => {
  const log = [{ date: '2026-12-01', weight: 170 }, { date: '2026-12-05', weight: 172 }, { date: '2026-12-20', weight: 180 }];
  test('is the 7-day average', () => expect(bodyweightOn(log, '2026-12-06')).toBe(171));
  test('falls back to the last weigh-in before, then the first one after', () => {
    expect(bodyweightOn(log, '2026-12-15')).toBe(172);
    expect(bodyweightOn(log, '2026-11-01')).toBe(170);
    expect(bodyweightOn([], '2026-12-15')).toBeNull();
  });
});

const TODAY = '2026-12-21';
const set = (liftId: string, date: string, weight: number, reps: number, sessionId = date): RankSet => ({ liftId, date, weight, reps, sessionId });
const at170 = [{ date: '2026-01-01', weight: 170 }];
const compute = (sets: RankSet[], bodyweights = at170, config: Parameters<typeof computeRanks>[0]['config'] = men, today = TODAY) => computeRanks({ sets, bodyweights, config, today });
const ranked = (r: ReturnType<typeof compute>, id: string) => r.lifts.find((l) => l.lift.id === id);

describe('current rating', () => {
  test('uses the best estimated 1RM from sets of 10 reps or fewer', () => {
    const r = ranked(compute([set('bench-press', '2026-12-10', 185, 8), set('bench-press', '2026-12-12', 185, 10), set('bench-press', '2026-12-12', 185, 11), set('bench-press', '2026-12-12', 160, 20)]), 'bench-press')!;
    expect(r.best).toMatchObject({ weight: 185, reps: 10, bodyweight: 170 });
    expect(r.rating).toBe(Math.floor(rate(185 * (1 + 10 / 30), BENCH)));
  });
  test('looks back 8 weeks and no further', () => {
    expect(ranked(compute([set('bench-press', '2026-10-27', 185, 8)]), 'bench-press')!.rating).not.toBeNull(); // 55 days
    expect(ranked(compute([set('bench-press', '2026-10-26', 185, 8)]), 'bench-press')!.rating).toBeNull(); // 56 days
  });
  test('can go down while the peak stays', () => {
    const r = ranked(compute([set('bench-press', '2026-06-01', 225, 5), set('bench-press', '2026-12-10', 185, 5)]), 'bench-press')!;
    expect(r.peak).toBe(Math.floor(rate(225 * (1 + 5 / 30), BENCH)));
    expect(r.peakDate).toBe('2026-06-01');
    expect(r.rating!).toBeLessThan(r.peak);
  });
  test('the peak is the highest point, wherever it falls', () => {
    const r = ranked(compute([set('bench-press', '2026-03-01', 185, 5), set('bench-press', '2026-06-01', 225, 5), set('bench-press', '2026-12-10', 205, 5)]), 'bench-press')!;
    expect(r.peakDate).toBe('2026-06-01');
  });
  test('uses the bodyweight from the day of the set, not today’s', () => {
    const weights = [{ date: '2026-11-10', weight: 160 }, { date: '2026-12-20', weight: 200 }];
    const r = ranked(compute([set('bench-press', '2026-11-10', 225 / (1 + 1 / 30), 1)], weights), 'bench-press')!;
    expect(r.rating).toBe(1664);
  });
  test('pull-ups count bodyweight plus added load', () => {
    const r = ranked(compute([set('pull-up', '2026-12-10', 25, 5), set('pull-up', '2026-12-10', 0, 8)]), 'pull-up')!;
    expect(r.best!.e1rm).toBeCloseTo(195 * (1 + 5 / 30), 6);
    expect(r.rating).toBe(Math.floor(rate(195 * (1 + 5 / 30), lift('pull-up').men!)));
  });
  test('asks for a bodyweight when none is logged, instead of guessing', () => {
    const r = compute([set('bench-press', '2026-12-10', 185, 8)], []);
    expect(r).toMatchObject({ needsBodyweight: true, lifts: [] });
    expect(compute([set('bench-press', '2026-12-10', 185, 8)], [], { ...men, exponent: 0 }).lifts).toHaveLength(1);
    expect(compute([], []).needsBodyweight).toBe(true);
  });
  test('women use their own standards, and lifts without them are unranked', () => {
    const women = { sex: 'women' as const, exponent: 0.67, reference: 145 };
    const r = compute([set('squat', '2026-12-10', 155, 5), set('front-squat', '2026-12-10', 135, 5)], [{ date: '2026-12-01', weight: 145 }], women);
    expect(r.lifts.map((l) => l.lift.id)).toEqual(['squat']);
    expect(r.lifts[0]!.rating).toBe(Math.floor(rate(155 * (1 + 5 / 30), [65, 107, 161, 227, 300])));
  });
});

describe('overall rank', () => {
  const D = '2026-12-10';
  const one = (id: string, level: number) => set(id, D, lift(id).men![level]! / (1 + 1 / 30) + 1e-9, 1);
  test('averages the best lift of each group and needs three groups', () => {
    expect(compute([one('bench-press', 2), one('squat', 1)]).overall).toMatchObject({ rating: null, groups: 2 });
    const r = compute([one('bench-press', 2), one('incline-bench-press', 0), one('squat', 1), one('deadlift', 3)]);
    expect(r.overall).toMatchObject({ rating: 1500, groups: 3 }); // (1500 + 1000 + 2000) / 3
  });
  test('JM press is ranked on its own but belongs to no group', () => {
    expect(compute([one('jm-press', 4), one('squat', 1), one('deadlift', 1)]).overall).toMatchObject({ rating: null, groups: 2 });
  });
  test('keeps its own all-time peak', () => {
    const old = ['bench-press', 'squat', 'deadlift'].map((id) => ({ ...one(id, 3), date: '2026-05-01', sessionId: 'old' }));
    const now = ['bench-press', 'squat', 'deadlift'].map((id) => one(id, 1));
    expect(compute([...old, ...now]).overall).toMatchObject({ rating: 1000, peak: 2000, peakDate: '2026-05-01' });
  });
});

describe('ranking up', () => {
  const D = '2026-12-10';
  const sets = (weight: number, sessionId: string, date = D) => set('bench-press', date, weight / (1 + 1 / 30) + 1e-9, 1, sessionId);
  test('when a lift crosses a tier', () => {
    expect(rankUps(compute([sets(205, 'a')]), compute([sets(205, 'a'), sets(213, 'b')]))).toEqual([{ name: 'Bench press', from: 'Silver', to: 'Gold', rating: 1507 }]);
  });
  test('not when it improves inside a tier, or is rated for the first time', () => {
    expect(rankUps(compute([sets(160, 'a')]), compute([sets(160, 'a'), sets(170, 'b')]))).toEqual([]);
    expect(rankUps(compute([]), compute([sets(213, 'b')]))).toEqual([]);
  });
  test('not when a lift drops a tier', () => {
    expect(rankUps(compute([sets(213, 'a')]), compute([sets(205, 'b')]))).toEqual([]);
  });
  test('the overall rank comes first', () => {
    const base = ['squat', 'deadlift'].map((id) => set(id, D, lift(id).men![2]! / (1 + 1 / 30) + 1e-9, 1));
    const ups = rankUps(compute([...base, sets(205, 'a')]), compute([...base, sets(205, 'a'), sets(213, 'b')]));
    expect(ups.map((u) => u.name)).toEqual(['Overall', 'Bench press']);
  });
});
