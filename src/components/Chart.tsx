import { useEffect, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { formatDate, localDate, parseDate } from '../lib/dates';

export interface ChartPoint {
  date: string;
  /** Drawn as the line. */
  line: number | null;
  /** Drawn as a separate dot, for example a single weigh-in behind its average. */
  dot?: number | null;
  /** Hollow marker: a rough estimate. */
  rough?: boolean;
}

const CHALK = '#f4f0e8';
const DUST = '#b0a89c';
const GRID = 'rgba(244, 240, 232, 0.09)';
const SURFACE = '#1d1b19';
const FONT = "500 12px 'Archivo Variable', sans-serif";

/** A time chart with one line. Touch or drag to read any point; the readout sits above, clear of your thumb. */
export function Chart({ points, format, label, dotLabel }: { points: ChartPoint[]; format: (n: number) => string; label: string; dotLabel?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el || points.length < 2) return;
    const xs = points.map((p) => parseDate(p.date).getTime() / 1000);
    const single = points.map((p) => p.dot ?? null);
    const plot = new uPlot(
      {
        width: el.clientWidth, height: 190, padding: [10, 10, 0, 0], legend: { show: false },
        cursor: { y: false, drag: { x: false, y: false }, points: { size: 12, fill: CHALK, stroke: SURFACE, width: 2 } },
        scales: { x: { range: (_u, min, max) => { const pad = Math.max((max - min) * 0.03, 43_200); return [min - pad, max + pad]; } }, y: { range: (_u, min, max) => { const pad = Math.max((max - min) * 0.15, Math.abs(max) * 0.01, 1); return [min - pad, max + pad]; } } },
        axes: [
          { stroke: DUST, font: FONT, grid: { show: false }, ticks: { show: false }, size: 28, space: 72, values: (_u, vals) => vals.map((v) => formatDate(localDate(new Date(v * 1000)))) },
          { stroke: DUST, font: FONT, size: 46, space: 30, grid: { stroke: GRID, width: 1 }, ticks: { show: false }, values: (_u, vals) => vals.map((v) => String(Math.round(v * 10) / 10)) },
        ],
        series: [
          {},
          { stroke: 'transparent', points: { show: true, size: 7, fill: DUST, stroke: DUST } },
          {
            stroke: CHALK, width: 2, spanGaps: true,
            points: {
              show: true, size: 8, width: 2, stroke: CHALK, fill: CHALK,
              filter: (_u, i, show) => (i === 2 && show && !dotLabel ? points.flatMap((p, n) => (p.line != null && !p.rough ? [n] : [])) : []),
            },
          },
          {
            stroke: 'transparent',
            points: { show: true, size: 9, width: 2, stroke: CHALK, fill: SURFACE },
          },
        ],
        hooks: { setCursor: [(u) => setPicked(u.cursor.idx ?? null)] },
      },
      [xs, single, points.map((p) => p.line), points.map((p) => (p.rough ? p.line : null))],
      el,
    );
    const touch = (e: TouchEvent) => {
      const box = plot.over.getBoundingClientRect();
      plot.setCursor({ left: e.touches[0]!.clientX - box.left, top: 1 });
    };
    plot.over.addEventListener('touchstart', touch, { passive: true });
    plot.over.addEventListener('touchmove', touch, { passive: true });
    const resize = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: 190 }));
    resize.observe(el);
    return () => { resize.disconnect(); plot.destroy(); };
  }, [points, dotLabel]);

  if (!points.length) return null;
  const at = points[picked != null && picked < points.length ? picked : points.length - 1]!;
  return (
    <figure className="card chart" aria-label={label}>
      <figcaption>
        <span className="num chart-value">{at.line == null ? '–' : format(at.line)}</span>
        <span className="dim small">{label}{at.rough && ', rough'} · {formatDate(at.date)}{dotLabel && at.dot != null && <> · {dotLabel} {format(at.dot)}</>}</span>
      </figcaption>
      {points.length > 1 ? <div ref={host} /> : <p className="dim small chart-one">The line starts with your second session.</p>}
    </figure>
  );
}
