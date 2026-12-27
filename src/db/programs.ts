import { db } from './db';
import { whyNotReady } from './editProgram';

/** Refuses a program that still has empty days. */
export async function activateProgram(id: string): Promise<void> {
  await db.transaction('rw', db.programs, db.programDays, db.plannedExercises, async () => {
    const missing = await whyNotReady(id);
    if (missing) throw new Error(missing);
    await db.programs.where('active').equals(1).modify({ active: 0 });
    await db.programs.update(id, { active: 1 });
  });
}

/** Sessions keep their own copy of the plan, so history survives. */
export async function deleteProgram(id: string): Promise<void> {
  await db.transaction('rw', db.programs, db.programDays, db.plannedExercises, async () => {
    await db.plannedExercises.where({ programId: id }).delete();
    await db.programDays.where({ programId: id }).delete();
    await db.programs.delete(id);
    if (!(await db.programs.where('active').equals(1).count())) {
      for (const p of (await db.programs.toArray()).sort((a, b) => b.createdAt - a.createdAt)) {
        if (await whyNotReady(p.id)) continue;
        await db.programs.update(p.id, { active: 1 });
        break;
      }
    }
  });
}

export async function restartProgram(id: string): Promise<void> {
  await db.transaction('rw', db.programs, db.programDays, db.plannedExercises, async () => {
    const weeks = (await db.programDays.where({ programId: id }).toArray()).map((d) => d.week);
    await activateProgram(id);
    await db.programs.update(id, { currentWeek: Math.min(...weeks), runStartedAt: Date.now() });
  });
}
