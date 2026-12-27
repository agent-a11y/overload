import { describe, expect, test } from 'vitest';
import { carryRows, linkNext, moveRow, newRow, rowsEqual, tidyRows, type Row } from '../src/engine/editDay';

let n = 0;
const row = (exerciseId: string, more: Partial<Row> = {}): Row => ({ id: `r${++n}`, exerciseId, sets: 4, repMin: 6, repMax: 8, amrap: false, rest: 120, superset: null, dropSet: false, optional: false, notes: '', ...more });
/** The same day in a later week: same exercises, rows of its own. */
const later = (rows: Row[], change: (r: Row) => Partial<Row> = () => ({})) => rows.map((r) => ({ ...r, id: `later-${r.id}`, ...change(r) }));
const names = (rows: Row[]) => rows.map((r) => r.exerciseId).join(' ');
const carry = (before: Row[], after: Row[], target: Row[], deload = false) => carryRows({ before, after, target, deload });

describe('carrying a change into a later week', () => {
  const day = [row('bench'), row('row'), row('fly', { superset: 'SS1', dropSet: true }), row('cable-row', { superset: 'SS1' })];

  test('nothing changed, nothing moves', () => {
    const target = later(day, () => ({ sets: 5, notes: 'week 7' }));
    expect(carry(day, day, target)).toEqual(target);
  });
  test('only what you changed is changed, on the row that is already there', () => {
    const target = later(day, (r) => (r.exerciseId === 'bench' ? { repMin: 4, repMax: 6, notes: 'heavy' } : {}));
    const out = carry(day, day.map((r) => (r.exerciseId === 'bench' ? { ...r, sets: 3, rest: 180 } : r)), target);
    expect(out[0]).toEqual({ ...target[0], sets: 3, rest: 180 });
    expect(out.slice(1)).toEqual(target.slice(1));
  });
  test('a swap keeps that week’s sets and place', () => {
    const target = later(day, () => ({ sets: 5 }));
    const out = carry(day, day.map((r) => (r.exerciseId === 'row' ? { ...r, exerciseId: 't-bar' } : r)), target);
    expect(names(out)).toBe('bench t-bar fly cable-row');
    expect(out[1]).toEqual({ ...target[1], exerciseId: 't-bar' });
  });
  test('a removed exercise goes, and an added one lands after the same neighbour', () => {
    const dip = row('dip');
    const out = carry(day, [day[0]!, dip, day[2]!, day[3]!], later(day));
    expect(names(out)).toBe('bench dip fly cable-row');
    expect(out[1]).toMatchObject({ sets: 4, repMin: 6 });
    expect(out[1]!.id).not.toBe(dip.id);
    expect(names(carry(day, [dip, ...day], later(day)))).toBe('dip bench row fly cable-row');
  });
  test('a new order is copied', () => {
    expect(names(carry(day, [day[1]!, day[0]!, day[2]!, day[3]!], later(day)))).toBe('row bench fly cable-row');
  });
  test('an order that week had of its own stays when you did not touch the order', () => {
    const [a, b, c, d] = later(day);
    expect(names(carry(day, day.map((r) => ({ ...r, rest: 60 })), [b!, a!, c!, d!]))).toBe('row bench fly cable-row');
  });
  test('exercises only that week has stay beside their neighbour, and ones it lacks are skipped', () => {
    const [a, b, c, d] = later(day);
    const own = row('pullover');
    expect(names(carry(day, [day[1]!, day[0]!, day[2]!, day[3]!], [a!, own, b!, c!, d!]))).toBe('row bench pullover fly cable-row');
    expect(names(carry(day, day.map((r) => ({ ...r, sets: 2 })), [a!, c!, d!]))).toBe('bench fly cable-row');
  });
  test('the same exercise twice in a day is matched by its turn', () => {
    const twice = [row('bench', { sets: 4 }), row('row'), row('bench', { sets: 2 })];
    const out = carry(twice, [twice[0]!, twice[1]!, { ...twice[2]!, sets: 3 }], later(twice));
    expect(out.map((r) => r.sets)).toEqual([4, 4, 3]);
    expect(names(carry(twice, twice.slice(1), later(twice)))).toBe('row bench');
  });
  test('a deload week keeps its own sets, notes and no drop sets, and gets new exercises lighter', () => {
    const target = later(day, () => ({ sets: 2, dropSet: false, notes: 'Easy' }));
    const out = carry(day, [...day.map((r) => ({ ...r, sets: 5, notes: 'Push', dropSet: true, repMin: 5, repMax: 7 })), row('dip', { sets: 3, dropSet: true }), row('curl', { sets: 2 })], target, true);
    expect(out.slice(0, 4).every((r) => r.sets === 2 && !r.dropSet && r.notes === 'Easy' && r.repMin === 5)).toBe(true);
    expect(out.slice(4).map((r) => [r.sets, r.dropSet])).toEqual([[2, false], [2, false]]);
  });
  test('supersets are made and undone in both weeks', () => {
    const paired = linkNext(day, day[0]!.id, true);
    const out = carry(day, paired, later(day));
    expect(out[0]!.superset).toBe(out[1]!.superset);
    expect(out[0]!.superset).not.toBeNull();
    expect(out[0]!.superset).not.toBe(out[2]!.superset);
    expect(carry(day, linkNext(day, day[2]!.id, false), later(day)).map((r) => r.superset)).toEqual([null, null, null, null]);
  });
});

