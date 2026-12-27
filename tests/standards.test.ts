import { describe, expect, test } from 'vitest';
import data from '../src/data/standards.json';
import { LIBRARY } from '../src/db/library';
import { EQUIPMENT, MUSCLES } from '../src/db/types';
import { RANKED_NAMES, standardFor } from '../src/engine/standards';
import { ExerciseIndex, guessDetails, nameKey } from '../src/import/names';

const index = new ExerciseIndex(LIBRARY);
const lib = (name: string) => index.find(name)!;
const gold = (name: string, sex: 'men' | 'women' = 'men') => standardFor(lib(name), sex)!.levels[2]!;
const own = (name: string, more: object = {}) => ({ key: nameKey(name), aliases: [], primary: 'chest' as const, equipment: 'machine' as const, ...more });

describe('the standards file', () => {
  test('covers every exercise in the library once, by its exact name', () => {
    expect([...RANKED_NAMES].sort()).toEqual(LIBRARY.map((e) => e.name).sort());
  });
  test('every exercise but the box jump has five rising levels for men and women', () => {
    for (const e of LIBRARY) for (const sex of ['men', 'women'] as const) {
      const s = standardFor(e, sex);
      if (e.name === 'Box Jump') { expect(s).toBeNull(); continue; }
      expect(s, e.name).not.toBeNull();
      expect(s!.like, e.name).toBeNull();
      expect(s!.levels, e.name).toHaveLength(5);
      s!.levels.forEach((l, i) => expect(l, `${e.name} ${sex}`).toBeGreaterThan(i ? s!.levels[i - 1]! : 0));
    }
  });
  test('related exercises make sense beside each other', () => {
    const order = (...names: string[]) => names.slice(1).forEach((n, i) => { for (const sex of ['men', 'women'] as const) expect(gold(names[i]!, sex), `${names[i]} under ${n}`).toBeLessThan(gold(n, sex)); });
    order('Barbell Overhead Press', 'Incline Barbell Bench Press', 'Barbell Bench Press', 'Barbell Back Squat', 'Barbell Deadlift');
    order('Cable Lateral Raise', 'Dumbbell Lateral Raise', 'Dumbbell Shoulder Press', 'Incline Dumbbell Press', 'Dumbbell Bench Press');
    order('Incline Dumbbell Curl', 'Dumbbell Curl', 'Hammer Curl');
    order('Single-Arm Cable Row', 'Seated Cable Row');
    order('Barbell Front Squat', 'Barbell Back Squat', 'Leg Press');
    order('Pull-Up', 'Dip');
    for (const e of LIBRARY) if (e.name !== 'Box Jump') expect(standardFor(e, 'women')!.levels[2]!, e.name).toBeLessThan(standardFor(e, 'men')!.levels[2]!);
  });
  test('each closest exercise exists and has numbers of its own', () => {
    expect(Object.keys(data.closest).sort()).toEqual([...MUSCLES].sort());
    for (const by of Object.values(data.closest)) for (const [equipment, name] of Object.entries(by)) {
      expect(EQUIPMENT).toContain(equipment);
      expect(standardFor(lib(name), 'men'), name).toMatchObject({ like: null });
    }
  });
});

describe('finding a standard', () => {
  test('by name in any spelling, or by another name of the same exercise', () => {
    expect(standardFor(own('bench press (barbell)'), 'men')).toEqual(standardFor(lib('Barbell Bench Press'), 'men'));
    expect(standardFor(own('My Favourite Press', { aliases: [nameKey('Pec Deck')] }), 'men')).toEqual(standardFor(lib('Pec Deck'), 'men'));
  });
  test('each kind is measured its own way', () => {
    const kind = (name: string) => standardFor(lib(name), 'men')!.kind;
    expect(['Lat Pulldown', 'Pull-Up', 'Assisted Pull-Up', "Farmer's Carry", 'Hanging Leg Raise'].map(kind)).toEqual(['load', 'bodyweight', 'assisted', 'distance', 'reps']);
    expect(standardFor(lib('Assisted Pull-Up'), 'men')!.levels).toEqual(standardFor(lib('Pull-Up'), 'men')!.levels);
  });
  test('an exercise of your own borrows the closest one and says so', () => {
    const s = standardFor(own('Incline-Bench Rear Delt Raise', { primary: 'rear delts', equipment: 'dumbbell' }), 'men')!;
    expect(s.like).toBe('Dumbbell Rear Delt Fly');
    expect(s.levels).toEqual(standardFor(lib('Dumbbell Rear Delt Fly'), 'men')!.levels);
  });
  test('jumps and carries of your own are not ranked, and neither is a combination with nothing close', () => {
    expect(standardFor(own('Broad Jump', { primary: 'quads', equipment: 'bodyweight', steady: true }), 'men')).toBeNull();
    expect(standardFor(own('Dead Hang', { primary: 'forearms', equipment: 'bodyweight' }), 'men')).toBeNull();
  });
  test('ordinary exercises of your own all find something close', () => {
    for (const name of ['Barbell Calf Raise', 'Cable Calf Raise', 'Cable Wrist Curl', 'Machine Wrist Curl', 'Dumbbell Crunch', 'Dumbbell Side Bend', 'Cable Leg Curl', 'Machine Back Extension', 'Glute Bridge', 'Pike Push Up']) {
      expect(standardFor(own(name, guessDetails(name)), 'men')?.like, name).toBeTruthy();
    }
  });
  test('a built-in exercise keeps its numbers when you rename it', () => {
    const renamed = { ...lib('Leg Extension'), name: 'Leg Extension (blue one)', key: nameKey('Leg Extension (blue one)') };
    expect(standardFor(renamed, 'men')).toEqual(standardFor(lib('Leg Extension'), 'men'));
  });
  test('your own Gold mark moves every level with it', () => {
    const plain = standardFor(lib('Pec Deck'), 'men')!.levels;
    standardFor({ ...lib('Pec Deck'), rankScale: 0.8 }, 'men')!.levels.forEach((l, i) => expect(l).toBeCloseTo(plain[i]! * 0.8, 6));
    expect(standardFor({ ...lib('Pec Deck'), rankScale: null }, 'men')!.levels).toEqual(plain);
  });
});
