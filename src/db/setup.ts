import { db } from './db';
import { defaultSettings, UNIT_DEFAULTS } from './defaults';
import { LIBRARY } from './library';
import type { Exercise, Settings, Units } from './types';

/** Runs on every start. Adds the settings row and any library exercise that is missing. */
export async function ensureSeeded(): Promise<void> {
  await db.transaction('rw', db.exercises, db.settings, async () => {
    const existing = await db.exercises.toArray();
    const ids = new Set(existing.map((e) => e.id));
    const keys = new Set(existing.map((e) => e.key));
    const missing = LIBRARY.filter((e) => !ids.has(e.id) && !keys.has(e.key));
    if (missing.length) await db.exercises.bulkAdd(missing);
    // Also fills in settings that did not exist when an older version or backup saved them.
    await db.settings.put({ ...defaultSettings(Date.now()), ...(await db.settings.get('app')) });
  });
}

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('app')) ?? defaultSettings(Date.now());
}

export async function updateSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await db.settings.put(next);
  return next;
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
    await db.exercises.filter((e) => e.increment != null).modify((e) => {
      e.increment = Math.max(0.5, Math.round(e.increment! * factor * 2) / 2);
    });
    await updateSettings({ units, ...structuredClone(UNIT_DEFAULTS[units]) });
  });
}
