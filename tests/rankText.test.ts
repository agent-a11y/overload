import { describe, expect, test } from 'vitest';
import type { Standard } from '../src/engine/standards';
import { rankMax } from '../src/engine/ranks';
import { describeBest, describeMore, describeSeason, headline } from '../src/lib/rankText';

const levels = [100, 150, 200, 270, 330];
const config = { exponent: 0.67, reference: 170 };
const best = (kind: Standard['kind'], weight: number, reps: number) => ({ weight, reps, date: '2026-12-10', bodyweight: 170, value: kind === 'reps' ? reps : kind === 'distance' ? weight : rankMax(kind === 'assisted' ? 170 - weight : kind === 'bodyweight' ? 170 + weight : weight, reps) });
const more = (kind: Standard['kind'], weight: number, reps: number, rating: number, units: 'lb' | 'kg' = 'lb') => describeMore(rating, best(kind, weight, reps), { kind, levels, like: null }, { units, bodyweight: 170, config });

describe('what the next step takes', () => {
  test('pounds of one-rep max, or reps', () => {
    expect(more('load', 150, 10, 1500)).toBe('24 lb more for Gold II'); // 200 to 223.4
    expect(more('load', 150, 10, 1500, 'kg')).toBe('11 kg more for Gold II');
    expect(more('reps', 0, 200, 1500)).toBe('24 more reps for Gold II');
    expect(more('load', 300, 10, 2900)).toBeNull();
  });
  test('on an assisted machine it is less help, never more weight', () => {
    // 110 lb of you x 8 is 139.3. Silver III is 150, which at 8 reps is 118.4: 9 lb less help.
    expect(more('assisted', 60, 8, 900)).toBe('9 lb less help at 8 reps for Silver III');
    expect(more('assisted', 5, 8, 1660)).toBe('No help at all, and more, for Gold II');
  });
});

test('the set behind a rank', () => {
  const say = (kind: Standard['kind'], weight: number, reps: number) => describeBest(best(kind, weight, reps), { kind, levels, like: null }, 'lb');
  expect(say('load', 185, 8)).toMatch(/^185 lb × 8 on Dec 10(, 2026)?\. Counts as 234 lb for one rep$/);
  expect(say('bodyweight', 25, 5)).toMatch(/^you \+ 25 × 5 on/);
  expect(say('assisted', 60, 8)).toMatch(/^you with 60 lb of help × 8 on/);
  expect(say('reps', 0, 12)).toMatch(/^12 reps on/);
  expect(say('distance', 70, 1)).toMatch(/^70 lb on/);
});

test('the headline fits one muscle and many', () => {
  const up = (kind: 'overall' | 'muscle' | 'lift', id: string, first = false) => headline({ kind, id, from: first ? null : ({ label: 'Silver I' } as never), to: { label: 'Gold III' } as never, rating: 1500 }, 'Barbell Bench Press');
  expect(up('overall', 'overall')).toBe('You are now Gold III overall');
  expect(up('muscle', 'chest')).toBe('Your chest is now Gold III');
  expect(up('muscle', 'quads')).toBe('Your quads are now Gold III');
  expect(up('muscle', 'calves', true)).toBe('Your calves are Gold III');
  expect(up('lift', 'x')).toBe('Barbell Bench Press is now Gold III');
});

test('a season in a line', () => {
  expect(describeSeason(1500, 1700, true)).toBe('Gold III to Gold II, up 200');
  expect(describeSeason(1700, 1500, false)).toBe('Gold II to Gold III, down 200');
  expect(describeSeason(1500, 1500, true)).toBe('Gold III, no change yet');
  expect(describeSeason(1500, 1500, false)).toBe('Gold III, no change');
  expect(describeSeason(null, 1500, true)).toBe('Now Gold III, 1500');
  expect(describeSeason(null, 1500, false)).toBe('Ended Gold III, 1500');
  expect(describeSeason(1500, null, false)).toBe('No overall rank');
});
