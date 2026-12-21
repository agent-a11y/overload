import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { LIBRARY } from '../src/db/library';
import { changeUnits, ensureSeeded, getSettings, incrementFor, updateSettings } from '../src/db/setup';
import { nameKey } from '../src/import/names';

beforeEach(async () => { await db.delete(); await db.open(); });

describe('first run', () => {
  test('fills the library and default settings once', async () => {
    await ensureSeeded();
    await ensureSeeded();
    expect(await db.exercises.count()).toBe(LIBRARY.length);
    expect(await getSettings()).toMatchObject({ units: 'lb', barWeight: 45, defaultRest: 90, plates: [45, 35, 25, 10, 5, 2.5] });
  });
  test('a later run keeps your edits and adds only what is missing', async () => {
    await ensureSeeded();
    const bench = (await db.exercises.where('key').equals(nameKey('Bench Press (Barbell)')).first())!;
    await db.exercises.update(bench.id, { notes: 'Rack pin 8', increment: 2.5 });
    await db.exercises.delete('lib-leg-press');
    await ensureSeeded();
    expect(await db.exercises.get(bench.id)).toMatchObject({ notes: 'Rack pin 8', increment: 2.5 });
    expect(await db.exercises.get('lib-leg-press')).toBeDefined();
  });
  test('never collides with a custom exercise that already has a library name', async () => {
    await db.exercises.add({ ...LIBRARY[0]!, id: 'mine', custom: true });
    await ensureSeeded();
    expect((await db.exercises.where('key').equals(LIBRARY[0]!.key).toArray()).map((e) => e.id)).toEqual(['mine']);
  });
});

describe('settings', () => {
  beforeEach(ensureSeeded);
  test('an exercise uses its own increment, or the default for its equipment', async () => {
    const s = await updateSettings({ increments: { barbell: 5, dumbbell: 5, machine: 10, cable: 5, bodyweight: 5 } });
    expect(incrementFor({ equipment: 'machine', increment: null }, s)).toBe(10);
    expect(incrementFor({ equipment: 'machine', increment: 2.5 }, s)).toBe(2.5);
  });
  test('switching to kilograms swaps bar, plates and steps, and converts custom steps', async () => {
    await db.exercises.update('lib-leg-press', { increment: 10 });
    await changeUnits('kg');
    expect(await getSettings()).toMatchObject({ units: 'kg', barWeight: 20, increments: { barbell: 2.5 } });
    expect((await db.exercises.get('lib-leg-press'))!.increment).toBe(4.5);
    await changeUnits('kg');
    expect((await db.exercises.get('lib-leg-press'))!.increment).toBe(4.5);
  });
});
