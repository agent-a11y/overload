import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Performance } from '../engine/types';
import type { Exercise, Units } from '../db/types';
import { formatDate } from '../lib/dates';
import { loadPerformances } from '../workout/history';
import { useSettings } from './hooks';
import { Sheet } from './ui';

export function useExerciseHistory(exerciseId: string) {
  const settings = useSettings();
  return useLiveQuery(async () => {
    const exercise = await db.exercises.get(exerciseId);
    return exercise && { exercise, settings, performances: await loadPerformances(exerciseId, settings) };
  }, [exerciseId, settings.units]);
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

/** Opened by tapping an exercise name in the logger. */
export function ExerciseSheet({ exerciseId, onClose }: { exerciseId: string; onClose: () => void }) {
  const data = useExerciseHistory(exerciseId);
  if (!data) return null;
  return (
    <Sheet title={data.exercise.name} onClose={onClose}>
      <section className="section">
        <header><h3>Last five sessions</h3><span className="dim small">{data.settings.units}</span></header>
        <LastSessions performances={data.performances} exercise={data.exercise} units={data.settings.units} limit={5} />
      </section>
    </Sheet>
  );
}