describe('changing a day', () => {
  const day = () => [row('a'), row('b', { superset: 'SS1' }), row('c', { superset: 'SS1' }), row('d')];
  test('a superset moves as one, and its exercises can trade places inside it', () => {
    const d = day();
    expect(names(moveRow(d, d[3]!.id, -1))).toBe('a d b c');
    expect(names(moveRow(d, d[1]!.id, -1))).toBe('b c a d');
    expect(names(moveRow(d, d[2]!.id, -1))).toBe('a c b d');
    expect(names(moveRow(d, d[2]!.id, 1))).toBe('a d b c');
    expect(names(moveRow(d, d[0]!.id, -1))).toBe('a b c d');
    expect(names(moveRow(d, d[3]!.id, 1))).toBe('a b c d');
  });
  test('linking grows a superset, joins two, and cutting splits it in the right place', () => {
    const d = day();
    const three = linkNext(d, d[0]!.id, true);
    expect(new Set(three.slice(0, 3).map((r) => r.superset)).size).toBe(1);
    expect(three[3]!.superset).toBeNull();
    const all = linkNext(three, d[2]!.id, true);
    expect(new Set(all.map((r) => r.superset)).size).toBe(1);
    const halves = linkNext(all, d[1]!.id, false);
    expect(halves[0]!.superset).toBe(halves[1]!.superset);
    expect(halves[2]!.superset).toBe(halves[3]!.superset);
    expect(halves[0]!.superset).not.toBe(halves[2]!.superset);
    expect(linkNext(d, d[3]!.id, true)).toEqual(d);
  });
  test('an exercise left alone is no longer a superset, and pairs stay side by side', () => {
    const d = day();
    expect(tidyRows(d.filter((r) => r.exerciseId !== 'c')).map((r) => r.superset)).toEqual([null, null, null]);
    expect(names(tidyRows([d[1]!, d[0]!, d[2]!]))).toBe('b c a');
  });
  test('a new exercise starts with sensible numbers', () => {
    expect(newRow('x')).toMatchObject({ exerciseId: 'x', sets: 3, repMin: 8, repMax: 12, amrap: false, rest: null, superset: null });
  });
  test('knows whether anything changed', () => {
    const d = day();
    expect(rowsEqual(d, d.map((r) => ({ ...r })))).toBe(true);
    expect(rowsEqual(d, moveRow(d, d[0]!.id, 1))).toBe(false);
    expect(rowsEqual(d, d.map((r, i) => (i ? r : { ...r, notes: 'x' })))).toBe(false);
  });
});
