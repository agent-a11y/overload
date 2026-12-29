import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/db/db';
import { ensureSeeded, updateSettings } from '../src/db/setup';
import { saveProgram } from '../src/import/save';
import { parseSheets } from '../src/import/spreadsheet';
import * as w from '../src/workout/session';

const HEAD = ['Week', 'Day', 'Exercise', 'Sets', 'Reps', 'Rest', 'Superset', 'Notes'];
let day = ''; let programId = '';
const T = 1_000_000;

beforeEach(async () => {
  await db.delete(); await db.open(); await ensureSeeded();
  programId = await saveProgram(parseSheets([{ name: 's', rows: [
    HEAD,
    [1, 'Day 1 - Push', 'Bench Press', 3, '8-12', 120, 'SS1'],
    [1, 'Day 1 - Push', 'Lateral Raise', 2, '10-15', 60, 'SS1'],
    [1, 'Day 1 - Push', 'Tricep Pushdown', 2, '10-15', '', '', 'Drop set on the last set'],
    [1, 'Day 2 - Pull', 'Pull Up', 2, 'AMRAP', 90],
  ] }], 'P'), { resolutions: new Map(), startDate: '2026-12-21' });
  day = (await db.programDays.where({ programId }).sortBy('order'))[0]!.id;
});

const start = () => w.startSession({ dayId: day, week: 1, lowEnergy: false, now: T });
const entries = async (sid: string) => (await db.entries.where({ sessionId: sid }).sortBy('order'));
const rows = async (entryId: string) => (await db.sets.where({ entryId }).sortBy('order'));
/** Working sets of the nth exercise, ignoring any warm-ups. */
const working = async (sid: string, n: number) => (await rows((await entries(sid))[n]!.id)).filter((s) => s.type === 'working');
const timer = async (sid: string) => (await db.sessions.get(sid))!.timer;

describe('starting', () => {
  test('copies the plan, with a row for every set', async () => {
    const sid = await start();
    const e = await entries(sid);
    expect(e.map((x) => [x.exerciseId, x.rest, x.superset])).toEqual([
      ['lib-barbell-bench-press', 120, 'SS1'], ['lib-dumbbell-lateral-raise', 60, 'SS1'], ['lib-tricep-pushdown', 90, null],
    ]);
    expect((await working(sid, 0)).map((s) => [s.setNumber, s.at])).toEqual([[1, null], [2, null], [3, null]]);
    expect(await db.sessions.get(sid)).toMatchObject({ status: 'active', dayLabel: 'Day 1 - Push', week: 1, programName: 'P', deload: false, lowEnergy: false });
  });
  test('a flagged exercise gets drops chained to its last set only', async () => {
    const sid = await start();
    const all = await rows((await entries(sid))[2]!.id);
    const last = all.filter((s) => s.type === 'working').at(-1)!;
    expect(all.filter((s) => s.type === 'drop').map((s) => s.parentId)).toEqual([last.id, last.id]);
  });
  test('only one workout can be open: starting again returns the open one', async () => {
    const sid = await start();
    expect(await start()).toBe(sid);
    expect(await db.sessions.count()).toBe(1);
  });
  test('an unfinished workout is found again after the app closes', async () => {
    const sid = await start();
    const s = (await working(sid, 0))[0]!;
    await w.logSet(s.id, { weight: 135, reps: 8 }, T + 60_000);
    db.close(); await db.open();
    expect((await w.activeSession())?.id).toBe(sid);
    expect(await db.sets.get(s.id)).toMatchObject({ weight: 135, reps: 8, at: T + 60_000 });
    expect((await timer(sid))).toBeNull();
  });
});

