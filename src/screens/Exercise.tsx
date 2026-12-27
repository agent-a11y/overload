import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { ExerciseForm, titleCase } from '../components/ExerciseForm';
import { LastSessions, StrengthChart, useExerciseHistory } from '../components/ExerciseSheet';
import { RankPlate, StepBar } from '../components/RankPlate';
import { TopBar } from '../components/ui';
import { recordSets } from '../db/stats';
import { rankConfig } from '../db/ranks';
import { bodyweightOn, stepOf } from '../engine/ranks';
import { standardFor } from '../engine/standards';
import { db } from '../db/db';
import { currentBests } from '../engine/records';
import { formatDate, localDate } from '../lib/dates';
import { describeMore } from '../lib/rankText';
import { formatLoadUnit, plural } from '../lib/format';
import { formatWeight } from '../lib/units';
import { href } from '../router';

export function ExerciseScreen({ exerciseId }: { exerciseId: string }) {
  const data = useExerciseHistory(exerciseId);
  const bests = useLiveQuery(async () => currentBests(await recordSets([exerciseId])), [exerciseId]);
  const rank = useLiveQuery(async () => ({ stored: await db.ranks.get(exerciseId), bodyweight: bodyweightOn(await db.bodyweight.toArray(), localDate()) }), [exerciseId]);
  const [editing, setEditing] = useState(false);
  const [limit, setLimit] = useState(10);
  if (!data || !bests) return null;
  const { exercise, performances, settings } = data;
  const { units } = settings;
  const config = rankConfig(settings);
  const standard = config && standardFor(exercise, config.sex);
  const { rating, best } = rank?.stored ?? {};

  return (
    <main className="screen">
      <TopBar fallback="exercises" right={<button className="text-btn" onClick={() => setEditing(true)}>Edit</button>} />
      <div className="stack tight">
        <h1>{exercise.name}</h1>
        <p className="dim">{[titleCase(exercise.primary), ...exercise.secondary].join(', ')} · {exercise.equipment}</p>
        {exercise.notes && <p>{exercise.notes}</p>}
      </div>
      {rating != null && best && config && standard && (
        <a className="card item" href={href('progress', 'ranks')}><RankPlate rating={rating} size={48} />
          <span className="grow"><span className="row"><h3 className="grow">{stepOf(rating).label}</h3><span className="num rank-rating">{rating}</span></span>
            <span className="dim small block">{describeMore(rating, best, standard, { units, bodyweight: rank!.bodyweight, config }) ?? 'The very top'}{standard.like && `. Ranked like ${standard.like}`}</span>
            <StepBar rating={rating} label="Progress to the next rank" /></span></a>
      )}
      {config && !standard && <p className="dim small">Not ranked. {exercise.steady || exercise.name === 'Box Jump' ? 'Jumps and other steady exercises have no rank.' : 'There is nothing close enough to compare it with.'}</p>}
      <StrengthChart performances={performances} units={units} />
      {bests.heaviest && (
        <section className="section">
          <header><h2>Records</h2></header>
          <div className="list">
            <Row title="Heaviest" value={`${formatLoadUnit(bests.heaviest.weight, exercise, units)} × ${bests.heaviest.reps}`} date={bests.heaviest.date} />
            {bests.e1rm && <Row title={bests.e1rm.rough ? 'Best estimated 1RM, rough' : 'Best estimated 1RM'} value={`${Math.round(Number(formatWeight(bests.e1rm.value, units)))} ${units}`} date={bests.e1rm.set.date} />}
          </div>
          <details className="card fold">
            <summary><h3 className="grow">Most reps at each weight</h3><span className="dim small">{plural(bests.repsAt.length, 'weight')}</span></summary>
            <ul className="fold-body">
              {bests.repsAt.map((r) => (
                <li key={r.weight} className="plan-row"><span className="grow num">{formatLoadUnit(r.weight, exercise, units)}</span><span className="dim small">{formatDate(r.set.date)}</span><span className="num">{r.set.reps}</span></li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <section className="section">
        <header><h2>Sessions</h2><span className="dim small">{units}</span></header>
        <LastSessions performances={performances} exercise={exercise} units={units} limit={limit} />
        {performances.length > limit && <button className="text-btn" onClick={() => setLimit(limit + 20)}>Show more</button>}
      </section>
      {editing && <ExerciseForm exercise={exercise} onClose={() => setEditing(false)} />}
    </main>
  );
}

function Row({ title, value, date }: { title: string; value: string; date: string }) {
  return <div className="item"><span className="grow"><h3>{title}</h3><span className="dim small">{formatDate(date)}</span></span><span className="num plan-load">{value}</span></div>;
}
