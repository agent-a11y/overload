import { describe, expect, test } from 'vitest';
import {
  adjust, bodyweightOn, computeRanks, goldAt, GROUPS, moreFor, nextStep, nextWeightTarget, rankMax, rankUps, rate, REFERENCE, stepOf, STEPS, targetFor, tierOf, valueOf,
  type RankLift, type RankSet,
} from '../src/engine/ranks';
import type { Standard } from '../src/engine/standards';
import type { MuscleGroup } from '../src/engine/ranks';

/** Made-up levels with round gaps, so expected ratings can be worked out by hand. */
const LEVELS = [100, 150, 200, 270, 330];
const men = { sex: 'men' as const, exponent: 0.67, reference: 170 };
const load: Standard = { kind: 'load', levels: LEVELS, like: null };

describe('rating', () => {
  test('each level lands on its own number, with straight lines between and past the top', () => {
    expect(LEVELS.map((w) => rate(w, LEVELS))).toEqual([500, 1000, 1500, 2000, 2500]);
    expect(rate(0, LEVELS)).toBe(0);
    expect(rate(50, LEVELS)).toBeCloseTo(250, 6);
    expect(rate(175, LEVELS)).toBeCloseTo(1250, 6);
    expect(rate(360, LEVELS)).toBeCloseTo(2750, 6);
    expect(rate(900, LEVELS)).toBe(3000);
  });
  test('the same weight rates higher at a lower bodyweight, and the same with the exponent at 0', () => {
    expect(adjust(200, 150, men)).toBeGreaterThan(200);
    expect(adjust(200, 170, men)).toBe(200);
    expect(adjust(200, 150, { exponent: 0, reference: 170 })).toBe(200);
    expect(adjust(200, 100, { exponent: 1, reference: 170 })).toBeCloseTo(340, 6);
    expect(REFERENCE).toEqual({ men: 170, women: 145 });
  });
});

describe('what a set is worth', () => {
  test('up to 10 reps it is the usual estimate', () => {
    expect(rankMax(200, 1)).toBeCloseTo(200 * (1 + 1 / 30), 6);
    expect(rankMax(200, 10)).toBeCloseTo(200 * (1 + 10 / 30), 6);
  });
  test('from 11 to 20 each rep counts half as much, and more than 20 count as 20', () => {
    expect(rankMax(120, 16)).toBeCloseTo(120 * (1 + 10 / 30 + 6 / 60), 6);
    expect(rankMax(120, 20)).toBeCloseTo(180, 6);
    expect(rankMax(120, 35)).toBe(rankMax(120, 20));
  });
  test('another rep or more weight is never worth less', () => {
    for (let r = 1; r < 20; r++) { expect(rankMax(100, r + 1)).toBeGreaterThan(rankMax(100, r)); expect(rankMax(101, r)).toBeGreaterThan(rankMax(100, r)); }
  });
  test('each kind of exercise counts what it should', () => {
    const of = (kind: Standard['kind'], weight: number, reps: number, bw: number | null = 170) => valueOf(kind, { weight, reps }, bw);
    expect(of('load', 100, 1)).toBeCloseTo(100 * (1 + 1 / 30), 6);
    expect(of('bodyweight', 25, 5)).toBeCloseTo(195 * (1 + 5 / 30), 6);
    expect(of('assisted', 50, 5)).toBeCloseTo(120 * (1 + 5 / 30), 6);
    expect(of('assisted', 200, 5)).toBe(0);
    expect(of('distance', 70, 40)).toBe(70);
    expect(of('reps', 0, 32)).toBe(32);
    expect(of('reps', 17, 10)).toBeCloseTo(11, 6);
    expect(of('reps', 0, 12, null)).toBe(12);
    expect(of('bodyweight', 0, 5, null)).toBeNull();
  });
});

describe('steps', () => {
  test('eighteen of them, three to a tier, counting up from III to I', () => {
    expect(STEPS).toHaveLength(18);
    expect(STEPS.slice(0, 4).map((s) => s.label)).toEqual(['Iron III', 'Iron II', 'Iron I', 'Bronze III']);
    expect(STEPS.at(-1)!.label).toBe('Diamond I');
    expect(STEPS.map((s) => s.from)).toEqual([...STEPS.map((s) => s.from)].sort((a, b) => a - b));
  });
  test.each([[0, 'Iron III'], [166, 'Iron III'], [167, 'Iron II'], [499, 'Iron I'], [500, 'Bronze III'], [1666, 'Gold III'], [1667, 'Gold II'], [1834, 'Gold I'], [2000, 'Platinum III'], [2834, 'Diamond I'], [3000, 'Diamond I']])('%i is %s', (rating, label) => {
    expect(stepOf(rating).label).toBe(label);
    expect(tierOf(rating)).toBe(label.split(' ')[0]);
  });
  test('the next one, until there is none', () => {
    expect(nextStep(1500)).toMatchObject({ label: 'Gold II', from: 1667 });
    expect(nextStep(2900)).toBeNull();
  });
});

