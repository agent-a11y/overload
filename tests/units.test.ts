import { describe, expect, test } from 'vitest';
import { formatDuration, formatWeight, fromDisplay, toDisplay } from '../src/lib/units';
import { addDays, localDate, weekStart } from '../src/lib/dates';

describe('units', () => {
  test('pounds pass through unchanged', () => {
    expect(toDisplay(187.5, 'lb')).toBe(187.5);
    expect(fromDisplay(187.5, 'lb')).toBe(187.5);
  });
  test('kilograms survive a round trip without drift', () => {
    for (const kg of [2.5, 20, 61.25, 102.5, 227.5]) {
      expect(toDisplay(fromDisplay(kg, 'kg'), 'kg')).toBe(kg);
    }
  });
  test('converts between the two', () => {
    expect(toDisplay(45, 'kg')).toBe(20.41);
  });
  test('formats without trailing zeros', () => {
    expect(formatWeight(185, 'lb')).toBe('185');
    expect(formatWeight(47.5, 'lb')).toBe('47.5');
    expect(formatWeight(null, 'lb')).toBe('–');
  });
  test('formats durations', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(-3)).toBe('0:00');
  });
});

describe('dates', () => {
  test('uses the local calendar day, not UTC', () => {
    // 23:30 local on Dec 21 is still Dec 21, whatever the timezone.
    expect(localDate(new Date(2026, 11, 21, 23, 30))).toBe('2026-12-21');
    expect(localDate(new Date(2026, 11, 21, 0, 10))).toBe('2026-12-21');
  });
  test('weeks start on Monday', () => {
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
  });
  test('adds days across a daylight saving change', () => {
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });
});
