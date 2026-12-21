import { describe, expect, test } from 'vitest';
import { averageOn, weeklyRate } from '../src/engine/bodyweight';
import { currentBests, findRecords, recordFeed, type RecordSet } from '../src/engine/records';
import { bandState, weeklyVolume } from '../src/engine/volume';

describe('weekly volume', () => {
  test('a main muscle counts 1 set and a secondary muscle a half', () => {
    const bench = { primary: 'chest', secondary: ['triceps', 'front delts'] } as const;
    const push = { primary: 'triceps', secondary: [] } as const;
    const v = weeklyVolume([bench, bench, bench, push].map((e) => ({ primary: e.primary, secondary: [...e.secondary] })));
    expect(Object.fromEntries(v)).toEqual({ chest: 3, triceps: 2.5, 'front delts': 1.5 });
  });
  test('says how far from the target band', () => {
    const band = { min: 10, max: 20 };
    expect(bandState(7.5, band)).toEqual({ state: 'under', text: '2.5 to go' });
    expect(bandState(10, band).state).toBe('in');
    expect(bandState(20, band).state).toBe('in');
    expect(bandState(22, band)).toEqual({ state: 'over', text: '2 over' });
  });
});

let n = 0;
const s = (session: number, weight: number, reps: number, exerciseId = 'bench'): RecordSet => ({ id: `s${++n}`, exerciseId, sessionId: `w${session}`, date: `2026-12-${String(session).padStart(2, '0')}`, at: n, weight, reps });
const kinds = (sets: RecordSet[]) => findRecords(sets).map((r) => `${r.kind} ${r.set.weight}x${r.set.reps}`);

describe('records', () => {
  test('the first session sets the baseline and is not full of records', () => {
    expect(kinds([s(1, 185, 8), s(1, 185, 9), s(1, 190, 5)])).toEqual([]);
  });
  test('a heavier weight', () => {
    const r = findRecords([s(1, 185, 8), s(2, 190, 3)]);
    expect(r).toMatchObject([{ kind: 'weight', value: 190, previous: 185 }]);
  });
  test('more reps at a weight you have done before', () => {
    const r = findRecords([s(1, 185, 8), s(1, 205, 6), s(2, 185, 9)]);
    expect(r).toMatchObject([{ kind: 'reps', value: 9, previous: 8 }]);
  });
  test('beating a light weight is not a record when you have done as many reps with more', () => {
    // 110 only ever comes up in deload weeks. 185 x 10 is already the better set.
    expect(kinds([s(1, 185, 10), s(1, 110, 6), s(2, 110, 8)])).toEqual([]);
    expect(kinds([s(1, 185, 10), s(1, 110, 6), s(2, 110, 11)])).toEqual(['reps 110x11']);
  });
  test('a new lighter weight is not a rep record', () => {
    expect(kinds([s(1, 185, 8), s(2, 135, 10)])).toEqual([]);
  });
  test('a better estimated 1RM', () => {
    expect(kinds([s(1, 185, 8), s(2, 180, 12)])).toEqual(['e1rm 180x12']);
  });
  test('one set can set several records at once', () => {
    expect(kinds([s(1, 185, 8), s(2, 190, 9)])).toEqual(['weight 190x9', 'e1rm 190x9']);
  });
  test('matching a best is not a record', () => {
    expect(kinds([s(1, 185, 8), s(2, 185, 8)])).toEqual([]);
  });
  test('high-rep sets do not take the estimated 1RM record from solid ones', () => {
    expect(kinds([s(1, 185, 8), s(2, 160, 20)])).toEqual([]);
    expect(findRecords([s(1, 50, 15), s(2, 50, 18)]).map((r) => [r.kind, r.rough])).toEqual([['reps', false], ['e1rm', true]]);
  });
  test('each exercise has its own records', () => {
    expect(kinds([s(1, 185, 8), s(2, 225, 5, 'squat')])).toEqual([]);
  });
  test('added load of 0 still has rep records', () => {
    expect(kinds([s(1, 0, 8), s(2, 0, 10)])).toEqual(['reps 0x10']);
  });
  test('the feed keeps the best of each kind per workout, newest first', () => {
    const feed = recordFeed(findRecords([s(1, 185, 8), s(2, 190, 3), s(2, 195, 3), s(3, 200, 2)]));
    expect(feed.map((r) => `${r.set.date} ${r.kind} ${r.value}`)).toEqual(['2026-12-03 weight 200', '2026-12-02 weight 195']);
    // Compared with the best before that workout, not with an earlier set in it.
    expect(feed[1]!.previous).toBe(185);
  });
  test('current bests', () => {
    const b = currentBests([s(1, 185, 8), s(1, 205, 3), s(2, 185, 10), s(2, 135, 20)]);
    expect(b.heaviest).toMatchObject({ weight: 205, reps: 3 });
    expect(b.e1rm).toMatchObject({ rough: false, set: { weight: 185, reps: 10 } });
    expect(b.repsAt.map((r) => [r.weight, r.set.reps])).toEqual([[205, 3], [185, 10], [135, 20]]);
  });
});

describe('bodyweight', () => {
  const log = [['2026-12-01', 174], ['2026-12-03', 173], ['2026-12-08', 172], ['2026-12-10', 172], ['2026-12-14', 171]].map(([date, weight]) => ({ date: date as string, weight: weight as number }));
  test('7-day average covers the day and the six before it', () => {
    expect(averageOn(log, '2026-12-14')).toBeCloseTo((172 + 172 + 171) / 3, 6);
    expect(averageOn(log, '2026-12-15')).toBeCloseTo((172 + 171) / 2, 6);
    expect(averageOn(log, '2026-12-30')).toBeNull();
  });
  test('weekly rate compares this week’s average with last week’s', () => {
    // 8-14 Dec averages 171.67; 1-7 Dec averages 173.5.
    expect(weeklyRate(log)).toBeCloseTo(171.6667 - 173.5, 3);
  });
  test('needs both weeks', () => {
    expect(weeklyRate([{ date: '2026-12-14', weight: 171 }])).toBeNull();
    expect(weeklyRate([])).toBeNull();
  });
});