describe('logging', () => {
  test('starts the rest timer with a stored end time, after the superset round only', async () => {
    const sid = await start();
    const [bench, raise] = [(await working(sid, 0))[0]!, (await working(sid, 1))[0]!];
    await w.logSet(bench.id, { weight: 135, reps: 8 }, T);
    expect(await timer(sid)).toBeNull();
    await w.logSet(raise.id, { weight: 20, reps: 12 }, T + 5000);
    expect(await timer(sid)).toEqual({ startedAt: T + 5000, endsAt: T + 65_000, setId: raise.id });
  });
  test('refuses a set with no weight or no reps', async () => {
    const sid = await start();
    const s = (await working(sid, 0))[0]!;
    await expect(w.logSet(s.id, { weight: null, reps: 8 }, T)).rejects.toThrow(/weight/i);
    await expect(w.logSet(s.id, { weight: 100, reps: 0 }, T)).rejects.toThrow(/reps/i);
    expect((await db.sets.get(s.id))!.at).toBeNull();
  });
  test('a weight you enter carries to the sets that follow, not the ones already logged', async () => {
    const sid = await start();
    const [s1, s2, s3] = await working(sid, 0);
    await w.logSet(s1!.id, { weight: 135, reps: 8 }, T);
    expect((await working(sid, 0)).map((s) => s.weight)).toEqual([135, 135, 135]);
    await w.logSet(s2!.id, { weight: 145, reps: 8 }, T);
    expect((await working(sid, 0)).map((s) => s.weight)).toEqual([135, 145, 145]);
    await w.editSet(s3!.id, { weight: 140, reps: 9 });
    expect((await working(sid, 0)).map((s) => s.weight)).toEqual([135, 145, 140]);
  });
  test('drops follow the weight of their set, 20% lighter each time', async () => {
    const sid = await start();
    const last = (await working(sid, 2)).at(-1)!;
    await w.editSet(last.id, { weight: 50, reps: 12 });
    expect((await rows(last.entryId)).filter((s) => s.type === 'drop').map((s) => s.weight)).toEqual([40, 30]);
  });
  test('undoing a set clears it and the rest it started', async () => {
    const sid = await start();
    const push = (await working(sid, 2))[0]!;
    await w.logSet(push.id, { weight: 50, reps: 12 }, T);
    expect(await timer(sid)).not.toBeNull();
    await w.unlogSet(push.id);
    expect((await db.sets.get(push.id))!.at).toBeNull();
    expect(await timer(sid)).toBeNull();
  });
  test('correcting a logged set keeps its time and does not restart rest', async () => {
    const sid = await start();
    const push = (await working(sid, 2))[0]!;
    await w.logSet(push.id, { weight: 50, reps: 12 }, T);
    await w.clearRest(sid);
    await w.editSet(push.id, { weight: 55, reps: 11 });
    expect(await db.sets.get(push.id)).toMatchObject({ weight: 55, reps: 11, at: T });
    expect(await timer(sid)).toBeNull();
  });
});

describe('rest controls', () => {
  test('moves the end time by 15 seconds, and never before now', async () => {
    const sid = await start();
    const push = (await working(sid, 2))[0]!;
    await w.logSet(push.id, { weight: 50, reps: 12 }, T);
    await w.adjustRest(sid, 15, T + 1000);
    expect((await timer(sid))!.endsAt).toBe(T + 105_000);
    await w.adjustRest(sid, -15, T + 100_000);
    expect((await timer(sid))!.endsAt).toBe(T + 100_000);
  });
  test('+15 after rest has ended starts 15 fresh seconds', async () => {
    const sid = await start();
    const push = (await working(sid, 2))[0]!;
    await w.logSet(push.id, { weight: 50, reps: 12 }, T);
    await w.adjustRest(sid, 15, T + 200_000);
    expect((await timer(sid))!.endsAt).toBe(T + 215_000);
  });
});

