import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Exercise, Session, SessionEntry, SetLog } from '../db/types';
import { recordSets } from '../db/stats';
import { findRecords, type RecordEvent } from '../engine/records';
import { activeSession } from './session';

export interface WorkoutData { session: Session; entries: SessionEntry[]; sets: SetLog[]; exercises: Map<string, Exercise> }

/** Everything one session needs, kept live. Null when there is no such session. */
export function useWorkout(sessionId?: string): WorkoutData | null | undefined {
  return useLiveQuery(async () => {
    const session = sessionId ? await db.sessions.get(sessionId) : await activeSession();
    if (!session) return null;
    const [entries, sets] = await Promise.all([
      db.entries.where({ sessionId: session.id }).sortBy('order'),
      db.sets.where({ sessionId: session.id }).sortBy('order'),
    ]);
    const exercises = await db.exercises.bulkGet([...new Set(entries.map((e) => e.exerciseId))]);
    return { session, entries, sets, exercises: new Map(exercises.filter((e) => e != null).map((e) => [e.id, e])) };
  }, [sessionId]);
}

/** Records set in this session so far, by set. */
export function useSessionRecords(sessionId: string | undefined): RecordEvent[] {
  return useLiveQuery(async () => {
    if (!sessionId) return [];
    const ids = [...new Set((await db.entries.where({ sessionId }).toArray()).map((e) => e.exerciseId))];
    return findRecords(await recordSets(ids)).filter((r) => r.set.sessionId === sessionId);
  }, [sessionId]) ?? [];
}
