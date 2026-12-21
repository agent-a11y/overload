import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../db/db';
import { defaultSettings } from '../db/defaults';
import type { Exercise, Settings } from '../db/types';

const FALLBACK = defaultSettings(0);

export const useSettings = (): Settings => useLiveQuery(() => db.settings.get('app')) ?? FALLBACK;

export const useExercises = (): Map<string, Exercise> | undefined =>
  useLiveQuery(async () => new Map((await db.exercises.orderBy('name').toArray()).map((e) => [e.id, e])));

/** Re-renders on a timer and whenever the app comes back to the front. */
export function useNow(intervalMs: number, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [intervalMs, active]);
  return now;
}