describe('changing the workout', () => {
  test('adding and removing sets keeps the numbering right', async () => {
    const sid = await start();
    const e = (await entries(sid))[0]!;
    await w.addSet(e.id);
    expect((await working(sid, 0)).map((s) => s.setNumber)).toEqual([1, 2, 3, 4]);
    expect((await db.entries.get(e.id))!.plannedSets).toBe(4);
    await w.removeSet((await working(sid, 0))[1]!.id);
    expect((await working(sid, 0)).map((s) => s.setNumber)).toEqual([1, 2, 3]);
    expect((await db.entries.get(e.id))!.plannedSets).toBe(3);
  });
  test('removing a set removes its drops', async () => {
    const sid = await start();
    const last = (await working(sid, 2)).at(-1)!;
    await w.removeSet(last.id);
    expect((await rows(last.entryId)).some((s) => s.type === 'drop')).toBe(false);
  });
  test('any set can become a drop set and back', async () => {
    const sid = await start();
    const s = (await working(sid, 0))[2]!;
    await w.toggleDrop(s.id);
    expect((await rows(s.entryId)).filter((x) => x.parentId === s.id)).toHaveLength(2);
    await w.toggleDrop(s.id);
    expect((await rows(s.entryId)).filter((x) => x.parentId === s.id)).toHaveLength(0);
  });
  test('moving an exercise takes its superset partner along', async () => {
    const sid = await start();
    await w.moveEntry((await entries(sid))[0]!.id, 1);
    expect((await entries(sid)).map((e) => e.exerciseId)).toEqual(['lib-tricep-pushdown', 'lib-barbell-bench-press', 'lib-dumbbell-lateral-raise']);
    await w.moveEntry((await entries(sid))[0]!.id, -1);
    expect((await entries(sid))[0]!.exerciseId).toBe('lib-tricep-pushdown');
  });
  test('an added exercise goes last with three sets', async () => {
    const sid = await start();
    await w.addExercise(sid, 'lib-face-pull');
    const e = (await entries(sid)).at(-1)!;
    expect(e).toMatchObject({ exerciseId: 'lib-face-pull', superset: null, plannedSets: 3, repMin: 8, repMax: 12 });
    expect(await rows(e.id)).toHaveLength(3);
  });
  test('reps in reserve are saved on the last working set, or skipped', async () => {
    const sid = await start();
    const e = (await entries(sid))[0]!;
    for (const s of await working(sid, 0)) await w.logSet(s.id, { weight: 100, reps: 8 }, T);
    await w.answerRir(e.id, 2);
    expect((await working(sid, 0)).map((s) => s.rir)).toEqual([null, null, 2]);
    expect((await db.entries.get(e.id))!.rirDone).toBe(true);
    const f = (await entries(sid))[1]!;
    await w.answerRir(f.id, null);
    expect((await db.entries.get(f.id))!.rirDone).toBe(true);
  });
});

describe('finishing', () => {
  test('keeps only logged sets, records the end and stops the timer', async () => {
    const sid = await start();
    await w.logSet((await working(sid, 2))[0]!.id, { weight: 50, reps: 12 }, T);
    await w.finishSession(sid, T + 3_600_000);
    expect(await db.sessions.get(sid)).toMatchObject({ status: 'done', endedAt: T + 3_600_000, timer: null });
    expect(await db.sets.where({ sessionId: sid }).count()).toBe(1);
    expect((await entries(sid)).map((e) => e.exerciseId)).toEqual(['lib-tricep-pushdown']);
    expect((await entries(sid))[0]!.plannedSets).toBe(2);
    expect(await w.activeSession()).toBeUndefined();
  });
  test('moves the program on when the week’s last open day is finished', async () => {
    const days = await db.programDays.where({ programId }).sortBy('order');
    for (const d of days) {
      const sid = await w.startSession({ dayId: d.id, week: 1, lowEnergy: false, now: Date.now() + 10 });
      await w.logSet((await working(sid, 0))[0]!.id, { weight: 50, reps: 8 }, T);
      await w.finishSession(sid, Date.now() + 1000);
    }
    // One week long, so finishing it completes the program and stays on week 1.
    expect((await db.programs.get(programId))!.currentWeek).toBe(1);
    await db.programs.update(programId, { weeks: 0, repeating: true, runStartedAt: Date.now() + 5000 });
    for (const d of days) {
      const sid = await w.startSession({ dayId: d.id, week: 1, lowEnergy: false, now: Date.now() + 6000 });
      await w.logSet((await working(sid, 0))[0]!.id, { weight: 50, reps: 8 }, T);
      await w.finishSession(sid, Date.now() + 7000);
    }
    expect((await db.programs.get(programId))!.currentWeek).toBe(2);
  });
  test('discarding removes every trace', async () => {
    const sid = await start();
    await w.discardSession(sid);
    expect([await db.sessions.count(), await db.entries.count(), await db.sets.count()]).toEqual([0, 0, 0]);
  });
});

test('kilogram settings round drops to kilogram steps', async () => {
  await updateSettings({ units: 'kg', increments: { barbell: 2.5, dumbbell: 2.5, machine: 2.5, cable: 2.5, bodyweight: 2.5 } });
  const sid = await start();
  const last = (await working(sid, 2)).at(-1)!;
  await w.editSet(last.id, { weight: 25 * 2.2046226218, reps: 12 });
  const kg = (await rows(last.entryId)).filter((s) => s.type === 'drop').map((s) => Math.round((s.weight! / 2.2046226218) * 100) / 100);
  expect(kg).toEqual([20, 15]);
});