const TODAY = '2026-12-21';
const at170 = [{ date: '2026-01-01', weight: 170 }];
const lifts: RankLift[] = [
  { id: 'bench', group: 'chest', standard: load }, { id: 'fly', group: 'chest', standard: load }, { id: 'press', group: 'chest', standard: load },
  { id: 'row', group: 'back', standard: load }, { id: 'ohp', group: 'shoulders', standard: load }, { id: 'curl', group: 'biceps', standard: load },
  { id: 'ext', group: 'triceps', standard: load }, { id: 'squat', group: 'quads', standard: load },
  { id: 'pullup', group: 'back', standard: { kind: 'bodyweight', levels: LEVELS, like: null } }, { id: 'raise', group: 'abs', standard: { kind: 'reps', levels: [2, 5, 10, 15, 20], like: null } },
];
const set = (liftId: string, date: string, weight: number, reps: number): RankSet => ({ liftId, date, weight, reps });
/** A single that lands exactly on a rating. */
const worth = (liftId: string, date: string, rating: number) => {
  const i = Math.min(4, Math.floor(rating / 500)); const low = i ? LEVELS[i - 1]! : 0;
  return set(liftId, date, (low + (rating / 500 - i) * (LEVELS[i]! - low)) / (1 + 1 / 30) + 1e-7, 1);
};
const compute = (sets: RankSet[], { bodyweights = at170, config = men, today = TODAY } = {}) => computeRanks({ sets, lifts, bodyweights, config, today });
const lift = (r: ReturnType<typeof compute>, id: string) => r.lifts.find((l) => l.id === id);
const muscle = (r: ReturnType<typeof compute>, g: MuscleGroup) => r.muscles.find((m) => m.group === g);

describe('a lift', () => {
  test('takes the best set of the last 8 weeks and no further back', () => {
    expect(lift(compute([set('bench', '2026-10-27', 185, 8)]), 'bench')!.rating).not.toBeNull(); // 55 days
    expect(lift(compute([set('bench', '2026-10-26', 185, 8)]), 'bench')!.rating).toBeNull(); // 56 days
    const r = lift(compute([set('bench', '2026-12-10', 185, 8), set('bench', '2026-12-12', 185, 10), set('bench', '2026-12-12', 135, 20)]), 'bench')!;
    expect(r.best).toMatchObject({ weight: 185, reps: 10, date: '2026-12-12', bodyweight: 170 });
    expect(r.rating).toBe(Math.floor(rate(185 * (1 + 10 / 30), LEVELS)));
  });
  test('sets above 10 reps count now', () => {
    expect(lift(compute([set('fly', '2026-12-10', 100, 15)]), 'fly')!.rating).toBe(Math.floor(rate(rankMax(100, 15), LEVELS)));
  });
  test('can go down while the peak stays, wherever the peak falls', () => {
    const r = lift(compute([worth('bench', '2026-03-01', 1200), worth('bench', '2026-06-01', 1800), worth('bench', '2026-12-10', 1400)]), 'bench')!;
    expect(r).toMatchObject({ rating: 1400, peak: 1800, peakDate: '2026-06-01' });
  });
  test('uses the bodyweight from the day of the set, not today’s', () => {
    const weights = [{ date: '2026-11-10', weight: 160 }, { date: '2026-12-20', weight: 200 }];
    const r = lift(compute([set('bench', '2026-11-10', 200, 1)], { bodyweights: weights }), 'bench')!;
    expect(r.rating).toBe(Math.floor(rate(adjust(rankMax(200, 1), 160, men), LEVELS)));
  });
  test('pull-ups count you plus the belt, and leg raises count reps whatever you weigh', () => {
    expect(lift(compute([set('pullup', '2026-12-10', 25, 5)]), 'pullup')!.best!.value).toBeCloseTo(195 * (1 + 5 / 30), 6);
    const at = (weight: number) => lift(compute([set('raise', '2026-12-10', 0, 10)], { bodyweights: [{ date: '2026-12-01', weight }] }), 'raise')!.rating;
    expect(at(150)).toBe(1500);
    expect(at(220)).toBe(1500);
  });
  test('waits for a bodyweight when none is logged, instead of guessing', () => {
    const r = compute([set('bench', '2026-12-10', 185, 8), set('raise', '2026-12-10', 0, 10)], { bodyweights: [] });
    expect(r.needsBodyweight).toBe(true);
    expect(r.lifts.map((l) => l.id)).toEqual(['raise']);
    expect(compute([set('bench', '2026-12-10', 185, 8)], { bodyweights: [], config: { ...men, exponent: 0 } }).lifts).toHaveLength(1);
  });
  test('ignores sets of exercises that are not ranked, and sets after the day asked about', () => {
    expect(compute([set('jump', '2026-12-10', 0, 3)]).lifts).toEqual([]);
    expect(compute([worth('bench', '2026-12-10', 1500)], { today: '2026-12-01' }).lifts).toEqual([]);
  });
});

