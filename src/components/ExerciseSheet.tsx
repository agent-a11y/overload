import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '../db/db';
import { bestE1rm } from '../engine/e1rm';
import type { Performance } from '../engine/types';
import type { Exercise, Units } from '../db/types';
import { formatDate } from '../lib/dates';
import { loadPerformances } from '../workout/history';
import { Chart, type ChartPoint } from './Chart';
import { useSettings } from './hooks';
import { Sheet } from './ui';

export function useExerciseHistory(exerciseId: string) {
  const settings = useSettings();
  const history = useLiveQuery(async () => {
    const exercise = await db.exercises.get(exerciseId);
    return exercise && { exercise, performances: await loadPerformances(exerciseId, settings) };
  }, [exerciseId, settings.units]);
  // Added here, not in the query: that only runs again for new units, so it would hold on to old settings.
  return history && { ...history, settings };
}

const load = (weight: number, exercise: Exercise) => (exercise.equipment === 'bodyweight' ? (weight ? `+${weight}` : 'BW') : String(weight));

export function LastSessions({ performances, exercise, units, limit }: { performances: Performance[]; exercise: Exercise; units: Units; limit: number }) {
  if (!performances.length) return <p className="empty card">No sessions yet. They show up here after your first workout with it.</p>;
  return (
    <ul className="list">
      {performances.slice(0, limit).map((p, i) => (
        <li key={`${p.sessionId}-${i}`} className="item" style={{ alignItems: 'baseline' }}>
          <span className="history-date"><h3>{formatDate(p.date)}</h3>{(p.deload || p.lowEnergy) && <span className="tag blue">{p.deload ? 'Deload' : 'Low energy'}</span>}</span>
          <span className="grow history-sets num">
            {p.sets.map((s, n) => <span key={n}>{load(s.weight, exercise)} × {s.reps}</span>)}
            {p.rir != null && <span className="dim">{p.rir === 4 ? '4+' : p.rir} left</span>}
          </span>
          <span className="sr">{units}</span>
        </li>
      ))}
    </ul>
  );
}

/** Estimated 1RM per session. With no weight to estimate from, the best set's reps instead. */
export function StrengthChart({ performances, units }: { performances: Performance[]; units: Units }) {
  const { points, reps } = useMemo(() => {
    // Deload and low-energy sessions are light on purpose, so they say nothing about strength.
    const oldest = performances.filter((p) => !p.deload && !p.lowEnergy).reverse();
    const weighted = oldest.some((p) => p.sets.some((s) => s.weight > 0));
    const byDate = new Map<string, ChartPoint>();
    for (const p of oldest) {
      const e = weighted ? bestE1rm(p.sets) : { value: Math.max(...p.sets.map((s) => s.reps)), rough: false };
      const seen = byDate.get(p.date);
      if (e && (!seen || e.value > seen.line!)) byDate.set(p.date, { date: p.date, line: e.value, rough: e.rough });
    }
    return { points: [...byDate.values()], reps: !weighted };
  }, [performances]);
  if (!points.length) return null;
  return (
    <>
      <Chart points={points} label={reps ? 'Most reps in a set' : 'Estimated 1RM'} format={(n) => (reps ? `${n} reps` : `${Math.round(n)} ${units}`)} />
      {points.some((p) => p.rough) && <p className="dim small">Hollow points come from sets above 12 reps, so they are rough.</p>}
    </>
  );
}

/** Opened by tapping an exercise name in the logger. */
export function ExerciseSheet({ exerciseId, onClose }: { exerciseId: string; onClose: () => void }) {
  const data = useExerciseHistory(exerciseId);
  if (!data) return null;
  return (
    <Sheet title={data.exercise.name} onClose={onClose}>
      <StrengthChart performances={data.performances} units={data.settings.units} />
      <section className="section" style={{ marginTop: 16 }}>
        <header><h3>Last five sessions</h3><span className="dim small">{data.settings.units}</span></header>
        <LastSessions performances={data.performances} exercise={data.exercise} units={data.settings.units} limit={5} />
      </section>
    </Sheet>
  );
}
