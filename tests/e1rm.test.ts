import { describe, expect, test } from 'vitest';
import { bestE1rm, epley } from '../src/engine/e1rm';

describe('estimated 1RM', () => {
  test('is weight x (1 + reps / 30)', () => {
    expect(epley(185, 10)).toBeCloseTo(246.67, 2);
    expect(epley(225, 5)).toBeCloseTo(262.5, 2);
  });
  test('uses the best set of the session, preferring 12 reps or fewer', () => {
    expect(bestE1rm([{ weight: 185, reps: 8 }, { weight: 185, reps: 10 }, { weight: 135, reps: 20 }])).toMatchObject({ rough: false, reps: 10 });
    // 150 x 20 would estimate 250, more than 185 x 10, but it is a rough number.
    expect(bestE1rm([{ weight: 185, reps: 10 }, { weight: 150, reps: 20 }])!.value).toBeCloseTo(246.67, 2);
  });
  test('marks a value as rough when only high-rep sets exist', () => {
    expect(bestE1rm([{ weight: 100, reps: 15 }])).toMatchObject({ rough: true, value: 150 });
  });
  test('is null with no weight', () => {
    expect(bestE1rm([{ weight: 0, reps: 10 }])).toBeNull();
    expect(bestE1rm([])).toBeNull();
  });
});