describe('a muscle', () => {
  const D = '2026-12-10';
  test('averages its two best lifts', () => {
    const r = muscle(compute([worth('bench', D, 1800), worth('fly', D, 1200), worth('press', D, 1600)]), 'chest')!;
    expect(r).toMatchObject({ rating: 1700, lifts: ['bench', 'press'] });
  });
  test('stands on one lift until there is a second', () => {
    expect(muscle(compute([worth('bench', D, 1800)]), 'chest')).toMatchObject({ rating: 1800, lifts: ['bench'] });
  });
  test('drops lifts older than 8 weeks and keeps its peak', () => {
    const r = muscle(compute([worth('bench', '2026-05-01', 2100), worth('press', '2026-05-01', 1900), worth('bench', D, 1500)]), 'chest')!;
    expect(r).toMatchObject({ rating: 1500, peak: 2000, peakDate: '2026-05-01', lifts: ['bench'] });
    expect(muscle(compute([worth('bench', '2026-05-01', 2100)]), 'chest')).toMatchObject({ rating: null, peak: 2100, lifts: [] });
  });
});

describe('the overall rank', () => {
  const D = '2026-12-10';
  const five = (date: string, rating: number) => ['bench', 'row', 'ohp', 'curl', 'ext'].map((id) => worth(id, date, rating));
  test('averages the muscles and needs five of them', () => {
    expect(compute(five(D, 1500).slice(0, 4)).overall).toMatchObject({ rating: null, muscles: 4, peak: null });
    expect(compute([...five(D, 1500), worth('squat', D, 2100)]).overall).toMatchObject({ rating: 1600, muscles: 6 });
  });
  test('keeps its own peak', () => {
    expect(compute([...five('2026-05-01', 2000), ...five(D, 1000)]).overall).toMatchObject({ rating: 1000, peak: 2000, peakDate: '2026-05-01' });
  });
  test('covers every muscle in the app once', () => {
    const all = GROUPS.flatMap((g) => g.muscles);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(17);
  });
});

describe('peaks', () => {
  test('hold a high that came from an older, weaker lift dropping out of the 8 weeks', () => {
    // Together 1500. From the day the weak lift is 8 weeks old the strong one stands alone.
    const sets = [worth('bench', '2026-02-01', 2000), worth('fly', '2026-01-01', 1000)];
    expect(muscle(compute(sets, { today: '2026-02-26' }), 'chest')).toMatchObject({ rating: 2000, peak: 2000 });
    expect(muscle(compute(sets, { today: '2026-06-01' }), 'chest')).toMatchObject({ rating: null, peak: 2000, peakDate: '2026-02-26' });
  });
  test('are never below any rating shown on any day', { timeout: 30_000 }, () => {
    let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
    const ids = ['bench', 'fly', 'row', 'ohp', 'curl', 'ext', 'squat'];
    for (let round = 0; round < 25; round++) {
      const sets = Array.from({ length: 14 }, () => set(ids[Math.floor(random() * ids.length)]!, day(Math.floor(random() * 150)), 80 + random() * 200, 1 + Math.floor(random() * 12)));
      const shown = Array.from({ length: 230 }, (_, n) => compute(sets, { today: day(n) }));
      const last = shown.at(-1)!;
      const top = (list: (number | null | undefined)[]) => { const l = list.filter((x): x is number => x != null); return l.length ? Math.max(...l) : null; };
      expect(last.overall.peak).toBe(top(shown.map((r) => r.overall.rating)));
      for (const m of last.muscles) expect(m.peak).toBe(top(shown.map((r) => muscle(r, m.group)?.rating)));
      for (const l of last.lifts) expect(l.peak).toBe(top(shown.map((r) => lift(r, l.id)?.rating)));
    }
  });
});

