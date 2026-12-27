import type { PlannedExercise } from '../db/types';
import { newId } from '../lib/id';
import { ADDED_EXERCISE } from './config';

/* Changing the exercises of a day. Pure: rows in, rows out. */

/** A planned exercise without the day it belongs to. Its place in the list is its order. */
export type Row = Omit<PlannedExercise, 'programId' | 'dayId' | 'order'>;

export const newRow = (exerciseId: string): Row => ({
  id: newId(), exerciseId, sets: ADDED_EXERCISE.sets, repMin: ADDED_EXERCISE.repMin, repMax: ADDED_EXERCISE.repMax, amrap: false,
  rest: null, superset: null, dropSet: false, optional: false, notes: '',
});

const FIELDS = ['exerciseId', 'sets', 'repMin', 'repMax', 'amrap', 'rest', 'superset', 'dropSet', 'optional', 'notes'] as const satisfies readonly (keyof Row)[];
/** What sets a deload week apart from a normal one. It never travels between the two. */
const DELOAD_OWN = new Set<string>(['sets', 'dropSet', 'notes']);
/** Together these say how many reps. Half of a range in another week could make nonsense of it. */
const REPS = ['repMin', 'repMax', 'amrap'] as const;

export const rowsEqual = (a: Row[], b: Row[]): boolean =>
  a.length === b.length && a.every((r, i) => r.id === b[i]!.id && FIELDS.every((f) => r[f] === b[i]![f]));

/** Neighbours with the same superset tag, as blocks. */
function blocksOf(rows: Row[]): Row[][] {
  const out: Row[][] = [];
  for (const r of rows) {
    const last = out.at(-1);
    if (last && r.superset && last[0]!.superset === r.superset) last.push(r);
    else out.push([r]);
  }
  return out;
}

/** Puts each superset side by side, at its first exercise. One left alone is no superset. */
export function tidyRows(rows: Row[]): Row[] {
  const out: Row[] = [];
  for (const r of rows) {
    const last = r.superset ? out.findLastIndex((x) => x.superset === r.superset) : -1;
    if (last >= 0) out.splice(last + 1, 0, r);
    else out.push(r);
  }
  return out.map((r) => (r.superset && out.filter((x) => x.superset === r.superset).length === 1 ? { ...r, superset: null } : r));
}

/** Moves an exercise up (-1) or down (1). Inside a superset it trades places, at the edge the whole superset moves. */
export function moveRow(rows: Row[], id: string, direction: 1 | -1): Row[] {
  const blocks = blocksOf(rows);
  const from = blocks.findIndex((b) => b.some((r) => r.id === id));
  const block = blocks[from];
  if (!block) return rows;
  const trade = <T>(list: T[], a: number, b: number) => { const next = [...list]; [next[a], next[b]] = [next[b]!, next[a]!]; return next; };
  const inside = block.findIndex((r) => r.id === id);
  if (block[inside + direction]) return blocks.map((b) => (b === block ? trade(block, inside, inside + direction) : b)).flat();
  return blocks[from + direction] ? trade(blocks, from, from + direction).flat() : rows;
}

function freeTag(rows: Pick<Row, 'superset'>[]): string {
  let n = 1;
  while (rows.some((r) => r.superset === `SS${n}`)) n++;
  return `SS${n}`;
}

/** Joins an exercise to the next one as a superset, or cuts between them. */
export function linkNext(rows: Row[], id: string, on: boolean): Row[] {
  const i = rows.findIndex((r) => r.id === id);
  const [a, b] = [rows[i], rows[i + 1]];
  if (!a || !b) return rows;
  if (on) {
    const tag = a.superset ?? b.superset ?? freeTag(rows);
    const joined = new Set([a.id, b.id, ...rows.filter((r) => r.superset && (r.superset === a.superset || r.superset === b.superset)).map((r) => r.id)]);
    return rows.map((r) => (joined.has(r.id) ? { ...r, superset: tag } : r));
  }
  if (!a.superset || a.superset !== b.superset) return rows;
  const tag = freeTag(rows);
  return tidyRows(rows.map((r, n) => (n > i && r.superset === a.superset ? { ...r, superset: tag } : r)));
}

