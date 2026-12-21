import { addDays } from '../lib/dates';

export interface Weighed { date: string; weight: number }

/** Average of the entries on a day and the days before it, or null when there are none. */
export function averageOn(entries: Weighed[], date: string, days = 7): number | null {
  const from = addDays(date, 1 - days);
  const window = entries.filter((e) => e.date >= from && e.date <= date);
  return window.length ? window.reduce((n, e) => n + e.weight, 0) / window.length : null;
}

/** Change per week: the latest 7-day average against the one a week earlier. */
export function weeklyRate(entries: Weighed[]): number | null {
  const last = entries.reduce((d, e) => (e.date > d ? e.date : d), '');
  if (!last) return null;
  const now = averageOn(entries, last);
  const before = averageOn(entries, addDays(last, -7));
  return now == null || before == null ? null : now - before;
}