describe('three years of training', () => {
  test('gives the same answer as checking every day the slow way, and quickly', () => {
    let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const day = (n: number) => new Date(Date.UTC(2024, 0, 1 + n)).toISOString().slice(0, 10);
    const ids = ['bench', 'fly', 'press', 'row', 'ohp', 'curl', 'ext', 'squat'];
    const sets = Array.from({ length: 1000 }, (_, n) => ids.flatMap((id) => [1, 2, 3].map(() => set(id, day(n), 90 + random() * 120, 1 + Math.floor(random() * 20))))).flat();
    const started = performance.now();
    const r = compute(sets, { today: day(999) });
    expect(performance.now() - started).toBeLessThan(1500);
    // Three sets a day per lift, so the last 56 days are the last 168 sets of it. Worked out once: GitHub's machines are slow.
    const rated = new Map(ids.map((id) => [id, sets.filter((s) => s.liftId === id).map((s) => Math.floor(rate(rankMax(s.weight, s.reps), LEVELS) + 1e-6))]));
    const slow = (id: string, n: number) => Math.max(...rated.get(id)!.slice(Math.max(0, (n - 55) * 3), (n + 1) * 3));
    for (const id of ids) expect(lift(r, id)!.rating).toBe(slow(id, 999));
    expect(lift(r, 'bench')!.peak).toBe(Math.max(...Array.from({ length: 1000 }, (_, n) => slow('bench', n))));
  });
});

describe('moving up', () => {
  const D = '2026-12-10'; const E = '2026-12-14';
  test('names every step crossed, overall first, then muscles, then lifts', () => {
    const base = ['row', 'ohp', 'curl', 'ext'].map((id) => worth(id, D, 1500));
    const ups = rankUps(compute([...base, worth('bench', D, 1490)]), compute([...base, worth('bench', D, 1490), worth('bench', E, 1700)]));
    expect(ups.map((u) => [u.kind, u.id, u.from?.label, u.to.label])).toEqual([['overall', 'overall', 'Silver I', 'Gold III'], ['muscle', 'chest', 'Silver I', 'Gold II'], ['lift', 'bench', 'Silver I', 'Gold II']]);
  });
  test('a first rating places a muscle, and is no fuss for a lift', () => {
    expect(rankUps(compute([]), compute([worth('bench', D, 1700)]))).toEqual([{ kind: 'muscle', id: 'chest', from: null, to: stepOf(1700), rating: 1700 }]);
  });
  test('nothing for a gain inside a step, a drop, or coming back after a long break', () => {
    expect(rankUps(compute([worth('bench', D, 1510)]), compute([worth('bench', D, 1510), worth('bench', E, 1600)]))).toEqual([]);
    expect(rankUps(compute([worth('bench', D, 1700)]), compute([worth('bench', E, 1300)]))).toEqual([]);
    expect(rankUps(compute([worth('bench', '2026-03-01', 1700)]), compute([worth('bench', '2026-03-01', 1700), worth('bench', D, 1300)]))).toEqual([]);
  });
});

