import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { TopBar } from '../components/ui';
import { useExercises, useSettings } from '../components/hooks';
import { recordSets } from '../db/stats';
import type { Exercise, Units } from '../db/types';
import { findRecords, recordFeed, type RecordEvent } from '../engine/records';
import { formatDate } from '../lib/dates';
import { formatLoadUnit } from '../lib/format';
import { toDisplay } from '../lib/units';
import { href } from '../router';

/** "205 lb, up from 195" */
export function describeRecord(r: RecordEvent, exercise: Exercise | undefined, units: Units): { title: string; detail: string } {
  if (r.kind === 'weight') return { title: `${formatLoadUnit(r.value, exercise, units)} × ${r.set.reps}`, detail: `Heaviest yet, up from ${formatLoadUnit(r.previous, exercise, units)}` };
  if (r.kind === 'reps') return { title: `${r.value} reps at ${formatLoadUnit(r.set.weight, exercise, units).replace('Bodyweight', 'bodyweight')}`, detail: `Up from ${r.previous}` };
  return { title: `${Math.round(toDisplay(r.value, units))} ${units} estimated 1RM`, detail: `Up from ${Math.round(toDisplay(r.previous, units))}${r.rough ? ', rough' : ''}` };
}

export function RecordRow({ record, exercise, units, showDate = true }: { record: RecordEvent; exercise: Exercise | undefined; units: Units; showDate?: boolean }) {
  const { title, detail } = describeRecord(record, exercise, units);
  return (
    <a className="item" href={href('exercise', record.set.exerciseId)}>
      <span className="grow"><h3>{exercise?.name ?? 'Deleted exercise'}</h3><span className="record-title num">{title}</span><span className="dim small block">{detail}</span></span>
      {showDate && <span className="dim small">{formatDate(record.set.date)}</span>}
    </a>
  );
}

export function RecordsScreen() {
  const { units } = useSettings();
  const exercises = useExercises();
  const feed = useLiveQuery(async () => recordFeed(findRecords(await recordSets())));
  const [limit, setLimit] = useState(40);
  if (!feed || !exercises) return null;
  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <h1>Records</h1>
      {feed.length ? (
        <>
          <ul className="list">{feed.slice(0, limit).map((r) => <li key={`${r.set.id}-${r.kind}`}><RecordRow record={r} exercise={exercises.get(r.set.exerciseId)} units={units} /></li>)}</ul>
          {feed.length > limit && <button className="text-btn" onClick={() => setLimit(limit + 80)}>Show older records</button>}
        </>
      ) : <p className="empty card">Your first session of an exercise sets the baseline. Beat it and the record shows up here.</p>}
    </main>
  );
}
