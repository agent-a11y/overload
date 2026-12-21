import { PROGRESSION } from './config';
import { bestE1rm, epley } from './e1rm';

export type RecordKind = 'weight' | 'reps' | 'e1rm';

/** A logged working set. */
export interface RecordSet { id: string; exerciseId: string; sessionId: string; date: string; at: number; weight: number; reps: number }
export interface RecordEvent { set: RecordSet; kind: RecordKind; value: number; previous: number; rough: boolean }
export interface Bests {
  heaviest: RecordSet | null;
  e1rm: { set: RecordSet; value: number; rough: boolean } | null;
  /** Most reps at each weight, heaviest first. */
  repsAt: { weight: number; set: RecordSet }[];
}

const EPS = 1e-6;
const key = (weight: number) => Math.round(weight * 100) / 100;

interface Running { session: string; first: boolean; weight: number; solid: number | null; rough: number | null; reps: Map<number, number> }

/** Walks every set in order and notes each time a best is beaten. The first session is the baseline. */
export function findRecords(sets: RecordSet[]): RecordEvent[] {
  const events: RecordEvent[] = [];
  const state = new Map<string, Running>();
  for (const set of [...sets].sort((a, b) => a.at - b.at)) {
    if (set.reps < 1) continue;
    let best = state.get(set.exerciseId);
    if (!best) state.set(set.exerciseId, (best = { session: set.sessionId, first: true, weight: -Infinity, solid: null, rough: null, reps: new Map() }));
    if (best.first && set.sessionId !== best.session) best.first = false;
    const note = (kind: RecordKind, value: number, previous: number | null | undefined, rough = false) => {
      if (!best.first && previous != null && value > previous + EPS) events.push({ set, kind, value, previous, rough });
    };

    note('weight', set.weight, best.weight);
    best.weight = Math.max(best.weight, set.weight);

    const at = key(set.weight);
    const reps = best.reps.get(at);
    // Only a record if no heavier weight was done for as many reps.
    const heavier = Math.max(0, ...[...best.reps].filter(([w]) => w > at).map(([, r]) => r));
    if (set.reps > heavier) note('reps', set.reps, reps);
    best.reps.set(at, Math.max(reps ?? 0, set.reps));

    if (set.weight > 0) {
      const value = epley(set.weight, set.reps);
      if (set.reps <= PROGRESSION.roughAboveReps) {
        note('e1rm', value, best.solid);
        best.solid = Math.max(best.solid ?? 0, value);
      } else {
        // A rough estimate only counts while there is no solid one to compare with.
        if (best.solid == null) note('e1rm', value, best.rough, true);
        best.rough = Math.max(best.rough ?? 0, value);
      }
    }
  }
  return events;
}

/** One line per kind and workout, compared with the best before that workout. Newest first. */
export function recordFeed(events: RecordEvent[]): RecordEvent[] {
  const best = new Map<string, RecordEvent>();
  for (const e of events) {
    const id = [e.set.sessionId, e.set.exerciseId, e.kind, e.kind === 'reps' ? key(e.set.weight) : ''].join('|');
    const earlier = best.get(id);
    best.set(id, earlier ? { ...e, previous: Math.min(earlier.previous, e.previous) } : e);
  }
  return [...best.values()].sort((a, b) => b.set.at - a.set.at);
}

export function currentBests(sets: RecordSet[]): Bests {
  const better = (a: RecordSet | null | undefined, b: RecordSet, more: (x: RecordSet) => number) => (!a || more(b) > more(a) ? b : a);
  let heaviest: RecordSet | null = null;
  const reps = new Map<number, RecordSet>();
  for (const s of sets) {
    heaviest = better(heaviest, s, (x) => x.weight * 1000 + x.reps);
    reps.set(key(s.weight), better(reps.get(key(s.weight)), s, (x) => x.reps));
  }
  const best = bestE1rm(sets);
  return {
    heaviest,
    e1rm: best && { value: best.value, rough: best.rough, set: sets.find((s) => s.weight === best.weight && s.reps === best.reps)! },
    repsAt: [...reps].sort((a, b) => b[0] - a[0]).map(([weight, set]) => ({ weight, set })),
  };
}
