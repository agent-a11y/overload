import { newId } from '../lib/id';
import { db } from './db';

/** One entry per day. Weighing in again replaces it. Weight is in pounds. */
export async function saveBodyweight(date: string, weight: number): Promise<void> {
  await db.transaction('rw', db.bodyweight, async () => {
    const existing = await db.bodyweight.where({ date }).first();
    await db.bodyweight.put({ id: existing?.id ?? newId(), date, weight });
  });
}

export const deleteBodyweight = (id: string) => db.bodyweight.delete(id);