describe('what it takes to move up', () => {
  test('how much more, at your bodyweight', () => {
    // 1500 to 1667 is a third of the way from 200 to 270.
    expect(moreFor(nextStep(1500)!, 200, load, 170, men)).toBeCloseTo((167 / 500) * 70, 6);
    const heavier = moreFor(nextStep(1500)!, 200, load, 200, men)!;
    expect(rate(adjust(200 + heavier, 200, men), LEVELS)).toBeCloseTo(1667, 4);
    const reps: Standard = { kind: 'reps', levels: [2, 5, 10, 15, 20], like: null };
    expect(moreFor(nextStep(1500)!, 10, reps, 220, men)).toBeCloseTo((167 / 500) * 5, 6);
  });
  test('a set that gets there today: the fewest reps at the planned weight', () => {
    const at = (rating: number, weight: number, reps: number) => targetFor({ standard: load, rating, weight, reps, bodyweight: 170, config: men });
    // 185 x 5 is 215.8 (1613), 185 x 6 is 222 (1657), 185 x 7 is 228.2 (1701): Gold II.
    expect(at(1600, 185, 6)).toMatchObject({ weight: 185, reps: 7, step: { label: 'Gold II' } });
    expect(at(1600, 185, 10)).toMatchObject({ reps: 7 });
    expect(at(1600, 185, 3)).toBeNull(); // four reps past the plan is not a target for today
    expect(at(1600, 135, 8)).toBeNull();
    expect(at(2900, 400, 5)).toBeNull();
  });
  test('names the highest step the plan reaches, not an easier one on the way', () => {
    // 185 x 3 is 203.5 (1525): Gold III. One rep would already be Silver I.
    expect(targetFor({ standard: load, rating: 900, weight: 185, reps: 3, bodyweight: 170, config: men })).toMatchObject({ reps: 3, step: { label: 'Gold III' } });
    expect(targetFor({ standard: load, rating: 900, weight: 185, reps: 5, bodyweight: 170, config: men })).toMatchObject({ reps: 3, step: { label: 'Gold III' } });
  });
  test('every target really reaches its step', () => {
    for (let rating = 0; rating < 2834; rating += 97) for (const weight of [60, 115, 185, 240]) for (const reps of [5, 10, 15, 20]) {
      const t = targetFor({ standard: load, rating, weight, reps, bodyweight: 185, config: men });
      if (!t) continue;
      const reached = (r: number) => stepOf(Math.floor(rate(adjust(rankMax(weight, r), 185, men), LEVELS) + 1e-6)).index;
      expect(reached(t.reps)).toBe(t.step.index);
      expect(t.step.index).toBeGreaterThan(stepOf(rating).index);
      if (t.reps > 1) expect(reached(t.reps - 1)).toBeLessThan(t.step.index);
      if (reached(reps) > stepOf(rating).index) expect(t.step.index).toBe(reached(reps));
      expect(t.reps).toBeLessThanOrEqual(reps + 3);
    }
  });
  test('where Gold starts for you', () => {
    expect(goldAt(load, 170, men)).toBeCloseTo(200, 6);
    expect(rate(adjust(goldAt(load, 210, men)!, 210, men), LEVELS)).toBeCloseTo(1500, 6);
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

describe('a step up with the next weight', () => {
  // 95 is where Silver III starts here.
  const curl: Standard = { kind: 'load', levels: [50, 95, 150, 200, 250], like: null };
  const base = { standard: curl, rating: 990, weight: 65, reps: 14, next: 70, repMin: 10, repMax: 15, bodyweight: 170, config: men };

  test('names the fewest reps that get there', () => {
    expect(nextWeightTarget(base)).toMatchObject({ weight: 70, reps: 12, step: { label: 'Silver III' } });
  });
  test('stays inside the rep range, so chasing it never counts as a missed set', () => {
    expect(nextWeightTarget({ ...base, repMin: 13 })).toMatchObject({ reps: 13 });
    expect(nextWeightTarget({ ...base, repMax: 11 })).toBeNull();
  });
  test('is never harder than three more reps at the planned weight', () => {
    // 70 x 12 takes as much as 65 x 15.2, so it is fair game from 13 planned reps and not from 12.
    expect(nextWeightTarget({ ...base, reps: 13 })).toMatchObject({ reps: 12 });
    expect(nextWeightTarget({ ...base, reps: 12 })).toBeNull();
    // From 20 to 25 is a quarter more weight.
    expect(nextWeightTarget({ ...base, standard: { ...curl, levels: [20, 30, 40, 50, 60] }, weight: 20, next: 25, repMin: 12 })).toBeNull();
  });
  test('counts your own weight where it is part of the lift', () => {
    const pullUp: Standard = { kind: 'bodyweight', levels: [150, 225, 280, 330, 380], like: null };
    const at = { ...base, standard: pullUp, weight: 0, next: 5, reps: 8, repMin: 6, repMax: 10 };
    // You plus 5 is 175, and nine of those count as 227.5.
    expect(nextWeightTarget({ ...at, rating: 980 })).toMatchObject({ weight: 5, reps: 9, step: { label: 'Silver III' } });
    expect(nextWeightTarget({ ...at, rating: 980, bodyweight: null })).toBeNull();
    // With help, the next weight up is less of it.
    const assisted: Standard = { ...pullUp, kind: 'assisted', levels: [100, 151, 200, 250, 300] };
    expect(nextWeightTarget({ ...at, standard: assisted, rating: 980, weight: 60, reps: 9, next: 55 })).toMatchObject({ weight: 55, reps: 10 });
  });
  test('not for exercises counted in reps or carried over a distance', () => {
    for (const kind of ['reps', 'distance'] as const) expect(nextWeightTarget({ ...base, standard: { ...curl, kind } })).toBeNull();
  });
});
