import type { RestTimer, SessionEntry, SetLog, Settings } from '../db/types';

/** Exercises in training order. Those sharing a superset tag are one block. */
export function blocks(entries: SessionEntry[]): SessionEntry[][] {
  const out: SessionEntry[][] = [];
  for (const e of [...entries].sort((a, b) => a.order - b.order)) {
    const block = e.superset ? out.find((b) => b[0]!.superset === e.superset) : undefined;
    if (block) block.push(e);
    else out.push([e]);
  }
  return out;
}

const byOrder = (a: SetLog, b: SetLog) => a.order - b.order;

/** Every set in the order it should be done: warm-ups, then rounds, with drops after their set. */
export function sequence(entries: SessionEntry[], sets: SetLog[]): SetLog[] {
  return blocks(entries.filter((e) => !e.skipped)).flatMap((block) => {
    const own = block.map((e) => sets.filter((s) => s.entryId === e.id).sort(byOrder));
    const rounds = Math.max(0, ...own.flat().filter((s) => s.type === 'working').map((s) => s.setNumber));
    const out = own.flatMap((list) => list.filter((s) => s.type === 'warmup'));
    for (let round = 1; round <= rounds; round++) {
      for (const list of own) {
        for (const s of list.filter((x) => x.type === 'working' && x.setNumber === round)) {
          out.push(s, ...list.filter((d) => d.type === 'drop' && d.parentId === s.id));
        }
      }
    }
    return out;
  });
}

/** Sets still to do. Warm-ups are over once a working set of the same exercise is logged. */
export function openSets(entries: SessionEntry[], sets: SetLog[]): SetLog[] {
  const started = new Set(sets.filter((s) => s.type === 'working' && s.at != null).map((s) => s.entryId));
  return sequence(entries, sets).filter((s) => s.at == null && !(s.type === 'warmup' && started.has(s.entryId)));
}

export const nextSet = (entries: SessionEntry[], sets: SetLog[]): SetLog | null => openSets(entries, sets)[0] ?? null;

/**
 * Seconds of rest after logging a set, or null for none. There is no rest inside a
 * superset round, between a set and its drops, or after the last set of the workout.
 */
export function restAfter(entries: SessionEntry[], sets: SetLog[], logged: SetLog, settings: Pick<Settings, 'warmupRest'>): number | null {
  if (!nextSet(entries, sets)) return null;
  if (logged.type === 'warmup') return settings.warmupRest;
  const block = blocks(entries).find((b) => b.some((e) => e.id === logged.entryId))?.filter((e) => !e.skipped) ?? [];
  const roundOpen = sets.some(
    (s) =>
      s.at == null && s.type !== 'warmup' && s.setNumber === logged.setNumber && block.some((e) => e.id === s.entryId),
  );
  return roundOpen ? null : (block.find((e) => e.id === logged.entryId)?.rest ?? null);
}

/** The exercise that has just been finished and still needs its reps-in-reserve answer. */
export function pendingRir(entries: SessionEntry[], sets: SetLog[]): SessionEntry | null {
  const finished = entries
    .filter((e) => !e.skipped && !e.rirDone)
    .map((e) => ({ e, own: sets.filter((s) => s.entryId === e.id && s.type !== 'warmup') }))
    .filter(({ own }) => own.length > 0 && own.every((s) => s.at != null))
    .map(({ e, own }) => ({ e, at: Math.max(...own.map((s) => s.at!)) }));
  return finished.sort((a, b) => b.at - a.at)[0]?.e ?? null;
}

/** Always worked out from the stored end time. iOS stops timers when the phone locks. */
export function restView(timer: RestTimer, now: number): { remaining: number; over: number; fraction: number } {
  const left = timer.endsAt - now;
  const total = timer.endsAt - timer.startedAt;
  return {
    remaining: Math.max(0, Math.ceil(left / 1000)),
    over: Math.max(0, Math.floor(-left / 1000)),
    fraction: total > 0 ? Math.min(1, Math.max(0, left / total)) : 0,
  };
}
