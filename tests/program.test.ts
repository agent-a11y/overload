import { describe, expect, test } from 'vitest';
import type { Program, ProgramDay, Session } from '../src/db/types';
import { afterFinish, blockProgress, splitDayLabel, templateWeek, weekProgress } from '../src/engine/program';

const program = (p: Partial<Program> = {}): Program => ({ id: 'p', name: 'P', weeks: 2, repeating: false, startDate: '2026-12-21', deloadWeeks: [], currentWeek: 1, active: 1, createdAt: 0, runStartedAt: 0, ...p });
const day = (week: number, order: number): ProgramDay => ({ id: `w${week}d${order}`, programId: 'p', week, label: `Day ${order}`, order });
const DAYS = [day(1, 1), day(1, 2), day(1, 3), day(2, 1), day(2, 2), day(2, 3)];
const done = (dayId: string, week: number): Session => ({ id: `${dayId}-${week}`, programId: 'p', dayId, week, status: 'done', startedAt: 100 }) as Session;

describe('week progress', () => {
  test('the next day is the first one not done, whatever order you trained in', () => {
    const w = weekProgress(program(), DAYS, [done('w1d2', 1)], 1);
    expect(w).toMatchObject({ done: 1, next: { id: 'w1d1' } });
    expect(weekProgress(program(), DAYS, [done('w1d1', 1), done('w1d2', 1)], 1).next?.id).toBe('w1d3');
  });
  test('an unfinished or other-program session does not count', () => {
    const open = { ...done('w1d1', 1), status: 'active' } as Session;
    const other = { ...done('w1d1', 1), programId: 'q' } as Session;
    expect(weekProgress(program(), DAYS, [open, other], 1).done).toBe(0);
  });
  test('running the program again starts from zero', () => {
    expect(weekProgress(program({ runStartedAt: 200 }), DAYS, [done('w1d1', 1)], 1).done).toBe(0);
  });
  test('a repeating program reuses week 1 but counts each week on its own', () => {
    const p = program({ repeating: true, weeks: 0 });
    expect(templateWeek(p, 7)).toBe(1);
    expect(weekProgress(p, DAYS, [done('w1d1', 1)], 1).done).toBe(1);
    expect(weekProgress(p, DAYS, [done('w1d1', 1)], 2)).toMatchObject({ done: 0, next: { id: 'w1d1' } });
  });
});

describe('after finishing a day', () => {
  const finish = (sessions: Session[], p = program()) => afterFinish(p, DAYS, sessions, sessions.at(-1)!);
  test('moves on when nothing is left in the week', () => {
    expect(finish([done('w1d1', 1), done('w1d2', 1), done('w1d3', 1)])).toBe('advance');
    expect(finish([done('w1d3', 1), done('w1d2', 1), done('w1d1', 1)])).toBe('advance');
  });
  test('asks when the last day is done but an earlier one is not', () => {
    expect(finish([done('w1d1', 1), done('w1d3', 1)])).toBe('ask');
  });
  test('stays when the week is still in progress', () => {
    expect(finish([done('w1d1', 1)])).toBe('stay');
  });
  test('stays when the day was from another week', () => {
    expect(finish([done('w1d1', 1), done('w1d2', 1), done('w1d3', 1)], program({ currentWeek: 2 }))).toBe('stay');
  });
  test('the last week completes the program, but a repeating one keeps going', () => {
    const last = [done('w2d1', 2), done('w2d2', 2), done('w2d3', 2)];
    expect(finish(last, program({ currentWeek: 2 }))).toBe('complete');
    const again = [done('w1d1', 9), done('w1d2', 9), done('w1d3', 9)];
    expect(finish(again, program({ repeating: true, weeks: 0, currentWeek: 9 }))).toBe('advance');
  });
});

describe('block progress', () => {
  test('counts days done over days in the whole program', () => {
    expect(blockProgress(program(), DAYS, [done('w1d1', 1), done('w1d1', 1), done('w2d3', 2)])).toEqual({ done: 2, total: 6 });
    expect(blockProgress(program({ repeating: true, weeks: 4 }), DAYS.slice(0, 3), [done('w1d1', 1), done('w1d1', 2)])).toEqual({ done: 2, total: 12 });
  });
});

test('splits a day label into its number and its name', () => {
  expect(splitDayLabel('Day 1 - Chest & Back (Strength)')).toEqual({ kicker: 'Day 1', title: 'Chest & Back (Strength)' });
  expect(splitDayLabel('Push')).toEqual({ kicker: '', title: 'Push' });
  expect(splitDayLabel('Day 3')).toEqual({ kicker: '', title: 'Day 3' });
});
