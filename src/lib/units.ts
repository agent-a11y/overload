import type { Units } from '../db/types';

const LB_PER_KG = 2.2046226218;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Database pounds to the number shown on screen. */
export function toDisplay(lb: number, units: Units): number {
  return units === 'lb' ? round2(lb) : round2(lb / LB_PER_KG);
}

/** A number typed on screen to database pounds. */
export function fromDisplay(value: number, units: Units): number {
  return units === 'lb' ? value : value * LB_PER_KG;
}

/** Moves a bar weight between units. The steps are coarse enough that switching there and back changes nothing. */
export function convertBar(weight: number, from: Units, to: Units): number {
  if (from === to) return weight;
  return to === 'kg' ? Math.round((weight / LB_PER_KG) * 2) / 2 : Math.round(weight * LB_PER_KG);
}

export function formatWeight(lb: number | null | undefined, units: Units): string {
  return lb == null ? '–' : String(toDisplay(lb, units));
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
