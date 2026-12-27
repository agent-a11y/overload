import { db } from './db';
import { defaultSettings, LIBRARY_VERSION, UNIT_DEFAULTS } from './defaults';
import { LIBRARY } from './library';
import { noteRuns, repairExercises } from './repair';
import { convertBar } from '../lib/units';
import type { Exercise, Settings, Units } from './types';

/** Runs on every start. Adds the settings row and any library exercise that is missing, and corrects old data once. */
export async function ensureSeeded(): Promise<void> {
  await db.transaction('rw', [db.exercises, db.settings, db.sets, db.sessions, db.programs], async () => {
    const saved = await db.settings.get('app');
    // Also fills in settings that did not exist when an older version or backup saved them.
    const settings: Settings = { ...defaultSettings(Date.now()), ...saved };
    const existing = await db.exercises.toArray();
    const ids = new Set(existing.map((e) => e.id));
    const keys = new Set(existing.map((e) => e.key));
    const missing = LIBRARY.filter((e) => !ids.has(e.id) && !keys.has(e.key));
    if (missing.length) await db.exercises.bulkAdd(missing.map((e) => (e.barWeight == null ? e : { ...e, barWeight: convertBar(e.barWeight, 'lb', settings.units) })));
    const had = saved ? saved.library ?? 1 : LIBRARY_VERSION;
    if (had < 2) await repairExercises(settings.units);
    if (had < 3) await noteRuns();
    await db.settings.put({ ...settings, library: LIBRARY_VERSION });
  });
}

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('app')) ?? defaultSettings(Date.now());
}

type Patch = Partial<Omit<Settings, 'id'>>;

/**
 * Reads and writes in one step, so two changes made at the same moment are both kept. Pass a
 * function to change part of a list or group: it gets the saved values, not the ones on screen.
 */
export async function updateSettings(patch: Patch | ((now: Settings) => Patch)): Promise<Settings> {
  return db.transaction('rw', db.settings, async () => {
    const now = await getSettings();
    const next = { ...now, ...(typeof patch === 'function' ? patch(now) : patch) };
    await db.settings.put(next);
    return next;
  });
}

export function incrementFor(exercise: Pick<Exercise, 'equipment' | 'increment'>, settings: Settings): number {
  return exercise.increment ?? settings.increments[exercise.equipment];
}

/**
 * Logged weights are stored in pounds, so history converts on display. Bar, plates and
 * steps live in the display unit, so they move to that unit's standard values.
 */
export async function changeUnits(units: Units): Promise<void> {
  await db.transaction('rw', db.exercises, db.settings, async () => {
    const settings = await getSettings();
    if (settings.units === units) return;
    const factor = units === 'kg' ? 1 / 2.2046226218 : 2.2046226218;
    await db.exercises.toCollection().modify((e) => {
      if (e.increment != null) e.increment = Math.max(0.5, Math.round(e.increment * factor * 2) / 2);
      if (e.barWeight != null) e.barWeight = convertBar(e.barWeight, settings.units, units);
    });
    await updateSettings({ units, ...structuredClone(UNIT_DEFAULTS[units]) });
  });
}
