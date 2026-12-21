import { db } from '../db/db';
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type Muscle, type PlannedExercise } from '../db/types';
import { parseReps, parseSets } from './cells';
import { groupSupersets, programName } from './spreadsheet';
import { ImportError, type Cell, type ExerciseDetails, type ParsedProgram, type ParsedWeek, type RowIssue } from './types';

/** The file format. Documented in docs/program-format.md. */
export interface ProgramFile {
  format: 'overload-program';
  version: 1;
  name: string;
  /** Present when one week is reused: a number of weeks, or true to repeat until stopped. */
  repeat?: number | true;
  weeks: {
    week: number;
    deload?: boolean;
    days: {
      label: string;
      exercises: {
        name: string; sets: number; reps: number | string; rest?: number; superset?: string;
        dropSet?: boolean; optional?: boolean; notes?: string;
      }[];
    }[];
  }[];
  exercises?: { name: string; muscle: Muscle; secondary?: Muscle[]; equipment: Equipment; increment?: number }[];
}

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export function parseProgramJson(text: string, fileName: string): ParsedProgram {
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^﻿/, ''));
  } catch (cause) {
    throw new ImportError('This is not valid JSON.', { cause });
  }
  if (isObject(file) && file.format === 'overload-backup') throw new ImportError('This is a full backup, not a program. Restore it from Settings.');
  if (!isObject(file) || file.format !== 'overload-program') throw new ImportError('This file is not a program. It needs "format": "overload-program".');
  if (file.version !== 1) throw new ImportError(`This program uses format version ${String(file.version)}. This app reads version 1.`);

  const errors: RowIssue[] = [];
  const warnings: RowIssue[] = [];
  const weeks: ParsedWeek[] = [];

  list(file.weeks).forEach((w, wi) => {
    if (!isObject(w)) return;
    const week = Number.isInteger(w.week) && Number(w.week) > 0 ? Number(w.week) : wi + 1;
    const parsed: ParsedWeek = { week, deload: w.deload === true, days: [] };
    list(w.days).forEach((d, di) => {
      if (!isObject(d)) return;
      const label = str(d.label) || `Day ${di + 1}`;
      const exercises = list(d.exercises).flatMap((e, ei) => {
        const fail = (reason: string) => { errors.push({ where: `Week ${week}, ${label}, exercise ${ei + 1}`, text: isObject(e) ? str(e.name) : '', reason }); return []; };
        if (!isObject(e) || !str(e.name)) return fail('There is no exercise name.');
        const sets = parseSets(e.sets as Cell);
        if ('error' in sets) return fail(sets.error);
        const reps = parseReps(e.reps as Cell);
        if ('error' in reps) return fail(reps.error);
        const rest = typeof e.rest === 'number' && e.rest >= 0 && e.rest <= 1800 ? Math.round(e.rest) : null;
        if (e.rest != null && rest == null) warnings.push({ where: `Week ${week}, ${label}, exercise ${ei + 1}`, text: str(e.name), reason: 'Rest is not a number of seconds, so the default rest is used.' });
        return [{
          name: str(e.name), sets: sets.sets, repMin: reps.repMin, repMax: reps.repMax, amrap: reps.amrap, rest,
          superset: str(e.superset).toUpperCase() || null,
          dropSet: e.dropSet === true, optional: e.optional === true, notes: str(e.notes),
        }];
      });
      if (exercises.length) parsed.days.push({ label, exercises: groupSupersets(exercises) });
    });
    if (parsed.days.length) weeks.push(parsed);
  });
  if (!weeks.length) throw new ImportError('The program has no weeks with exercises in them.');
  weeks.sort((a, b) => a.week - b.week);
  if (new Set(weeks.map((w) => w.week)).size !== weeks.length) throw new ImportError('Two weeks in this file have the same number.');

  const repeating = file.repeat === true || (typeof file.repeat === 'number' && file.repeat > 0);
  if (repeating && weeks.length > 1) throw new ImportError('A program with "repeat" can only hold one week.');
  if (repeating) weeks[0]!.week = 1;

  const details = list(file.exercises).flatMap((e): ExerciseDetails[] => {
    if (!isObject(e) || !str(e.name)) return [];
    if (!MUSCLES.includes(e.muscle as Muscle) || !EQUIPMENT.includes(e.equipment as Equipment)) return [];
    return [{
      name: str(e.name), primary: e.muscle as Muscle, equipment: e.equipment as Equipment,
      secondary: list(e.secondary).filter((m): m is Muscle => MUSCLES.includes(m as Muscle) && m !== e.muscle),
      increment: typeof e.increment === 'number' && e.increment > 0 ? e.increment : null,
    }];
  });

  return {
    name: str(file.name) || programName(fileName),
    repeating,
    weekCount: repeating ? (typeof file.repeat === 'number' ? Math.floor(file.repeat) : 0) : weeks.at(-1)!.week,
    weeks, errors, warnings, details,
  };
}

const reps = (p: PlannedExercise): number | string => (p.amrap ? 'AMRAP' : p.repMin === p.repMax ? p.repMin! : `${p.repMin}-${p.repMax}`);

export async function exportProgram(programId: string): Promise<ProgramFile> {
  const program = await db.programs.get(programId);
  if (!program) throw new Error('That program no longer exists.');
  const days = await db.programDays.where({ programId }).toArray();
  const planned = await db.plannedExercises.where({ programId }).toArray();
  const exercises = new Map((await db.exercises.bulkGet([...new Set(planned.map((p) => p.exerciseId))])).filter((e): e is Exercise => Boolean(e)).map((e) => [e.id, e]));
  const weekNumbers = [...new Set(days.map((d) => d.week))].sort((a, b) => a - b);
  const custom = [...exercises.values()].filter((e) => e.custom);

  return {
    format: 'overload-program',
    version: 1,
    name: program.name,
    ...(program.repeating ? { repeat: program.weeks || true } : {}),
    weeks: weekNumbers.map((week) => ({
      week,
      ...(program.deloadWeeks.includes(week) ? { deload: true } : {}),
      days: days.filter((d) => d.week === week).sort((a, b) => a.order - b.order).map((d) => ({
        label: d.label,
        exercises: planned.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order).map((p) => ({
          name: exercises.get(p.exerciseId)?.name ?? 'Unknown exercise',
          sets: p.sets,
          reps: reps(p),
          ...(p.rest != null ? { rest: p.rest } : {}),
          ...(p.superset ? { superset: p.superset } : {}),
          ...(p.dropSet ? { dropSet: true } : {}),
          ...(p.optional ? { optional: true } : {}),
          ...(p.notes ? { notes: p.notes } : {}),
        })),
      })),
    })),
    ...(custom.length ? {
      exercises: custom.map((e) => ({
        name: e.name, muscle: e.primary, equipment: e.equipment,
        ...(e.secondary.length ? { secondary: e.secondary } : {}),
        ...(e.increment ? { increment: e.increment } : {}),
      })),
    } : {}),
  };
}