/** Pairs rows of two weeks: the same exercise, by its turn when a day has it twice. */
function pair(rows: Row[], target: Row[]): Map<string, Row> {
  const turns = new Map<string, Row[]>();
  for (const t of target) (turns.get(t.exerciseId) ?? turns.set(t.exerciseId, []).get(t.exerciseId)!).push(t);
  return new Map(rows.flatMap((r) => { const t = turns.get(r.exerciseId)?.shift(); return t ? [[r.id, t] as const] : []; }));
}

/**
 * Makes the change from `before` to `after` in the same day of another week. Only what was changed is
 * changed there, so a week keeps whatever sets it apart. Sets and notes do not travel between a deload
 * week and a normal one, and a new exercise joins a deload week one set lighter.
 */
export function carryRows({ before, after, target, deload, fromDeload }: { before: Row[]; after: Row[]; target: Row[]; deload: boolean; fromDeload: boolean }): Row[] {
  if (rowsEqual(before, after)) return target;
  const old = new Map(before.map((r) => [r.id, r]));
  const there = pair(before, target);
  const travels = (f: keyof Row) => deload === fromDeload || !DELOAD_OWN.has(f);

  // A superset can go by another name there. Find it through a member that did not change, or take a free name.
  const names = new Map<string, string>();
  const nameThere = (tag: string | null): string | null => {
    if (tag == null) return null;
    const known = names.get(tag) ?? after.flatMap((r) => (r.superset === tag && old.get(r.id)?.superset === tag ? there.get(r.id)?.superset ?? [] : []))[0]
      ?? freeTag([...target, ...[...names.values()].map((superset) => ({ superset }))]);
    names.set(tag, known);
    return known;
  };
  const place = new Map<string, Row>();
  for (const r of after) {
    const was = old.get(r.id);
    if (!was) {
      place.set(r.id, { ...r, id: newId(), superset: nameThere(r.superset), ...(deload && !fromDeload ? { sets: r.sets > 2 ? r.sets - 1 : r.sets, dropSet: false } : {}) });
      continue;
    }
    const match = there.get(r.id);
    if (!match) continue;
    const changed = new Set<keyof Row>(FIELDS.filter((f) => r[f] !== was[f] && travels(f)));
    if (REPS.some((f) => changed.has(f))) for (const f of REPS) changed.add(f);
    const changes = Object.fromEntries([...changed].map((f) => [f, f === 'superset' ? nameThere(r.superset) : r[f]]));
    place.set(r.id, { ...match, ...changes });
  }

  const kept = after.filter((r) => old.has(r.id));
  const reordered = kept.some((r, i) => i > 0 && before.indexOf(old.get(kept[i - 1]!.id)!) > before.indexOf(old.get(r.id)!));
  const placeById = new Map([...there].flatMap(([id, t]) => { const p = place.get(id); return p ? [[t.id, p] as const] : []; }));
  const paired = new Set([...there.values()].map((t) => t.id));

  let out: Row[];
  if (reordered) {
    out = after.flatMap((r) => place.get(r.id) ?? []);
    // Exercises only this week has stay beside the one they followed.
    target.forEach((t, i) => {
      if (paired.has(t.id)) return;
      const previous = target.slice(0, i).reverse().map((x) => placeById.get(x.id)?.id ?? x.id).find((id) => out.some((o) => o.id === id));
      out.splice(previous == null ? 0 : out.findIndex((o) => o.id === previous) + 1, 0, t);
    });
  } else {
    out = target.flatMap((t) => (paired.has(t.id) ? placeById.get(t.id) ?? [] : [t]));
    after.forEach((r, i) => {
      if (old.has(r.id)) return;
      const near = (list: Row[]) => out.findIndex((o) => o.id === list.map((x) => place.get(x.id)?.id).find((id) => id != null && out.some((x) => x.id === id)));
      const [behind, ahead] = [near(after.slice(0, i).reverse()), near(after.slice(i + 1))];
      out.splice(behind >= 0 ? behind + 1 : ahead >= 0 ? ahead : out.length, 0, place.get(r.id)!);
    });
  }
  return tidyRows(out);
}
