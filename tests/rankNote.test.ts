import { describe, expect, test } from 'vitest';
import { defaultSettings, UNIT_DEFAULTS } from '../src/db/defaults';
import type { RuleName } from '../src/db/types';
import type { Standard } from '../src/engine/standards';
import { nextWeight, rankNote } from '../src/workout/rankNote';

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
  test('never names fewer reps than the range starts at, because stopping there would count as a miss', () => {
    // 185 x 7 is enough for Gold II, and 185 x 9 is not enough for Gold I.
    expect(note({ next: { weight: 185, reps: 9 } })).toMatchObject({ target: { reps: 7 } });
    expect(note({ next: { weight: 185, reps: 9 }, repMin: 8 })).toMatchObject({ target: { reps: 8, step: { label: 'Gold II' } } });
    // A set planned below its own range, by hand, is taken as it is.
    expect(note({ next: { weight: 185, reps: 7 }, repMin: 8 })).toMatchObject({ target: { reps: 7 } });
  });
  test('stays away without a standard, or without a bodyweight it needs', () => {
    expect(note({ standard: null })).toBeNull();
    expect(note({ bodyweight: null, logged: [{ weight: 185, reps: 9 }] })).toMatchObject({ reached: false, target: null });
  });
});

describe('one weight step up as the way there', () => {
  const curl: Standard = { kind: 'load', levels: [50, 95, 150, 200, 250], like: null };
  const other = { weight: 70, repMin: 10, repMax: 15 };
  const at = (more: Partial<Parameters<typeof rankNote>[0]> = {}) => note({ standard: curl, rating: 990, next: { weight: 65, reps: 14 }, other, ...more });

  test('is offered when more reps at this weight do not get there', () => {
    expect(at({ other: null })).toMatchObject({ target: null, change: null });
    expect(at()).toMatchObject({ target: { weight: 70, reps: 12, step: { label: 'Silver III' } }, change: 'heavier' });
  });
  test('gives way to a target at the planned weight', () => {
    expect(at({ standard: { ...curl, levels: [50, 90.5, 150, 200, 250] } })).toMatchObject({ target: { weight: 65, reps: 14 }, change: null });
  });
  test('says less help on an assisted machine', () => {
    const assisted: Standard = { kind: 'assisted', levels: [100, 151, 200, 250, 300], like: null };
    expect(at({ standard: assisted, rating: 980, next: { weight: 60, reps: 9 }, other: { weight: 55, repMin: 6, repMax: 10 } })).toMatchObject({ target: { weight: 55, reps: 10 }, change: 'less help' });
  });
});

describe('which weight that is', () => {
  const settings = defaultSettings(0);
  const entry = { repMin: 10, repMax: 15, rec: { rule: 'in-range' as RuleName } };
  const cable = { equipment: 'cable' as const, increment: null, barWeight: null, steady: false };
  const set = { weight: 65, reps: 14, targetReps: 14 };
  const step = (more: Partial<Parameters<typeof nextWeight>[0]> = {}) => nextWeight({ entry, exercise: cable, kind: 'load', next: set, logged: [], settings, ...more });

  test('the next one this exercise can be loaded to', () => {
    expect(step()).toEqual({ weight: 70, repMin: 10, repMax: 15 });
    expect(step({ exercise: { ...cable, equipment: 'barbell' }, next: { ...set, weight: 135 } })).toMatchObject({ weight: 140 });
    expect(step({ exercise: { ...cable, increment: 2.5 } })).toMatchObject({ weight: 67.5 });
    expect(step({ kind: 'assisted' })).toMatchObject({ weight: 60 });
  });
  test('in kilograms it is a whole step there', () => {
    const kg = { ...settings, units: 'kg' as const, ...UNIT_DEFAULTS.kg };
    expect(step({ settings: kg, next: { ...set, weight: 30 * 2.2046226218 } })!.weight).toBeCloseTo(32.5 * 2.2046226218, 4);
  });
  test('no weight when the plan just held back or came down', () => {
    for (const rule of ['missed', 'missed-twice', 'stalled'] as const) expect(step({ entry: { ...entry, rec: { rule } } }), rule).toBeNull();
    for (const rule of ['topped', 'in-range', 'new-range'] as const) expect(step({ entry: { ...entry, rec: { rule } } }), rule).not.toBeNull();
  });
  test('none once a set today fell short, for a lift held steady, without a range or before a weight is picked', () => {
    expect(step({ logged: [{ reps: 14, targetReps: 14 }] })).not.toBeNull();
    expect(step({ logged: [{ reps: 14, targetReps: 14 }, { reps: 12, targetReps: 14 }] })).toBeNull();
    expect(step({ exercise: { ...cable, steady: true } })).toBeNull();
    expect(step({ entry: { ...entry, repMin: null, repMax: null } })).toBeNull();
    expect(step({ next: { ...set, weight: null } })).toBeNull();
    expect(step({ next: null })).toBeNull();
  });
  test('help that is already at nothing cannot go lower', () => {
    expect(step({ kind: 'assisted', next: { ...set, weight: 0 } })).toBeNull();
  });
});
