import { db } from './db';
import type { Muscle } from './types';
import type { RecordSet } from '../engine/records';

/** Logged working sets with their dates, in order. Weights stay in pounds. */
export async function recordSets(exerciseIds?: string[]): Promise<RecordSet[]> {
  const rows = exerciseIds ? await db.sets.where('exerciseId').anyOf(exerciseIds).toArray() : await db.sets.toArray();
  const sessions = new Map((await db.sessions.toArray()).map((s) => [s.id, s]));
  return rows
    .filter((s) => s.type === 'working' && s.at != null && s.reps != null && sessions.has(s.sessionId))
    .map((s) => ({ id: s.id, exerciseId: s.exerciseId, sessionId: s.sessionId, date: sessions.get(s.sessionId)!.date, at: s.at!, weight: s.weight ?? 0, reps: s.reps! }))
    .sort((a, b) => a.at - b.at);
}

/** One item per working set logged between two dates, both included. */
export async function setsBetween(from: string, to: string): Promise<{ primary: Muscle; secondary: Muscle[] }[]> {
  const sessions = await db.sessions.where('date').between(from, to, true, true).primaryKeys();
  const sets = await db.sets.where('sessionId').anyOf(sessions).filter((s) => s.type === 'working' && s.at != null).toArray();
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  return sets.flatMap((s) => {
    const e = exercises.get(s.exerciseId);
    return e ? [{ primary: e.primary, secondary: e.secondary }] : [];
  });
}
