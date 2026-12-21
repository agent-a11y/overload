import type { Program, ProgramDay, Session } from '../db/types';

/** A repeating program stores one week of days and uses it for every week. */
export const templateWeek = (program: Pick<Program, 'repeating'>, week: number): number => (program.repeating ? 1 : week);

export interface WeekProgress { days: { day: ProgramDay; done: boolean }[]; done: number; next: ProgramDay | null }

const doneDays = (program: Program, sessions: Session[], week: number) =>
  new Set(
    sessions
      .filter((s) => s.status === 'done' && s.programId === program.id && s.week === week && s.startedAt >= program.runStartedAt)
      .map((s) => s.dayId),
  );

export function weekProgress(program: Program, days: ProgramDay[], sessions: Session[], week: number): WeekProgress {
  const finished = doneDays(program, sessions, week);
  const list = days
    .filter((d) => d.week === templateWeek(program, week))
    .sort((a, b) => a.order - b.order)
    .map((day) => ({ day, done: finished.has(day.id) }));
  return { days: list, done: list.filter((d) => d.done).length, next: list.find((d) => !d.done)?.day ?? null };
}

/**
 * What to do with the current week once a session is finished.
 * "ask" covers finishing the week's last day while an earlier day was skipped.
 */
export function afterFinish(program: Program, days: ProgramDay[], sessions: Session[], finished: Session): 'advance' | 'ask' | 'stay' | 'complete' {
  if (finished.programId !== program.id || finished.week !== program.currentWeek) return 'stay';
  const week = weekProgress(program, days, sessions, program.currentWeek);
  if (week.next && week.days.at(-1)?.day.id !== finished.dayId) return 'stay';
  if (program.weeks > 0 && program.currentWeek >= program.weeks) return week.next ? 'stay' : 'complete';
  return week.next ? 'ask' : 'advance';
}

export function blockProgress(program: Program, days: ProgramDay[], sessions: Session[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (let week = 1; week <= Math.max(program.weeks, program.weeks ? 0 : program.currentWeek); week++) {
    const w = weekProgress(program, days, sessions, week);
    done += w.done;
    total += w.days.length;
  }
  return { done, total };
}

/** The next week that has any days, or null at the end of the program. */
export function followingWeek(program: Program, days: ProgramDay[], from = program.currentWeek): number | null {
  if (program.repeating) return program.weeks && from >= program.weeks ? null : from + 1;
  return days.map((d) => d.week).filter((w) => w > from).sort((a, b) => a - b)[0] ?? null;
}

export function splitDayLabel(label: string): { kicker: string; title: string } {
  const m = label.match(/^(day\s*\d+)\s*[-–—:.]\s*(.+)$/i);
  return m ? { kicker: m[1]!, title: m[2]! } : { kicker: '', title: label };
}