describe('recommendations in the logger', () => {
  const DAY = 86_400_000;
  /** Runs the push day with the given bench sets and finishes it. */
  const train = async (n: number, weight: number, reps: number[], rir: number | null = null) => {
    const sid = await w.startSession({ dayId: day, week: 1, lowEnergy: false, now: T + n * DAY });
    const sets = await working(sid, 0);
    for (const [i, r] of reps.entries()) await w.logSet(sets[i]!.id, { weight, reps: r }, T + n * DAY + i);
    await w.answerRir((await entries(sid))[0]!.id, rir);
    await w.finishSession(sid, T + n * DAY + 1000);
  };
  const bench = async (n: number) => {
    const sid = await w.startSession({ dayId: day, week: 1, lowEnergy: false, now: T + n * DAY });
    return { entry: (await entries(sid))[0]!, sets: await working(sid, 0) };
  };

  test('the first time asks for a weight and fills in the rep minimum', async () => {
    const { entry, sets } = await bench(1);
    expect(entry.rec).toMatchObject({ rule: 'no-history', weight: null });
    expect(sets.map((s) => [s.weight, s.reps])).toEqual([[null, 8], [null, 8], [null, 8]]);
  });
  test('the next session is filled in from the last one, with its numbers alongside', async () => {
    await train(1, 135, [12, 12, 12], 3);
    const { entry, sets } = await bench(2);
    expect(entry.rec).toMatchObject({ rule: 'topped', weight: 145 });
    expect(entry.previous).toEqual([{ weight: 135, reps: 12 }, { weight: 135, reps: 12 }, { weight: 135, reps: 12 }]);
    expect(sets.map((s) => [s.weight, s.reps, s.targetReps])).toEqual([[145, 8, 8], [145, 8, 8], [145, 8, 8]]);
  });
  test('a missed session repeats the targets you were given, not the reps you got', async () => {
    await train(1, 135, [10, 9, 8]);
    await train(2, 135, [11, 9, 7]); // targets were 11, 10, 9
    expect((await bench(3)).entry.rec).toMatchObject({ rule: 'missed', weight: 135, targets: [11, 10, 9] });
  });
  test('a session cut short does not count as topping the range', async () => {
    await train(1, 135, [12, 12]);
    expect((await bench(2)).entry.rec.rule).toBe('in-range');
  });
  test('sessions are read newest first by start time', async () => {
    await train(5, 155, [9, 9, 9]);
    await train(2, 135, [9, 9, 9]);
    expect((await bench(6)).entry.rec.weight).toBe(155);
  });
  test('works in kilograms without drifting off the plates', async () => {
    await updateSettings({ units: 'kg', barWeight: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], increments: { barbell: 2.5, dumbbell: 2.5, machine: 2.5, cable: 2.5, bodyweight: 2.5 } });
    const KG = 2.2046226218;
    await train(1, 60 * KG, [12, 12, 12]);
    const { entry } = await bench(2);
    expect(entry.rec.reason).toContain('62.5');
    expect(entry.rec.weight! / KG).toBeCloseTo(62.5, 6);
  });
});

test('accepting suggested load resets every open set to the rep minimum', async () => {
  const sid = await start();
  const [s1] = await working(sid, 0);
  await w.logSet(s1!.id, { weight: 0, reps: 15 }, T);
  await w.fillOpenSets((await entries(sid))[0]!.id, { weight: 5, reps: 8 });
  expect((await working(sid, 0)).map((s) => [s.weight, s.reps])).toEqual([[0, 15], [5, 8], [5, 8]]);
});

describe('low-energy workouts', () => {
  test('halve the sets, drop optional exercises, and are flagged', async () => {
    const planned = await db.plannedExercises.where({ dayId: day }).sortBy('order');
    await db.plannedExercises.update(planned[2]!.id, { optional: true });
    const sid = await w.startSession({ dayId: day, week: 1, lowEnergy: true, now: T });
    expect(await db.sessions.get(sid)).toMatchObject({ lowEnergy: true });
    expect((await entries(sid)).map((e) => [e.exerciseId, e.plannedSets])).toEqual([['lib-barbell-bench-press', 2], ['lib-dumbbell-lateral-raise', 2]]);
  });
  test('the preview matches what starting would give, and saves nothing', async () => {
    const preview = await w.previewDay(day, { deload: false, lowEnergy: true });
    expect(preview.map((p) => p.entry.plannedSets)).toEqual([2, 2, 2]);
    expect(await db.sessions.count()).toBe(0);
  });
});

