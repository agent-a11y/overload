import { describe, expect, test } from 'vitest';
import { platesPerSide, snap, stepFrom, type Grid } from '../src/engine/loads';

const LB = { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] };
const barbell: Grid = { increment: 5, min: 45, barbell: LB };
const dumbbell: Grid = { increment: 5, min: 5, barbell: null };
const added: Grid = { increment: 5, min: 0, barbell: null };

describe('plates per side', () => {
  test.each([[45, []], [135, [45]], [185, [45, 25]], [230, [45, 45, 2.5]], [225, [45, 45]], [260, [45, 45, 10, 5, 2.5]]])('%i lb', (w, plates) => {
    expect(platesPerSide(w, LB)).toEqual(plates);
  });
  test('takes the biggest plate that still works, not simply the biggest', () => {
    // 45 first leaves 25, which these plates cannot make.
    expect(platesPerSide(45 + 2 * 70, { bar: 45, plates: [45, 35] })).toEqual([35, 35]);
  });
  test('null when the weight cannot be made', () => {
    expect(platesPerSide(187, LB)).toBeNull();
    expect(platesPerSide(40, LB)).toBeNull();
    expect(platesPerSide(140, { bar: 45, plates: [45] })).toBeNull();
  });
  test('kilogram plates, including 1.25', () => {
    expect(platesPerSide(62.5, { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] })).toEqual([20, 1.25]);
  });
});

describe('rounding', () => {
  test('to the nearest step', () => {
    expect(snap(166.5, barbell)).toBe(165);
    expect(snap(42, dumbbell)).toBe(40);
    expect(snap(42.5, dumbbell)).toBe(45);
  });
  test('up and down', () => {
    expect(snap(166, barbell, 'up')).toBe(170);
    expect(snap(169, barbell, 'down')).toBe(165);
    expect(snap(165, barbell, 'up')).toBe(165);
    expect(snap(165, barbell, 'down')).toBe(165);
  });
  test('a barbell weight must be loadable with the plates you have', () => {
    const noSmall: Grid = { increment: 5, min: 45, barbell: { bar: 45, plates: [45, 25, 10, 5] } };
    expect(snap(150, noSmall)).toBe(155);
    expect(snap(150, noSmall, 'down')).toBe(145);
  });
  test('and still a multiple of the step when both are possible', () => {
    expect(snap(151, { increment: 10, min: 45, barbell: LB })).toBe(150);
  });
  test('falls back to loadable weights when the bar never lands on the step', () => {
    const odd: Grid = { increment: 5, min: 44, barbell: { bar: 44, plates: [45, 10, 5] } };
    expect(snap(135, odd)).toBe(134);
  });
  test('never goes below an empty bar or one step', () => {
    expect(snap(20, barbell)).toBe(45);
    expect(snap(1, dumbbell)).toBe(5);
    expect(snap(1, added)).toBe(0);
  });
});

describe('moving by steps', () => {
  test('up and down always change the weight', () => {
    expect(stepFrom(185, barbell, 1)).toBe(190);
    expect(stepFrom(185, barbell, 2)).toBe(195);
    expect(stepFrom(42, dumbbell, 1)).toBe(45);
    expect(stepFrom(20, dumbbell, -1)).toBe(15);
  });
  test('uses the next loadable weight when a step cannot be loaded', () => {
    const noSmall: Grid = { increment: 5, min: 45, barbell: { bar: 45, plates: [45, 25, 10, 5] } };
    expect(stepFrom(145, noSmall, 1)).toBe(155);
  });
  test('stops at the bottom', () => {
    expect(stepFrom(45, barbell, -1)).toBe(45);
    expect(stepFrom(5, dumbbell, -1)).toBe(5);
    expect(stepFrom(5, added, -1)).toBe(0);
  });
});
