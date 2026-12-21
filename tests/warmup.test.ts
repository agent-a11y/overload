import { describe, expect, test } from 'vitest';
import { lowEnergyPlan, lowEnergySets } from '../src/engine/lowEnergy';
import type { Grid } from '../src/engine/loads';
import { needsWarmup, warmupSets } from '../src/engine/warmup';

const barbell: Grid = { increment: 5, min: 45, barbell: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] } };
const dumbbell: Grid = { increment: 5, min: 5, barbell: null };
const pairs = (w: number, g: Grid) => warmupSets(w, g).map((s) => `${s.weight}x${s.reps}`).join(' ');

describe('warm-up sets', () => {
  test('are for the first exercise of the day, or a rep maximum of 6 or less', () => {
    expect(needsWarmup(0, 12)).toBe(true);
    expect(needsWarmup(3, 12)).toBe(false);
    expect(needsWarmup(3, 6)).toBe(true);
    expect(needsWarmup(3, 7)).toBe(false);
    expect(needsWarmup(3, null)).toBe(false);
  });
  test('a barbell starts empty, then 50% x 5, 70% x 3, 85% x 1', () => {
    expect(pairs(200, barbell)).toBe('45x10 100x5 140x3 170x1');
  });
  test('other equipment skips the bar set', () => {
    expect(pairs(100, dumbbell)).toBe('50x5 70x3 85x1');
  });
  test('round to weights you can load', () => {
    expect(pairs(185, barbell)).toBe('45x10 95x5 130x3 155x1'); // 92.5, 129.5, 157.25
    expect(pairs(200, { increment: 5, min: 45, barbell: { bar: 45, plates: [45, 25, 10] } })).toBe('45x10 105x5 145x3 175x1'); // ties round up
  });
  test('light weights drop steps that repeat or reach the working weight', () => {
    expect(pairs(65, barbell)).toBe('45x10 55x1');
    expect(pairs(45, barbell)).toBe('');
    expect(pairs(10, dumbbell)).toBe('5x5');
    expect(pairs(5, dumbbell)).toBe('');
  });
  test('bodyweight with no added load has none', () => {
    expect(warmupSets(0, { increment: 5, min: 0, barbell: null })).toEqual([]);
  });
});

describe('low-energy mode', () => {
  test('halves the sets, rounding up, with a minimum of 2', () => {
    expect([6, 5, 4, 3, 2].map(lowEnergySets)).toEqual([3, 3, 2, 2, 2]);
  });
  test('never adds sets to a one-set exercise', () => {
    expect(lowEnergySets(1)).toBe(1);
  });
  test('drops optional exercises', () => {
    expect(lowEnergyPlan([{ sets: 4, optional: false }, { sets: 3, optional: true }])).toEqual([{ sets: 2, optional: false }]);
  });
});
