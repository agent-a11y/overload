import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { LIBRARY } from '../src/db/library';
import { matchNames } from '../src/import/save';
import { readProgram } from '../src/import/read';

const load = (path: string) => {
  const bytes = readFileSync(path);
  return readProgram(path.split('/').pop()!, new Uint8Array(bytes).buffer);
};

describe('samples/', () => {
  test('.xlsx with a tab per week', async () => {
    const p = await load('samples/four-day-16-weeks.xlsx');
    expect(p).toMatchObject({ weekCount: 16, repeating: false, errors: [], warnings: [] });
    expect(p.weeks.filter((w) => w.deload).map((w) => w.week)).toEqual([8, 16]);
    expect(p.weeks.every((w) => w.days.length === 4)).toBe(true);
    expect(p.weeks[0]!.days[0]!.exercises[0]).toMatchObject({ repMin: 6, repMax: 8, superset: 'SS1' });
  });
  test('single-sheet .csv with a Week column', async () => {
    const p = await load('samples/full-body-4-weeks.csv');
    expect(p).toMatchObject({ weekCount: 4, repeating: false, errors: [], warnings: [] });
    expect(p.weeks.filter((w) => w.deload).map((w) => w.week)).toEqual([4]);
  });
  test('.json', async () => {
    expect(await load('samples/push-pull-legs.json')).toMatchObject({ name: 'Push Pull Legs', weekCount: 8, repeating: true, errors: [], warnings: [] });
  });
  test.each(readdirSync('samples'))('%s only uses exercises the library knows', async (file) => {
    expect(matchNames(await load(`samples/${file}`), LIBRARY).unknown).toEqual([]);
  });
});

const own = readdirSync('import-samples').filter((f) => /\.(xlsx|csv|json)$/i.test(f) && !f.startsWith('~$'));
describe.skipIf(!own.length)('import-samples/ (your own files)', () => {
  test.each(own)('%s imports with every row readable', async (file) => {
    const p = await load(`import-samples/${file}`);
    expect(p.weeks.length).toBeGreaterThan(0);
    expect(p.errors).toEqual([]);
  });
});
