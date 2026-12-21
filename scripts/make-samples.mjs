// Writes samples/: one program per format. Run with `npm run samples`.
import { mkdirSync, writeFileSync } from 'node:fs';
import writeXlsx from 'write-excel-file/node';

mkdirSync('samples', { recursive: true });
const HEAD = ['Day', 'Exercise', 'Sets', 'Reps', 'Rest (seconds)', 'Superset', 'Notes'];

// Sixteen week tabs: four-week blocks, with weeks 8 and 16 as deloads.
const week = (n) => {
  const strength = n <= 8 ? '6-8' : '4-6';
  const size = n <= 8 ? '8–12' : '8-10';
  const light = n % 8 === 0;
  const s = (sets) => (light ? Math.ceil(sets / 2) : sets);
  return [
    ['Day 1 - Chest & Back (Strength)', 'Barbell Bench Press', s(4), strength, 150, 'SS1', light ? 'DELOAD week, keep it easy' : null],
    ['Day 1 - Chest & Back (Strength)', 'Barbell Row', s(4), strength, 150, 'SS1', null],
    ['Day 1 - Chest & Back (Strength)', 'Incline Dumbbell Press', s(3), size, 90, null, null],
    ['Day 1 - Chest & Back (Strength)', 'Lat Pulldown', s(3), size, 90, null, null],
    ['Day 1 - Chest & Back (Strength)', 'Cable Fly', s(3), '12-15', 60, null, 'Drop set on the last set'],
    ['Day 2 - Legs', 'Barbell Back Squat', s(4), strength, 180, null, null],
    ['Day 2 - Legs', 'Romanian Deadlift', s(3), size, 120, null, null],
    ['Day 2 - Legs', 'Leg Extension', s(3), '10-15', 60, 'SS1', null],
    ['Day 2 - Legs', 'Seated Leg Curl', s(3), '10-15', 60, 'SS1', null],
    ['Day 2 - Legs', 'Standing Calf Raise', s(4), '10-15', 60, null, 'Optional'],
    ['Day 3 - Shoulders & Arms', 'Overhead Press', s(4), strength, 150, null, null],
    ['Day 3 - Shoulders & Arms', 'Dumbbell Lateral Raise', s(4), '12-15', 60, null, null],
    ['Day 3 - Shoulders & Arms', 'EZ Bar Curl', s(3), size, 60, 'SS1', null],
    ['Day 3 - Shoulders & Arms', 'Rope Tricep Pushdown', s(3), size, 60, 'SS1', null],
    ['Day 3 - Shoulders & Arms', 'Face Pull', s(3), '12-15', 60, null, 'Optional'],
    ['Day 4 - Chest & Back (Volume)', 'Pull-Up', s(3), 'AMRAP', 120, null, null],
    ['Day 4 - Chest & Back (Volume)', 'Barbell Bench Press', s(3), size, 120, null, null],
    ['Day 4 - Chest & Back (Volume)', 'Seated Cable Row', s(3), size, 90, null, null],
    ['Day 4 - Chest & Back (Volume)', 'Pec Deck', s(3), '12-15', 60, null, null],
  ];
};
const cell = (value) => (value == null ? null : { value });
await writeXlsx(
  Array.from({ length: 16 }, (_, i) => ({
    sheet: `Week ${i + 1}`,
    data: [HEAD.map((value) => ({ value, fontWeight: 'bold' })), ...week(i + 1).map((r) => r.map(cell))],
    columns: [{ width: 34 }, { width: 26 }, { width: 6 }, { width: 9 }, { width: 14 }, { width: 10 }, { width: 28 }],
  })),
).toFile('samples/four-day-16-weeks.xlsx');

// One sheet with a Week column.
const full = [];
for (let w = 1; w <= 4; w++) {
  const note = w === 4 ? 'DELOAD' : '';
  const sets = w === 4 ? 2 : 3;
  full.push(
    [w, 'Day 1 - Full Body A', 'Barbell Back Squat', sets, '5-8', 180, '', note],
    [w, 'Day 1 - Full Body A', 'Dumbbell Bench Press', sets, '8-12', 90, 'SS1', ''],
    [w, 'Day 1 - Full Body A', 'Seated Cable Row', sets, '8-12', 90, 'SS1', ''],
    [w, 'Day 1 - Full Body A', 'Hanging Leg Raise', sets, 'AMRAP', 60, '', 'Optional'],
    [w, 'Day 2 - Full Body B', 'Barbell Deadlift', sets, '4-6', 180, '', note],
    [w, 'Day 2 - Full Body B', 'Barbell Overhead Press', sets, '5-8', 120, '', ''],
    [w, 'Day 2 - Full Body B', 'Lat Pulldown', sets, '8-12', 90, '', ''],
  );
}
const quote = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : v);
writeFileSync('samples/full-body-4-weeks.csv', [['Week', ...HEAD], ...full].map((r) => r.map(quote).join(',')).join('\n') + '\n');

// One week that repeats for eight.
const ex = (name, sets, reps, rest, more = {}) => ({ name, sets, reps, rest, ...more });
writeFileSync('samples/push-pull-legs.json', JSON.stringify({
  format: 'overload-program', version: 1, name: 'Push Pull Legs', repeat: 8,
  weeks: [{ week: 1, days: [
    { label: 'Day 1 - Push', exercises: [
      ex('Barbell Bench Press', 3, '8-12', 120, { superset: 'SS1' }), ex('Dumbbell Lateral Raise', 3, '10-15', 60, { superset: 'SS1' }),
      ex('Machine Shoulder Press', 3, '8-12', 90), ex('Rope Tricep Pushdown', 3, '10-15', 60, { dropSet: true }),
    ] },
    { label: 'Day 2 - Pull', exercises: [
      ex('Barbell Row', 3, '8-12', 120), ex('Pull-Up', 3, 'AMRAP', 120), ex('Face Pull', 3, '12-15', 60, { optional: true }), ex('EZ-Bar Curl', 3, '8-12', 60),
    ] },
    { label: 'Day 3 - Legs', exercises: [
      ex('Barbell Back Squat', 4, '5-8', 180), ex('Barbell Romanian Deadlift', 3, '8-12', 120), ex('Leg Extension', 3, '10-15', 60, { superset: 'SS1' }),
      ex('Lying Leg Curl', 3, '10-15', 60, { superset: 'SS1' }), ex('Standing Calf Raise', 4, '10-15', 60, { optional: true }),
    ] },
  ] }],
}, null, 2) + '\n');
