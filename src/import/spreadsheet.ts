import Papa from 'papaparse';
import readExcel from 'read-excel-file/universal-single-thread';
import { parseReps, parseRest, parseSets, parseWeeks } from './cells';
import {
  ImportError, type Cell, type ParsedDay, type ParsedExercise, type ParsedProgram, type ParsedWeek, type RowIssue, type Sheet,
} from './types';

const COLUMNS = {
  week: /^(week|wk)s?$/,
  day: /^(day|workout|session)$/,
  exercise: /^(exercises?|movement|lift)$/,
  sets: /^sets?$/,
  reps: /^(reps?|rep range)$/,
  rest: /^rest\b/,
  superset: /^super ?sets?$/,
  notes: /^(notes?|comments?)$/,
} as const;
type Column = keyof typeof COLUMNS;
type Header = Partial<Record<Column, number>>;

const DELOAD = /\bdeload\b/i;
const str = (cell: Cell): string => (cell == null ? '' : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell).trim());

function findHeader(rows: Cell[][]): { header: Header; at: number } | null {
  let best: { header: Header; at: number } | null = null;
  for (let at = 0; at < Math.min(rows.length, 25); at++) {
    const header: Header = {};
    rows[at]!.forEach((cell, i) => {
      const title = str(cell).toLowerCase().replace(/[^a-z]+/g, ' ').trim();
      for (const [name, re] of Object.entries(COLUMNS) as [Column, RegExp][]) {
        if (header[name] === undefined && re.test(title)) header[name] = i;
      }
    });
    if (header.exercise === undefined) continue;
    if (header.sets !== undefined && header.reps !== undefined) return { header, at };
    best ??= { header, at };
  }
  return best;
}

/** Puts every row of a superset next to the first row with the same tag. */
export function groupSupersets(exercises: ParsedExercise[]): ParsedExercise[] {
  const out: ParsedExercise[] = [];
  for (const e of exercises) {
    const last = e.superset ? out.findLastIndex((x) => x.superset === e.superset) : -1;
    if (last >= 0) out.splice(last + 1, 0, e);
    else out.push(e);
  }
  return out;
}

/** "four-day-16-weeks.xlsx" becomes "Four day 16 weeks". Names that already have spaces keep their hyphens. */
export function programName(fileName: string): string {
  const base = fileName.replace(/\.(xlsx|csv|json)$/i, '').replace(/_+/g, ' ').trim();
  const name = base.includes(' ') ? base : base.replace(/-+/g, ' ');
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : 'My program';
}