describe('swap for today', () => {
  test('uses the other exercise’s own history and leaves the program alone', async () => {
    const DAY = 86_400_000;
    const old = await start();
    await w.addExercise(old, 'lib-dumbbell-bench-press');
    const added = (await entries(old)).at(-1)!;
    for (const s of await rows(added.id)) await w.logSet(s.id, { weight: 70, reps: 12 }, T);
    await w.finishSession(old, T + 1000);

    const sid = await w.startSession({ dayId: day, week: 1, lowEnergy: false, now: T + DAY });
    const before = (await entries(sid))[0]!;
    await w.swapEntry(before.id, 'lib-dumbbell-bench-press');
    const after = (await entries(sid))[0]!;
    expect(after).toMatchObject({ id: before.id, order: 0, exerciseId: 'lib-dumbbell-bench-press', swappedFrom: 'lib-barbell-bench-press', superset: 'SS1', repMin: 8, repMax: 12, plannedSets: 3 });
    expect(after.rec).toMatchObject({ rule: 'topped', weight: 75 });
    expect((await working(sid, 0)).every((s) => s.exerciseId === 'lib-dumbbell-bench-press' && s.weight === 75)).toBe(true);
    expect((await db.plannedExercises.where({ dayId: day }).sortBy('order'))[0]!.exerciseId).toBe('lib-barbell-bench-press');
  });
  test('swapping back forgets the swap', async () => {
    const sid = await start();
    const id = (await entries(sid))[0]!.id;
    await w.swapEntry(id, 'lib-dumbbell-bench-press');
    await w.swapEntry(id, 'lib-pec-deck');
    expect((await db.entries.get(id))!.swappedFrom).toBe('lib-barbell-bench-press');
    await w.swapEntry(id, 'lib-barbell-bench-press');
    expect((await db.entries.get(id))!.swappedFrom).toBeNull();
  });
  test('is refused once a working set is logged', async () => {
    const sid = await start();
    await w.logSet((await working(sid, 0))[0]!.id, { weight: 100, reps: 8 }, T);
    await expect(w.swapEntry((await entries(sid))[0]!.id, 'lib-pec-deck')).rejects.toThrow(/logged/);
  });
});

describe('warm-ups in the logger', () => {
  const warmups = async (sid: string, n: number) => (await rows((await entries(sid))[n]!.id)).filter((s) => s.type === 'warmup').map((s) => [s.weight, s.reps]);
  test('appear for the first exercise once its weight is known, and follow it', async () => {
    const sid = await start();
    expect(await warmups(sid, 0)).toEqual([]);
    const s1 = (await working(sid, 0))[0]!;
    await w.editSet(s1.id, { weight: 200, reps: 8 });
    expect(await warmups(sid, 0)).toEqual([[45, 10], [100, 5], [140, 3], [170, 1]]);
    await w.editSet(s1.id, { weight: 100, reps: 8 });
    expect(await warmups(sid, 0)).toEqual([[45, 10], [50, 5], [70, 3], [85, 1]]);
    expect(await warmups(sid, 1)).toEqual([]);
  });
  test('stay as they are once one of them is logged', async () => {
    const sid = await start();
    const s1 = (await working(sid, 0))[0]!;
    await w.editSet(s1.id, { weight: 200, reps: 8 });
    const first = (await rows(s1.entryId))[0]!;
    await w.logSet(first.id, { weight: 45, reps: 10 }, T);
    expect(await timer(sid)).toMatchObject({ endsAt: T + 60_000 });
    await w.editSet(s1.id, { weight: 220, reps: 8 });
    expect((await warmups(sid, 0))[1]).toEqual([100, 5]);
  });
  test('are not added after the fact when the first set is logged straight away', async () => {
    const sid = await start();
    await w.logSet((await working(sid, 0))[0]!.id, { weight: 200, reps: 8 }, T);
    expect(await warmups(sid, 0)).toEqual([]);
  });
  test('never count toward the next recommendation', async () => {
    const sid = await start();
    const s1 = (await working(sid, 0))[0]!;
    await w.editSet(s1.id, { weight: 200, reps: 8 });
    for (const s of await rows(s1.entryId)) await w.logSet(s.id, { weight: s.weight, reps: s.type === 'warmup' ? 3 : 10 }, T);
    await w.finishSession(sid, T + 1000);
    const next = await w.startSession({ dayId: day, week: 1, lowEnergy: false, now: T + 86_400_000 });
    expect((await entries(next))[0]!.rec).toMatchObject({ rule: 'in-range', weight: 200, targets: [11, 11, 11] });
    expect(await warmups(next, 0)).toHaveLength(4);
  });
});

