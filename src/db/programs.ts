import { db } from './db';

export async function activateProgram(id: string): Promise<void> {
  await db.transaction('rw', db.programs, async () => {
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
      const latest = (await db.programs.toArray()).sort((a, b) => b.createdAt - a.createdAt)[0];
      if (latest) await db.programs.update(latest.id, { active: 1 });
    }
  });
}

export async function restartProgram(id: string): Promise<void> {
  await db.transaction('rw', db.programs, db.programDays, async () => {
    const weeks = (await db.programDays.where({ programId: id }).toArray()).map((d) => d.week);
    await activateProgram(id);
    await db.programs.update(id, { currentWeek: Math.min(...weeks), runStartedAt: Date.now() });
  });
}
