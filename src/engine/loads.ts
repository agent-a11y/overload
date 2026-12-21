/** Which weights an exercise can actually use. All numbers are in the display unit. */
export interface Grid {
  increment: number;
  /** Lowest useful weight: the empty bar, one step, or 0 for added load. */
  min: number;
  barbell: { bar: number; plates: number[] } | null;
}

const EPS = 1e-6;
const clean = (n: number) => Math.round(n * 1000) / 1000;
const isMultiple = (n: number, of: number) => Math.abs(n / of - Math.round(n / of)) < EPS;

/**
 * Plates for one side, the way a bar gets loaded: the biggest plate that still leaves
 * a weight the rest can make. Null when the weight cannot be made.
 */
export function platesPerSide(weight: number, { bar, plates }: { bar: number; plates: number[] }): number[] | null {
  const side = Math.round(((weight - bar) / 2) * 1000);
  if (side < 0) return null;
  if (side === 0) return [];
  const sizes = plates.map((p) => Math.round(p * 1000)).filter((p) => p > 0).sort((a, b) => b - a);
  if (!sizes.length) return null;
  const unit = sizes.reduce(gcd);
  if (side % unit) return null;
  const target = side / unit;
  const can = reachable(sizes.map((s) => s / unit), target);
  if (!can[target]) return null;
  const out: number[] = [];
  for (let left = target; left > 0;) {
    const size = sizes.find((s) => s / unit <= left && can[left - s / unit])!;
    out.push(size / 1000);
    left -= size / unit;
  }
  return out;
}

/** Which totals up to the limit can be made from any number of the given sizes. */
function reachable(sizes: number[], limit: number): Uint8Array {
  const can = new Uint8Array(limit + 1);
  can[0] = 1;
  for (let i = 1; i <= limit; i++) if (sizes.some((s) => s <= i && can[i - s])) can[i] = 1;
  return can;
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** Every weight a bar can carry, up to the limit. */
function loadable({ bar, plates }: { bar: number; plates: number[] }, limit: number): number[] {
  const pairs = plates.map((p) => Math.round(p * 2000)).filter((p) => p > 0);
  if (!pairs.length) return [bar];
  const unit = pairs.reduce(gcd);
  const size = Math.max(0, Math.ceil(((limit - bar) * 1000) / unit));
  const can = reachable(pairs.map((p) => p / unit), size);
  return Array.from(can, (ok, i) => (ok ? clean(bar + (i * unit) / 1000) : -1)).filter((w) => w >= 0);
}

/** The usable weights around a target, in order. */
function options(target: number, grid: Grid): number[] {
  const { increment, min, barbell } = grid;
  const reach = Math.max(increment * 4, 50);
  const high = Math.max(target, min) + reach;
  if (barbell) {
    const all = loadable(barbell, high + 2 * Math.max(0, ...barbell.plates));
    const onStep = all.filter((w) => isMultiple(w, increment));
    // Use the step only while it leaves something to choose from on both sides.
    const usable = onStep.some((w) => w >= target) && (onStep.some((w) => w <= target) || target < barbell.bar);
    return usable ? onStep : all;
  }
  const low = Math.max(min, Math.floor((target - reach) / increment) * increment);
  const out: number[] = [];
  for (let w = low; w <= high + EPS; w += increment) out.push(clean(w));
  return out;
}

export function snap(target: number, grid: Grid, mode: 'nearest' | 'down' | 'up' = 'nearest'): number {
  const all = options(target, grid);
  const below = all.findLast((w) => w <= target + EPS);
  const above = all.find((w) => w >= target - EPS);
  if (below === undefined) return above ?? grid.min;
  if (above === undefined) return below;
  if (mode === 'down') return below;
  if (mode === 'up') return above;
  return target - below < above - target - EPS ? below : above;
}

/** Moves by whole steps. Going up always adds weight and going down always removes it, until the bottom. */
export function stepFrom(weight: number, grid: Grid, steps: number): number {
  const target = weight + steps * grid.increment;
  if (steps > 0) {
    const w = snap(target, grid, 'nearest');
    return w > weight + EPS ? w : snap(weight + EPS * 10 + grid.increment / 1000, grid, 'up');
  }
  const w = snap(Math.max(target, 0), grid, 'nearest');
  return w < weight - EPS ? w : snap(Math.max(0, weight - grid.increment / 1000), grid, 'down');
}
