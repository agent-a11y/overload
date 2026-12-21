const pad = (n: number) => String(n).padStart(2, '0');

/** The calendar day on this phone, as YYYY-MM-DD. */
export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Noon avoids every daylight saving edge. */
export function parseDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12);
}

export function addDays(iso: string, days: number): string {
  const d = parseDate(iso);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

export function weekStart(iso: string): string {
  return addDays(iso, -((parseDate(iso).getDay() + 6) % 7));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000);
}

const STYLES = {
  short: { month: 'short', day: 'numeric' },
  day: { weekday: 'short', month: 'short', day: 'numeric' },
  long: { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' },
} as const;

/** Adds the year by itself when the date is not from this year. */
export function formatDate(iso: string, style: keyof typeof STYLES = 'short'): string {
  const thisYear = iso.slice(0, 4) === localDate().slice(0, 4);
  return parseDate(iso).toLocaleDateString(undefined, thisYear ? STYLES[style] : { ...STYLES[style], year: 'numeric' });
}
