import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { LIBRARY } from '../src/db/library';
import { defaultSettings } from '../src/db/defaults';
import { changeUnits, ensureSeeded, getSettings, incrementFor, updateSettings } from '../src/db/setup';
import { nameKey } from '../src/import/names';
import { gridFor } from '../src/workout/history';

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

test('two settings saved at the same moment are both kept', async () => {
  await ensureSeeded();
  await Promise.all([updateSettings({ barWeight: 35 }), updateSettings({ plates: [45, 25] }), updateSettings((s) => ({ increments: { ...s.increments, cable: 10 } }))]);
  expect(await getSettings()).toMatchObject({ barWeight: 35, plates: [45, 25], increments: { barbell: 5, cable: 10 } });
});

describe('a bar of its own', () => {
  beforeEach(ensureSeeded);
  const grid = async (id: string) => gridFor((await db.exercises.get(id))!, await getSettings());
  test('an EZ bar is lighter than the default bar', async () => {
    expect(await grid('lib-ez-bar-curl')).toMatchObject({ min: 25, barbell: { bar: 25 } });
    expect(await grid('lib-barbell-curl')).toMatchObject({ min: 45, barbell: { bar: 45 } });
  });
  test('a T-bar is loaded at one end, so it has no bar or sides', async () => {
    expect((await grid('lib-t-bar-row')).barbell).toBeNull();
  });
  test('the default bar follows Settings, an own bar does not', async () => {
    await db.exercises.update('lib-trap-bar-deadlift', { barWeight: 60 });
    await updateSettings({ barWeight: 35 });
    expect((await grid('lib-barbell-curl')).min).toBe(35);
    expect((await grid('lib-trap-bar-deadlift')).min).toBe(60);
  });
  test('switching units and back gives the same bars', async () => {
    await db.exercises.update('lib-trap-bar-deadlift', { barWeight: 55 });
    await changeUnits('kg');
    expect((await grid('lib-ez-bar-curl')).min).toBe(11.5);
    await changeUnits('lb');
    expect([(await grid('lib-ez-bar-curl')).min, (await grid('lib-trap-bar-deadlift')).min]).toEqual([25, 55]);
  });
});

describe('repairing exercises saved by an older version', () => {
  const old = (id: string) => { const { barWeight: _, steady: __, ...e } = LIBRARY.find((x) => x.id === id)!; return e; };
  /** A phone from before the repair: no marker in settings, and rows as they were saved then. */
  async function oldPhone(units: 'lb' | 'kg' = 'lb') {
    const { library: _, ...settings } = { ...defaultSettings(1), units };
    await db.settings.put(settings as never);
    await db.exercises.bulkPut([
      { ...old('lib-t-bar-row'), equipment: 'barbell', notes: 'Plate on the floor' }, old('lib-ez-bar-curl'), old('lib-farmers-carry'),
      { ...old('lib-box-jump'), id: 'jump', custom: true, equipment: 'barbell', primary: 'chest', secondary: [] },
      { ...old('lib-meadows-row'), id: 'meadows', custom: true, equipment: 'barbell', secondary: [] },
    ]);
  }
  test('fixes the wrong bars, muscles and equipment, and keeps ids and notes', async () => {
    await oldPhone();
    await ensureSeeded();
    expect(await db.exercises.get('lib-t-bar-row')).toMatchObject({ equipment: 'machine', notes: 'Plate on the floor' });
    expect(await db.exercises.get('lib-ez-bar-curl')).toMatchObject({ barWeight: 25 });
    expect(await db.exercises.get('lib-farmers-carry')).toMatchObject({ steady: true });
    expect(await db.exercises.get('jump')).toMatchObject({ equipment: 'bodyweight', primary: 'quads', secondary: ['glutes', 'calves'], steady: true });
    expect(await db.exercises.get('meadows')).toMatchObject({ equipment: 'machine', primary: 'upper back' });
    expect(await db.exercises.get('lib-box-jump')).toBeUndefined();
  });
  test('runs once, so a later change of yours stays', async () => {
    await oldPhone();
    await ensureSeeded();
    await db.exercises.update('lib-t-bar-row', { equipment: 'barbell' });
    await db.exercises.update('lib-ez-bar-curl', { barWeight: null });
    await db.exercises.update('jump', { steady: false });
    await ensureSeeded();
    expect(await db.exercises.get('lib-t-bar-row')).toMatchObject({ equipment: 'barbell' });
    expect((await db.exercises.get('lib-ez-bar-curl'))!.barWeight).toBeNull();
    expect((await db.exercises.get('jump'))!.steady).toBe(false);
  });
  test('leaves details you already corrected by hand', async () => {
    await oldPhone();
    await db.exercises.update('meadows', { equipment: 'dumbbell' });
    await db.exercises.update('jump', { equipment: 'bodyweight', primary: 'glutes' });
    await ensureSeeded();
    expect(await db.exercises.get('meadows')).toMatchObject({ equipment: 'dumbbell' });
    expect(await db.exercises.get('jump')).toMatchObject({ primary: 'glutes', steady: true });
  });
  test('a jump logged with a weight keeps its equipment, so the weight is not read as added load', async () => {
    await oldPhone();
    await db.sets.add({ id: 's', sessionId: 'x', entryId: 'e', exerciseId: 'jump', order: 0, setNumber: 1, type: 'working', parentId: null, weight: 45, reps: 3, targetReps: 3, rir: null, at: 5 });
    await ensureSeeded();
    expect(await db.exercises.get('jump')).toMatchObject({ equipment: 'barbell', primary: 'quads', steady: true });
  });
  test('uses kilograms when the app does', async () => {
    await oldPhone('kg');
    await ensureSeeded();
    expect((await db.exercises.get('lib-ez-bar-curl'))!.barWeight).toBe(11.5);
  });
});
