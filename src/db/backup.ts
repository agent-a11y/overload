import Papa from 'papaparse';
import { epley } from '../engine/e1rm';
import { toDisplay } from '../lib/units';
import { db } from './db';
import { ensureSeeded, getSettings, updateSettings } from './setup';
import type { Settings } from './types';

const VERSION = 1;
const REMIND_AFTER_MS = 14 * 86_400_000;

export interface Backup {
  format: 'overload-backup';
  version: number;
  exportedAt: string;
  /** One list per table. Photos are exported on their own. */
  data: Record<string, unknown[]>;
}

const backedUpTables = () => db.tables.filter((t) => t.name !== 'photos');

export async function buildBackup(now = Date.now()): Promise<Backup> {
  return db.transaction('r', backedUpTables(), async () => ({
    format: 'overload-backup' as const,
    version: VERSION,
    exportedAt: new Date(now).toISOString(),
    data: Object.fromEntries(await Promise.all(backedUpTables().map(async (t) => [t.name, await t.toArray()] as const))),
  }));
}

/** Checks a file before anything is replaced. */
export function parseBackup(text: string): Backup {
  let file: Partial<Backup> | null = null;
  try {
    file = JSON.parse(text) as Partial<Backup>;
  } catch {
    throw new Error('This file is not a backup.');
  }
  if ((file?.format as string) === 'overload-program') throw new Error('This is a program, not a backup. Import it from the Program tab.');
  if (file?.format !== 'overload-backup') throw new Error('This file is not a backup.');
  if (typeof file.version !== 'number' || file.version > VERSION) throw new Error('This backup is from a newer version of the app. Update first.');
  const lists = Object.values(file.data ?? {});
  const sound = file.data && lists.every((rows) => Array.isArray(rows) && rows.every((r) => typeof (r as { id?: unknown } | null)?.id === 'string'));
  if (!sound || !Array.isArray(file.data!.sets) || !Array.isArray(file.data!.sessions)) throw new Error('This backup is damaged and was not used.');
  return file as Backup;
}

/** Replaces everything except photos. All or nothing. */
export async function restoreBackup(backup: Backup): Promise<void> {
  await db.transaction('rw', backedUpTables(), async () => {
    for (const table of backedUpTables()) {
      await table.clear();
      const rows = backup.data[table.name];
      if (rows?.length) await table.bulkAdd(rows);
    }
    await updateSettings({ lastBackupAt: Date.parse(backup.exportedAt) || null });
  });
  await ensureSeeded();
}

const TYPE_NAMES = { warmup: 'warm-up', working: 'working', drop: 'drop' } as const;

export async function buildCsv(): Promise<string> {
  const { units } = await getSettings();
  const sessions = (await db.sessions.where('status').equals('done').toArray()).sort((a, b) => a.startedAt - b.startedAt);
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e.name]));
  const fields = ['Date', 'Program', 'Day', 'Exercise', 'Set', 'Set type', `Weight (${units})`, 'Reps', 'Reps in reserve', `Estimated 1RM (${units})`];
  const data: (string | number)[][] = [];
  for (const session of sessions) {
    const entries = await db.entries.where({ sessionId: session.id }).sortBy('order');
    const sets = await db.sets.where({ sessionId: session.id }).sortBy('order');
    for (const entry of entries) {
      for (const s of sets) {
        if (s.entryId !== entry.id || s.at == null) continue;
        const weight = toDisplay(s.weight ?? 0, units);
        const e1rm = s.type !== 'warmup' && weight > 0 && s.reps ? epley(weight, s.reps).toFixed(1) : '';
        data.push([session.date, session.programName, session.dayLabel, exercises.get(s.exerciseId) ?? 'Deleted exercise', s.setNumber, TYPE_NAMES[s.type], weight, s.reps ?? '', s.rir ?? '', e1rm]);
      }
    }
  }
  return Papa.unparse({ fields, data }) + '\r\n';
}

/** With no backup yet, the two weeks count from the first workout. */
export function backupDue(settings: Pick<Settings, 'lastBackupAt'>, firstWorkoutAt: number | null, now: number): boolean {
  const since = settings.lastBackupAt ?? firstWorkoutAt;
  return since != null && now - since > REMIND_AFTER_MS;
}
