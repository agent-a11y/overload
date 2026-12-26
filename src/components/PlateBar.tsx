import type { Settings, Units } from '../db/types';
import { platesPerSide, snap, type Grid } from '../engine/loads';

const [RED, BLUE, YELLOW, GREEN, WHITE, GREY, STEEL] = ['#d8352f', '#2f6fd0', '#f2b81c', '#2f9e5b', '#f4f0e8', '#8f877b', '#c9c1b4'];
/** Standard bumper and competition colours. */
const COLOURS: Record<Units, Record<number, string>> = {
  lb: { 55: RED!, 45: BLUE!, 35: YELLOW!, 25: GREEN!, 10: WHITE!, 5: GREY! },
  kg: { 25: RED!, 20: BLUE!, 15: YELLOW!, 10: GREEN!, 5: WHITE!, 2.5: GREY! },
};

/** One side of the bar, drawn the way it is loaded: collar first, then plates outward. */
export function PlateBar({ weight, settings, grid }: { weight: number; settings: Settings; grid: Grid }) {
  const { units } = settings;
  const { bar, plates } = grid.barbell!;
  const side = platesPerSide(weight, { bar, plates });
  if (!side) {
    const near = snap(weight, grid);
    return <p className="small dim plate-text">{weight < bar ? `Lighter than the ${bar} ${units} bar.` : `Your plates cannot make ${weight}. The nearest is ${near} ${units}.`}</p>;
  }
  const biggest = Math.max(...plates);
  return (
    <div className="plates" role="img" aria-label={side.length ? `Each side: ${side.join(', ')}` : 'Empty bar'}>
      <span className="plate-drawing">
        <i className="plate-bar" />
        {side.map((p, i) => (
          <i key={i} className="plate" style={{ height: 14 + 26 * Math.sqrt(p / biggest), width: 6 + 5 * Math.sqrt(p / biggest), background: COLOURS[units][p] ?? STEEL }} />
        ))}
        <i className="plate-bar end" />
      </span>
      <span className="small"><span className="num plate-list">{side.length ? side.join(' + ') : 'Empty bar'}</span>{side.length > 0 && <span className="dim"> each side</span>}{bar !== settings.barWeight && <span className="dim">, {bar} {units} bar</span>}</span>
    </div>
  );
}
