import type { Settings, Units, VolumeBand } from './types';

export const DEFAULT_BAND: VolumeBand = { min: 10, max: 20 };

/** Goes up when built-in exercises were wrong and saved copies need correcting. See db/repair.ts. */
export const LIBRARY_VERSION = 2;

export const UNIT_DEFAULTS: Record<Units, Pick<Settings, 'barWeight' | 'plates' | 'increments'>> = {
  lb: {
    barWeight: 45,
    plates: [45, 35, 25, 10, 5, 2.5],
    increments: { barbell: 5, dumbbell: 5, machine: 5, cable: 5, bodyweight: 5 },
  },
  kg: {
    barWeight: 20,
    plates: [25, 20, 15, 10, 5, 2.5, 1.25],
    increments: { barbell: 2.5, dumbbell: 2.5, machine: 2.5, cable: 2.5, bodyweight: 2.5 },
  },
};

export function defaultSettings(now: number): Settings {
  return {
    id: 'app',
    units: 'lb',
    ...structuredClone(UNIT_DEFAULTS.lb),
    defaultRest: 90,
    warmupRest: 60,
    volume: {},
    lastBackupAt: null,
    library: LIBRARY_VERSION,
    createdAt: now,
    sex: null,
    bodyweightExponent: 0.67,
    referenceBodyweight: null,
  };
}
