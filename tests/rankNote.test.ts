import { describe, expect, test } from 'vitest';
import type { Standard } from '../src/engine/standards';
import { rankNote } from '../src/workout/rankNote';

const standard: Standard = { kind: 'load', levels: [100, 150, 200, 270, 330], like: null };
const config = { exponent: 0.67, reference: 170 };
const note = (more: Partial<Parameters<typeof rankNote>[0]> = {}) => rankNote({ standard, rating: 1600, logged: [], next: { weight: 185, reps: 6 }, bodyweight: 170, config, ...more });

describe('the line under an exercise during a workout', () => {
  test('says where you are and which set gets you higher', () => {
    expect(note()).toMatchObject({ step: { label: 'Gold III' }, reached: false, target: { weight: 185, reps: 7, step: { label: 'Gold II' } } });
  });
  test('says so once a set gets there, and aims at the next step from there', () => {
    expect(note({ logged: [{ weight: 185, reps: 7 }], next: { weight: 185, reps: 10 } })).toMatchObject({ step: { label: 'Gold II' }, reached: true, target: { step: { label: 'Gold I' } } });
  });
  test('a weaker set changes nothing', () => {
    expect(note({ logged: [{ weight: 135, reps: 6 }] })).toMatchObject({ step: { label: 'Gold III' }, reached: false });
  });
  test('without a rank yet, the first logged set places it', () => {
    expect(note({ rating: null })).toBeNull();
    expect(note({ rating: null, logged: [{ weight: 185, reps: 6 }], next: null })).toMatchObject({ step: { label: 'Gold III' }, reached: true, target: null });
  });
  test('shows the rank alone when nothing is left to do, no weight is picked, or it is out of reach', () => {
    for (const next of [null, { weight: null, reps: 6 }, { weight: 95, reps: 6 }]) expect(note({ next })).toMatchObject({ step: { label: 'Gold III' }, target: null });
  });
  test('stays away without a standard, or without a bodyweight it needs', () => {
    expect(note({ standard: null })).toBeNull();
    expect(note({ bodyweight: null, logged: [{ weight: 185, reps: 9 }] })).toMatchObject({ reached: false, target: null });
  });
});