test('pull-ups that stall go back once and then climb, session after session', async () => {
  const id = await saveProgram(parseSheets([{ name: 's', rows: [HEAD, [1, 'Day 1', 'Pull Up', 3, '8-12', 90]] }], 'Q'), { resolutions: new Map(), startDate: '2026-12-21' });
  const pull = (await db.programDays.where({ programId: id }).first())!.id;
  const seen: string[] = [];
  for (let n = 0; n < 7; n++) {
    const now = T + n * 86_400_000;
    const sid = await w.startSession({ dayId: pull, week: 1, lowEnergy: false, now });
    const entry = (await entries(sid))[0]!;
    seen.push(`${entry.rec.rule} ${entry.rec.targets.join()}`);
    for (const [i, s] of (await working(sid, 0)).entries()) await w.logSet(s.id, { weight: 0, reps: n < 3 ? [10, 9, 8][i]! : entry.rec.targets[i]! }, now + i);
    await w.finishSession(sid, now + 10);
  }
  expect(seen.slice(3)).toEqual(['stalled 8,8,8', 'in-range 9,9,9', 'in-range 10,10,10', 'in-range 11,11,11']);
});

test('an exercise held steady gets no warm-up sets, even at one rep', async () => {
  const id = await saveProgram(parseSheets([{ name: 's', rows: [HEAD, [1, 'Day 1', 'Trap Bar Deadlift', 2, 5, 90], [1, 'Day 1', "Farmer's Carry", 2, 1, 90]] }], 'Q'), { resolutions: new Map(), startDate: '2026-12-21' });
  const strong = (await db.programDays.where({ programId: id }).first())!.id;
  const sid = await w.startSession({ dayId: strong, week: 1, lowEnergy: false, now: T });
  const [lift, carry] = await entries(sid);
  for (const e of [lift!, carry!]) await w.editSet((await rows(e.id)).find((s) => s.type === 'working')!.id, { weight: 100, reps: 1 });
  expect((await rows(lift!.id)).filter((s) => s.type === 'warmup').length).toBeGreaterThan(0);
  expect((await rows(carry!.id)).filter((s) => s.type === 'warmup')).toEqual([]);
});

test('trying another weight on one set leaves the sets after it as planned', async () => {
  const sid = await start();
  const [s1, s2, s3] = await working(sid, 0);
  await w.editSet(s1!.id, { weight: 135, reps: 10 });
  await w.trySet(s1!.id, { weight: 140, reps: 9 });
  expect((await working(sid, 0)).map((s) => [s.id, s.weight, s.reps])).toEqual([[s1!.id, 140, 9], [s2!.id, 135, 8], [s3!.id, 135, 8]]);
  // Logging it as it stands keeps it that way.
  await w.logSet(s1!.id, { weight: 140, reps: 9 }, T + 1000);
  expect((await working(sid, 0)).map((s) => s.weight)).toEqual([140, 135, 135]);
  // A logged set is a record of what was done.
  await w.trySet(s1!.id, { weight: 150, reps: 5 });
  expect((await working(sid, 0))[0]).toMatchObject({ weight: 140, reps: 9 });
  // Drops follow the set they hang on.
  const last = (await working(sid, 2)).at(-1)!;
  await w.editSet((await working(sid, 2))[0]!.id, { weight: 50, reps: 12 });
  await w.trySet(last.id, { weight: 60, reps: 10 });
  const drops = (await rows((await entries(sid))[2]!.id)).filter((s) => s.type === 'drop');
  expect(drops.map((d) => d.weight)).toEqual([50, 40]);
});
