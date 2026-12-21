import { describe, expect, test } from 'vitest';
import { LIBRARY } from '../src/db/library';
import { EQUIPMENT, MUSCLES } from '../src/db/types';
import { ExerciseIndex, guessDetails, nameKey } from '../src/import/names';

describe('nameKey', () => {
  test('ignores case, punctuation, word order and plurals', () => {
    const key = nameKey('Barbell Bench Press');
    expect(nameKey('bench press (barbell)')).toBe(key);
    expect(nameKey('  BENCH-PRESS,  Barbell ')).toBe(key);
    expect(nameKey('Dumbbell Lateral Raises')).toBe(nameKey('Dumbbell Lateral Raise'));
  });
  test('expands common gym abbreviations', () => {
    expect(nameKey('DB Shoulder Press')).toBe(nameKey('Dumbbell Shoulder Press'));
    expect(nameKey('BB Row')).toBe(nameKey('Barbell Row'));
    expect(nameKey('RDL')).toBe(nameKey('Romanian Deadlift'));
  });
  test('treats joined and split words the same', () => {
    expect(nameKey('Pullups')).toBe(nameKey('Pull-Up'));
    expect(nameKey('Lat Pull Down')).toBe(nameKey('Lat Pulldown'));
    expect(nameKey('T-Bar Row')).toBe(nameKey('TBar Row'));
    expect(nameKey('Cable Flyes')).toBe(nameKey('Cable Fly'));
  });
  test('keeps different exercises apart', () => {
    expect(nameKey('Incline Dumbbell Press')).not.toBe(nameKey('Dumbbell Press'));
    expect(nameKey('Leg Press')).not.toBe(nameKey('Leg Curl'));
  });
});

describe('library', () => {
  test('has about 150 exercises with valid tags', () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(145);
    for (const e of LIBRARY) {
      expect(MUSCLES, e.name).toContain(e.primary);
      expect(EQUIPMENT, e.name).toContain(e.equipment);
      for (const m of e.secondary) expect(MUSCLES, e.name).toContain(m);
      expect(e.secondary, e.name).not.toContain(e.primary);
    }
  });
  test('has no two exercises that answer to the same name', () => {
    const owner = new Map<string, string>();
    for (const e of LIBRARY) {
      for (const k of new Set([e.key, ...(e.aliases ?? [])])) {
        expect(owner.get(k), `"${e.name}" and "${owner.get(k)}" share "${k}"`).toBeUndefined();
        owner.set(k, e.name);
      }
    }
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length);
  });
});

describe('ExerciseIndex', () => {
  const index = new ExerciseIndex(LIBRARY);
  test.each([
    ['Bench Press', 'Barbell Bench Press'],
    ['DB Bench Press', 'Dumbbell Bench Press'],
    ['Pull Ups', 'Pull-Up'],
    ['Lat Pull-down', 'Lat Pulldown'],
    ['RDL', 'Barbell Romanian Deadlift'],
    ['OHP', 'Barbell Overhead Press'],
  ])('finds %s as %s', (input, expected) => {
    expect(index.find(input)?.name).toBe(expected);
  });
  test('knows landmine rows and jumps, and does not treat them as a loaded barbell', () => {
    // A landmine is loaded at one end, so bar weight and plates per side would both be wrong.
    expect(index.find('Meadows Row')).toMatchObject({ equipment: 'machine', primary: index.find('T-Bar Row')!.primary });
    expect(index.find('Box Jumps')).toMatchObject({ equipment: 'bodyweight', primary: 'quads' });
  });
  test('never guesses: a near miss is unknown', () => {
    expect(index.find('Bench Pres')).toBeUndefined();
    expect(index.find('Reverse Zottman Hammer Thing')).toBeUndefined();
  });
});

describe('guessDetails', () => {
  test('reads equipment and muscle from the words in the name', () => {
    expect(guessDetails('Cable Kneeling Lat Prayer')).toMatchObject({ equipment: 'cable', primary: 'lats' });
    expect(guessDetails('Smith Machine Hack Squat Thing')).toMatchObject({ equipment: 'machine', primary: 'quads' });
    expect(guessDetails('Seated Broad Jump')).toMatchObject({ equipment: 'bodyweight', primary: 'quads' });
    expect(guessDetails('Half-Kneeling Landmine Press')).toMatchObject({ equipment: 'machine', primary: 'front delts' });
    expect(guessDetails('DB Spider Curl Variation')).toMatchObject({ equipment: 'dumbbell', primary: 'biceps' });
  });
});
