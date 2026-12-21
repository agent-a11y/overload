import { describe, expect, test } from 'vitest';
import type { SessionEntry, SetLog } from '../src/db/types';
import { blocks, nextSet, pendingRir, restAfter, restView, sequence } from '../src/workout/flow';

const entry = (id: string, order: number, more: Partial<SessionEntry> = {}) => ({ id, order, rest: 90, superset: null, skipped: false, rirDone: false, ...more }) as SessionEntry;
const sets = (entryId: string, n: number, logged = 0, more: Partial<SetLog> = {}): SetLog[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${entryId}${i + 1}`, entryId, order: 10 + i * 10, setNumber: i + 1, type: 'working', parentId: null, at: i < logged ? 1000 + i : null, ...more }) as SetLog);
const drop = (parent: string, entryId: string, n: number, round: number, at: number | null = null) => ({ id: `${parent}d${n}`, entryId, order: round * 10 + n, setNumber: round, type: 'drop', parentId: parent, at }) as SetLog;
const warm = (entryId: string, n: number, at: number | null = null) => ({ id: `${entryId}w${n}`, entryId, order: n, setNumber: n, type: 'warmup', parentId: null, at }) as SetLog;
const S = { warmupRest: 45 };
const ids = (s: SetLog[]) => s.map((x) => x.id).join(' ');

const A = entry('a', 1, { superset: 'SS1', rest: 60 });
const B = entry('b', 2, { superset: 'SS1', rest: 120 });
const C = entry('c', 3, { rest: 90 });

describe('order of sets', () => {
  test('entries with the same tag form one block', () => {
    expect(blocks([C, B, A]).map((b) => b.map((e) => e.id))).toEqual([['a', 'b'], ['c']]);
  });
  test('a superset alternates by round, then moves on', () => {
    expect(ids(sequence([A, B, C], [...sets('a', 3), ...sets('b', 2), ...sets('c', 2)]))).toBe('a1 b1 a2 b2 a3 c1 c2');
  });
  test('warm-ups come first, and drops follow their own set', () => {
    const all = [warm('c', 2), warm('c', 1), ...sets('c', 2), drop('c2', 'c', 1, 2), drop('c2', 'c', 2, 2)];
    expect(ids(sequence([C], all))).toBe('cw1 cw2 c1 c2 c2d1 c2d2');
  });
  test('the next set is the first one not logged, and skipped exercises are passed over', () => {
    expect(nextSet([A, B, C], [...sets('a', 2, 1), ...sets('b', 2), ...sets('c', 1)])?.id).toBe('b1');
    expect(nextSet([entry('a', 1, { skipped: true }), C], [...sets('a', 2), ...sets('c', 1)])?.id).toBe('c1');
    expect(nextSet([C], sets('c', 2, 2))).toBeNull();
  });
});

test('once a working set is logged, warm-ups that were passed over are not brought back', () => {
  const all = [warm('c', 1), warm('c', 2), ...sets('c', 2, 1)];
  expect(nextSet([C], all)?.id).toBe('c2');
  all[3]!.at = 5;
  expect(nextSet([C], all)).toBeNull();
});

describe('when rest starts', () => {
  test('after a normal set, with that exercise’s rest', () => {
    const all = sets('c', 3, 1);
    expect(restAfter([C], all, all[0]!, S)).toBe(90);
  });
  test('in a superset, only after the last exercise of the round', () => {
    const a = sets('a', 2, 1);
    const b = sets('b', 2);
    expect(restAfter([A, B], [...a, ...b], a[0]!, S)).toBeNull();
    b[0]!.at = 5;
    expect(restAfter([A, B], [...a, ...b], b[0]!, S)).toBe(120);
  });
  test('when one exercise has an extra round, it rests on its own', () => {
    const a = sets('a', 3, 3);
    const b = sets('b', 2, 2);
    expect(restAfter([A, B, C], [...a, ...b, ...sets('c', 1)], a[2]!, S)).toBe(60);
  });
  test('a skipped partner does not hold rest back', () => {
    const a = sets('a', 2, 1);
    expect(restAfter([A, { ...B, skipped: true }], [...a, ...sets('b', 2)], a[0]!, S)).toBe(60);
  });
  test('not between drops, only after the last one', () => {
    const c = sets('c', 1, 1);
    const all = [...c, drop('c1', 'c', 1, 1), drop('c1', 'c', 2, 1), ...sets('a', 1)];
    expect(restAfter([C, A], all, c[0]!, S)).toBeNull();
    all[1]!.at = 5;
    expect(restAfter([C, A], all, all[1]!, S)).toBeNull();
    all[2]!.at = 6;
    expect(restAfter([C, A], all, all[2]!, S)).toBe(90);
  });
  test('a warm-up uses the warm-up rest', () => {
    const w = warm('c', 1, 5);
    expect(restAfter([C], [w, ...sets('c', 2)], w, S)).toBe(45);
  });
  test('never after the last set of the workout', () => {
    const all = sets('c', 2, 2);
    expect(restAfter([C], all, all[1]!, S)).toBeNull();
  });
});

describe('reps in reserve question', () => {
  test('is asked once every working set and drop is logged', () => {
    const c = sets('c', 2, 1);
    expect(pendingRir([C], c)).toBeNull();
    c[1]!.at = 5;
    expect(pendingRir([C], c)?.id).toBe('c');
    expect(pendingRir([C], [...c, drop('c2', 'c', 1, 2)])).toBeNull();
    expect(pendingRir([{ ...C, rirDone: true }], c)).toBeNull();
    expect(pendingRir([{ ...C, skipped: true }], c)).toBeNull();
  });
  test('the most recently finished exercise is asked about first', () => {
    const a = sets('a', 1, 1, { at: 100 });
    const b = sets('b', 1, 1, { at: 200 });
    expect(pendingRir([A, B], [...a, ...b])?.id).toBe('b');
  });
});

describe('rest countdown', () => {
  const timer = { startedAt: 0, endsAt: 90_000, setId: 'x' };
  test('comes from the end time, so a sleeping phone cannot drift', () => {
    expect(restView(timer, 0)).toEqual({ remaining: 90, over: 0, fraction: 1 });
    expect(restView(timer, 45_000)).toEqual({ remaining: 45, over: 0, fraction: 0.5 });
    expect(restView(timer, 89_200).remaining).toBe(1);
  });
  test('says how long ago it ended', () => {
    expect(restView(timer, 90_000)).toEqual({ remaining: 0, over: 0, fraction: 0 });
    expect(restView(timer, 132_000)).toEqual({ remaining: 0, over: 42, fraction: 0 });
  });
});
