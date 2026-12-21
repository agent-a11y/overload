import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { buildBackup } from '../src/db/backup';
import { saveBodyweight } from '../src/db/bodyweight';
import { db } from '../src/db/db';
import { ensureSeeded, getSettings } from '../src/db/setup';
import { platesPerSide, snap } from '../src/engine/loads';
import { ceilingFor } from '../src/engine/progression';
import { weekProgress } from '../src/engine/program';
import { readProgram } from '../src/import/read';
import { saveProgram } from '../src/import/save';
import { addDays, localDate, parseDate } from '../src/lib/dates';
import { gridFor } from '../src/workout/history';
import * as w from '../src/workout/session';

/** A made-up lifter: a true 1RM per exercise that grows a little every week. */
const START_1RM: Record<string, number> = {
  'Barbell Bench Press': 225, 'Barbell Row': 205, 'Incline Dumbbell Press': 85, 'Lat Pulldown': 190, 'Cable Fly': 50, 'Barbell Back Squat': 305,
  'Barbell Romanian Deadlift': 285, 'Leg Extension': 190, 'Seated Leg Curl': 160, 'Standing Calf Raise': 260, 'Barbell Overhead Press': 145,
  'Dumbbell Lateral Raise': 32, 'EZ-Bar Curl': 105, 'Rope Tricep Pushdown': 90, 'Face Pull': 75, 'Seated Cable Row': 195, 'Pec Deck': 180,
};

test('sixteen weeks of the sample program, start to finish', { timeout: 60_000 }, async () => {
  await db.delete(); await db.open(); await ensureSeeded();
  const parsed = await readProgram('four-day-16-weeks.xlsx', new Uint8Array(readFileSync('samples/four-day-16-weeks.xlsx')).buffer);
  const firstDay = '2026-08-31';
  const programId = await saveProgram(parsed, { resolutions: new Map(), startDate: firstDay });
  await db.programs.update(programId, { runStartedAt: 0 });
  const settings = await getSettings();
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const lastNormal = new Map<string, number>();
  const rules = new Map<string, number>();
  let sessions = 0;

  for (let n = 0; n < 64; n++) {
    const program = (await db.programs.get(programId))!;
    const week = Math.floor(n / 4) + 1;
    expect(program.currentWeek, `session ${n + 1}`).toBe(week);
    const days = await db.programDays.where({ programId }).toArray();
    const day = weekProgress(program, days, await db.sessions.toArray(), week).next!;
    const date = addDays(firstDay, (week - 1) * 7 + [0, 1, 3, 4][n % 4]!);
    let clock = parseDate(date).getTime() + 5 * 3_600_000;
    const sid = await w.startSession({ dayId: day.id, week, lowEnergy: false, now: clock });
    const session = (await db.sessions.get(sid))!;
    expect(session.deload).toBe(week % 8 === 0);

    for (const entry of await db.entries.where({ sessionId: sid }).sortBy('order')) {
      const ex = exercises.get(entry.exerciseId)!;
      const grid = gridFor(ex, settings);
      const strength = (START_1RM[ex.name] ?? 0) * (1 + 0.012 * week);
      const where = `${ex.name}, week ${week}: ${entry.rec.reason}`;
      rules.set(entry.rec.rule, (rules.get(entry.rec.rule) ?? 0) + 1);

      let weight = entry.rec.weight;
      if (weight == null) {
        expect(['no-history', 'new-range'], where).toContain(entry.rec.rule);
        weight = snap(strength / (1 + (entry.repMin! + 2) / 30), grid, 'down');
      } else if (weight > 0) {
        // Every recommendation can be loaded and sits on the exercise's steps.
        expect(weight % grid.increment, where).toBe(0);
        if (ex.equipment === 'barbell') expect(platesPerSide(weight, { bar: 45, plates: settings.plates }), where).not.toBeNull();
      }
      const range = `${ex.id} ${entry.repMin}-${entry.repMax}`;
      const before = lastNormal.get(range);
      if (before && !session.deload) {
        expect(weight - before, where).toBeLessThanOrEqual(2 * grid.increment);
        expect(weight, where).toBeGreaterThanOrEqual(before * 0.8);
      }
      if (entry.repMin != null) {
        const top = ceilingFor(weight, grid.increment, entry.repMax!);
        for (const t of entry.rec.targets) { expect(t, where).toBeGreaterThanOrEqual(entry.repMin); expect(t, where).toBeLessThanOrEqual(top); }
      }

      let rir = 0;
      const rows = (await db.sets.where({ entryId: entry.id }).sortBy('order')).filter((s) => s.type !== 'warmup');
      for (const s of rows) {
        const tired = (s.setNumber - 1) * 0.6;
        const could = ex.equipment === 'bodyweight' ? 11 + week / 3 - tired : 30 * (strength / weight - 1) - tired;
        const reps = s.type === 'drop' ? 8 : Math.max(1, Math.floor(Math.min(s.targetReps ?? could, could)));
        rir = Math.max(0, Math.min(4, Math.floor(could - reps)));
        await w.logSet(s.id, { weight: s.type === 'drop' ? (s.weight ?? weight * 0.8) : weight, reps }, (clock += 150_000));
      }
      await w.answerRir(entry.id, rir);
      if (!session.deload) lastNormal.set(range, weight);
    }
    await w.finishSession(sid, clock + 120_000);
    if (n % 2 === 0) await saveBodyweight(date, 172 + Math.sin(n) * 0.8 - n * 0.05);
    sessions++;
  }

  expect(sessions).toBe(64);
  expect(await db.sessions.where('status').equals('done').count()).toBe(64);
  // The rules that a steadily improving lifter should meet all fired.
  for (const rule of ['no-history', 'deload', 'topped', 'in-range', 'amrap']) expect(rules.get(rule), rule).toBeGreaterThan(0);
  // And it moved the weight up rather than sitting still.
  expect(lastNormal.get('lib-barbell-bench-press 4-6')).toBeGreaterThan(200);
  if (process.env.DEMO_OUT) {
    const shift = Math.round((parseDate(localDate()).getTime() - parseDate('2026-12-21').getTime()) / 86_400_000);
    expect(shift).toBeGreaterThanOrEqual(0);
    writeFileSync(process.env.DEMO_OUT, JSON.stringify(await buildBackup()));
    console.log(Object.fromEntries(rules), Object.fromEntries([...lastNormal].slice(0, 6)));
  }
});
