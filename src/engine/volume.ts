import type { Muscle, VolumeBand } from '../db/types';

/** Sets per muscle. Give it one item per working set. */
export function weeklyVolume(sets: { primary: Muscle; secondary: Muscle[] }[]): Map<Muscle, number> {
  const out = new Map<Muscle, number>();
  const add = (m: Muscle, n: number) => out.set(m, (out.get(m) ?? 0) + n);
  for (const s of sets) {
    add(s.primary, 1);
    for (const m of s.secondary) add(m, 0.5);
  }
  return out;
}

export function bandState(count: number, band: VolumeBand): { state: 'under' | 'in' | 'over'; text: string } {
  if (count < band.min) return { state: 'under', text: `${band.min - count} to go` };
  if (count > band.max) return { state: 'over', text: `${count - band.max} over` };
  return { state: 'in', text: 'On target' };
}
