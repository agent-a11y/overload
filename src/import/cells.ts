import type { Cell } from './types';

export type RepsResult =
  | { repMin: number | null; repMax: number | null; amrap: boolean; note?: string; warning?: string }
  | { error: string };

const text = (cell: Cell): string =>
  cell == null ? '' : String(cell).replace(/[‐-―−]/g, '-').replace(/ /g, ' ').trim();

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Spreadsheets turn a typed 8-12 into August 12. Returns the two numbers when a cell is such a date. */
function rangeFromDate(cell: Cell): [number, number] | null {
  let month = 0;
  let day = 0;
  if (cell instanceof Date) {
    month = cell.getUTCMonth() + 1;
    day = cell.getUTCDate();
  } else {
    const s = text(cell).toLowerCase();
    const named = s.match(/^(?:(\d{1,2})[-/ ]([a-z]{3})|([a-z]{3})[-/ ](\d{1,2}))(?:[-/ ]\d{2,4})?$/);
    const numeric = s.match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4}$/) ?? s.match(/^\d{4}-(\d{2})-(\d{2})(?:[t ].*)?$/);
    if (named) {
      month = MONTHS.indexOf((named[2] ?? named[3])!) + 1;
      day = Number(named[1] ?? named[4]);
    } else if (numeric) {
      month = Number(numeric[1]);
      day = Number(numeric[2]);
    }
  }
  if (!month || !day) return null;
  return [Math.min(month, day), Math.max(month, day)];
}

export function parseReps(cell: Cell): RepsResult {
  const date = rangeFromDate(cell);
  if (date) {
    const [repMin, repMax] = date;
    return { repMin, repMax, amrap: false, warning: `The spreadsheet had stored the reps as a date. Read as ${repMin}-${repMax}.` };
  }
  const s = text(cell).toLowerCase();
  if (!s) return { error: 'Reps are missing.' };
  if (/^(amrap|max|max reps|failure|to failure)$/.test(s)) return { repMin: null, repMax: null, amrap: true };
  if (/\d\s*(s|sec|secs|seconds?|min|mins|minutes?)$/.test(s)) return { error: `“${text(cell)}” is a time. Only rep counts can be tracked.` };

  const m = s.match(/^(\d+(?:\.\d+)?)(?:\s*(?:-|to)\s*(\d+(?:\.\d+)?))?\s*(?:reps?)?\s*(?:(?:\/|per|each|ea\.?)\s*(side|leg|arm|hand)?)?$/);
  if (!m) {
    if (/^\d+(\s*[,/+]\s*\d+)+$/.test(s)) return { error: `“${text(cell)}” gives each set its own reps. Use one number or a range such as 8-12.` };
    return { error: `“${text(cell)}” is not a rep count, a range such as 8-12, or AMRAP.` };
  }
  const a = Number(m[1]);
  const b = m[2] == null ? a : Number(m[2]);
  if (![a, b].every((n) => Number.isInteger(n) && n >= 1 && n <= 100)) return { error: `“${text(cell)}” is not a whole number of reps from 1 to 100.` };
  const each = /\beach|\bea\b/.test(s);
  const perSide = each || /\/|\bper\b/.test(s);
  return {
    repMin: Math.min(a, b),
    repMax: Math.max(a, b),
    amrap: false,
    ...(perSide ? { note: `${each ? 'each' : 'per'} ${m[3] ?? 'side'}` } : {}),
  };
}

export function parseSets(cell: Cell): { sets: number } | { error: string } {
  const s = text(cell).toLowerCase();
  if (!s) return { error: 'Sets are missing.' };
  const m = s.match(/^(\d+(?:\.0+)?)\s*(?:x|sets?)?$/);
  const sets = m ? Number(m[1]) : NaN;
  if (!Number.isInteger(sets) || sets < 1 || sets > 20) return { error: `“${text(cell)}” is not a number of sets from 1 to 20.` };
  return { sets };
}

export function parseRest(cell: Cell): { rest: number | null; warning?: string } {
  // 1:30 typed into Excel is stored as a time of day.
  if (cell instanceof Date) return { rest: cell.getUTCHours() * 60 + cell.getUTCMinutes() };
  if (typeof cell === 'number' && cell > 0 && cell < 1) return { rest: Math.round(cell * 1440) };
  const s = text(cell).toLowerCase();
  if (!s || s === '-') return { rest: null };
  const clock = s.match(/^(\d+):(\d{2})$/);
  if (clock) return { rest: Number(clock[1]) * 60 + Number(clock[2]) };
  const m = s.match(/^(\d+(?:\.\d+)?)(?:\s*(?:-|to)\s*(\d+(?:\.\d+)?))?\s*(s|secs?|seconds?|m|mins?|minutes?)?$/);
  if (!m) return { rest: null, warning: `Rest “${text(cell)}” could not be read, so the default rest is used.` };
  const seconds = Math.round(Number(m[2] ?? m[1]) * (m[3]?.startsWith('m') ? 60 : 1));
  if (seconds > 1800) return { rest: null, warning: `Rest “${text(cell)}” is over 30 minutes, so the default rest is used.` };
  return m[2] ? { rest: seconds, warning: `Rest “${text(cell)}” is a range. Using ${seconds} seconds.` } : { rest: seconds };
}

/** Week numbers in a cell or tab name. "Weeks 5-8" covers four weeks. */
export function parseWeeks(cell: Cell): number[] {
  const m = text(cell).match(/(\d+)(?:\s*-\s*(\d+))?/);
  if (!m) return [];
  const from = Number(m[1]);
  const to = Number(m[2] ?? from);
  if (from < 1 || to < from || to > 104) return [];
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
