import { describe, expect, test } from 'vitest';
import { parseReps, parseRest, parseSets, parseWeeks } from '../src/import/cells';

describe('reps', () => {
  test.each([
    [10, 10, 10], ['10', 10, 10], [' 10 ', 10, 10], ['10.0', 10, 10],
    ['8-12', 8, 12], ['8–12', 8, 12], ['8—12', 8, 12], ['8 - 12', 8, 12], ['8 to 12', 8, 12], ['8‑12', 8, 12],
    ['8-12 reps', 8, 12],
  ])('%j is %i to %i', (cell, repMin, repMax) => {
    expect(parseReps(cell)).toMatchObject({ repMin, repMax, amrap: false });
  });
  test('AMRAP has no range', () => {
    expect(parseReps('AMRAP')).toMatchObject({ repMin: null, repMax: null, amrap: true });
    expect(parseReps('amrap')).toMatchObject({ amrap: true });
  });
  test('a range that Excel turned into a date is read back as the range', () => {
    // Typing 8-12 into Excel stores Aug 12. Other locales store 8 December.
    for (const cell of [new Date(Date.UTC(2026, 7, 12)), new Date(Date.UTC(2026, 11, 8)), '12-Aug', 'Aug-12', '8/12/2026', '2026-08-12']) {
      expect(parseReps(cell), String(cell)).toMatchObject({ repMin: 8, repMax: 12 });
    }
    expect(parseReps('12-Aug')).toHaveProperty('warning');
    expect(parseReps('8-12')).not.toHaveProperty('warning');
  });
  test('per-side wording is kept as a note', () => {
    expect(parseReps('10 each leg')).toMatchObject({ repMin: 10, repMax: 10, note: 'each leg' });
    expect(parseReps('8-10/side')).toMatchObject({ repMin: 8, repMax: 10, note: 'per side' });
  });
  test.each([null, '', 'heavy', '12, 10, 8', '30 sec', 0, -5, 8.5, '8-', 500])('%j is refused with a reason', (cell) => {
    expect(parseReps(cell)).toHaveProperty('error', expect.stringMatching(/\w{3,}/));
  });
});

describe('sets', () => {
  test.each([[4, 4], ['4', 4], ['4 sets', 4], ['4x', 4]])('%j is %i', (cell, sets) => expect(parseSets(cell)).toEqual({ sets }));
  test.each([null, '', 0, 2.5, '3-4', 'some', 99])('%j is refused with a reason', (cell) => {
    expect(parseSets(cell)).toHaveProperty('error', expect.stringMatching(/\w{3,}/));
  });
});

describe('rest', () => {
  test.each([[90, 90], ['90', 90], ['90s', 90], ['90 sec', 90], ['2 min', 120], ['2.5 min', 150], ['1:30', 90], [0, 0]])('%j is %i s', (cell, rest) => {
    expect(parseRest(cell)).toEqual({ rest });
  });
  test('blank means the default, without a warning', () => {
    expect(parseRest(null)).toEqual({ rest: null });
    expect(parseRest('')).toEqual({ rest: null });
  });
  test('a range uses the longer rest, and says so', () => {
    expect(parseRest('60-90')).toEqual({ rest: 90, warning: expect.stringContaining('90') });
  });
  test('an unreadable rest falls back to the default, and says so', () => {
    expect(parseRest('as needed')).toEqual({ rest: null, warning: expect.stringContaining('as needed') });
  });
});

describe('weeks', () => {
  test.each([[3, [3]], ['3', [3]], ['Week 3', [3]], ['Wk 03', [3]], ['W3 (DELOAD)', [3]], ['Weeks 5-8', [5, 6, 7, 8]], ['Sheet', []], [null, []]])('%j is %j', (cell, weeks) => {
    expect(parseWeeks(cell)).toEqual(weeks);
  });
});