export function parseSheets(sheets: Sheet[], fileName: string): ParsedProgram {
  const errors: RowIssue[] = [];
  const warnings: RowIssue[] = [];
  const tables = [];
  const skipped: RowIssue[] = [];
  let incomplete: Header | null = null;

  for (const sheet of sheets) {
    const found = findHeader(sheet.rows);
    if (found && found.header.sets !== undefined && found.header.reps !== undefined) tables.push({ sheet, ...found });
    else {
      incomplete ??= found?.header ?? null;
      if (sheet.rows.length) skipped.push({ where: `Tab “${sheet.name}”`, text: '', reason: 'Skipped: it has no Exercise, Sets and Reps columns.' });
    }
  }
  if (!tables.length) {
    const missing = incomplete ? (['sets', 'reps'] as const).filter((c) => incomplete![c] === undefined).map((c) => (c === 'sets' ? 'Sets' : 'Reps')) : [];
    throw new ImportError(
      missing.length
        ? `The file has an Exercise column but no ${missing.join(' or ')} column.`
        : 'No workout table was found. The file needs a header row with Day, Exercise, Sets and Reps.',
    );
  }
  warnings.push(...skipped);

  const hasWeekColumn = tables.some((t) => t.header.week !== undefined);
  const tabPerWeek = !hasWeekColumn && tables.length > 1;
  const repeating = !hasWeekColumn && !tabPerWeek;

  // Use the numbers in the tab names only when every tab has one and none repeat.
  const tabWeeks = tables.map((t) => parseWeeks(t.sheet.name));
  const flat = tabWeeks.flat();
  const namesWork = tabWeeks.every((w) => w.length) && new Set(flat).size === flat.length;

  const weeks = new Map<number, ParsedWeek>();
  const dayOf = (week: number, label: string): ParsedDay => {
    let w = weeks.get(week);
    if (!w) weeks.set(week, (w = { week, deload: false, days: [] }));
    let d = w.days.find((x) => x.label.toLowerCase() === label.toLowerCase());
    if (!d) w.days.push((d = { label, exercises: [] }));
    return d;
  };

  tables.forEach(({ sheet, header, at }, index) => {
    const get = (row: Cell[], c: Column): Cell => (header[c] === undefined ? null : row[header[c]]);
    let current = repeating ? [1] : tabPerWeek ? (namesWork ? tabWeeks[index]! : [index + 1]) : [];
    let day = '';
    let deloadTab = tabPerWeek && DELOAD.test(sheet.name);
    const deloadWeeks = new Set<number>();
    if (header.day === undefined) {
      day = 'Workout';
      warnings.push({ where: `Tab “${sheet.name}”`, text: '', reason: 'There is no Day column, so everything is one day.' });
    }

    sheet.rows.slice(at + 1).forEach((row, i) => {
      if (!row.some((c) => str(c))) return;
      const issue = (reason: string): RowIssue => ({
        where: `${tables.length > 1 ? `${sheet.name}, ` : ''}row ${at + 2 + i}`,
        text: row.map(str).filter(Boolean).join(' · '),
        reason,
      });
      const weekCell = get(row, 'week');
      if (str(weekCell)) {
        const parsed = parseWeeks(weekCell);
        if (!parsed.length) return void errors.push(issue(`“${str(weekCell)}” is not a week number.`));
        current = parsed;
      }
      if (str(get(row, 'day'))) day = str(get(row, 'day'));
      const notes = str(get(row, 'notes'));
      if (DELOAD.test(notes) || DELOAD.test(str(weekCell))) {
        if (tabPerWeek) deloadTab = true;
        current.forEach((w) => deloadWeeks.add(w));
      }

      const rawName = str(get(row, 'exercise'));
      const hasSets = Boolean(str(get(row, 'sets')));
      const hasReps = Boolean(str(get(row, 'reps')));
      // Heading rows and rest days carry no sets to log.
      if (!hasSets && !hasReps && (!rawName || /^rest( day)?$/i.test(rawName))) return;
      if (!rawName) return void errors.push(issue('There is no exercise name.'));
      if (!current.length) return void errors.push(issue('There is no week number yet.'));
      if (!day) return void errors.push(issue('There is no day label yet.'));
      const sets = parseSets(get(row, 'sets'));
      if ('error' in sets) return void errors.push(issue(sets.error));
      const reps = parseReps(get(row, 'reps'));
      if ('error' in reps) return void errors.push(issue(reps.error));
      const rest = parseRest(get(row, 'rest'));
      if (reps.warning) warnings.push(issue(reps.warning));
      if (rest.warning) warnings.push(issue(rest.warning));

      const hints = `${rawName} ${notes}`;
      const exercise: ParsedExercise = {
        name: rawName.replace(/\s*[([]\s*(drop ?-?sets?|optional)\s*[)\]]/gi, '').replace(/^\d+[.)]\s+/, '').trim(),
        sets: sets.sets,
        repMin: reps.repMin, repMax: reps.repMax, amrap: reps.amrap,
        rest: rest.rest,
        superset: str(get(row, 'superset')).toUpperCase() || null,
        dropSet: /\bdrop[ -]?sets?\b/i.test(hints) && !/\bno drop/i.test(hints),
        optional: /\boptional\b/i.test(hints),
        notes: [notes, reps.note].filter(Boolean).join(' · '),
      };
      for (const w of current) dayOf(w, day).exercises.push({ ...exercise });
    });

    if (deloadTab) current.forEach((w) => deloadWeeks.add(w));
    for (const w of deloadWeeks) { const found = weeks.get(w); if (found) found.deload = true; }
  });

  const sorted = [...weeks.values()].sort((a, b) => a.week - b.week);
  if (!sorted.length) throw new ImportError('The file has a workout table, but none of its rows could be read.');
  for (const w of sorted) for (const d of w.days) d.exercises = groupSupersets(d.exercises);

  return {
    name: programName(fileName),
    repeating,
    weekCount: repeating ? 0 : sorted.at(-1)!.week,
    weeks: sorted,
    errors, warnings,
    details: [],
  };
}

export function readCsv(buffer: ArrayBuffer, name: string): Sheet {
  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // Excel on Windows saves CSV in this older encoding.
    // Some Node versions leave its dashes as control characters; browsers do not.
    content = new TextDecoder('windows-1252').decode(buffer).replace(/[\u0096\u0097]/g, '-');
  }
  const { data } = Papa.parse<string[]>(content.replace(/^﻿/, ''), { skipEmptyLines: false });
  return { name, rows: data };
}

export async function readXlsx(buffer: ArrayBuffer): Promise<Sheet[]> {
  try {
    const sheets = await readExcel(buffer);
    return sheets.map((s) => ({ name: s.sheet, rows: s.data as Cell[][] }));
  } catch (cause) {
    throw new ImportError('The file could not be opened. Save it again as .xlsx and retry.', { cause });
  }
}
