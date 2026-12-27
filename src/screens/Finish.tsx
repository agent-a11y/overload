import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { useExercises, useSettings } from '../components/hooks';
import { RankPlate } from '../components/RankPlate';
import { sessionRankUps } from '../db/ranks';
import { recordFeed } from '../engine/records';
import { afterFinish, followingWeek, splitDayLabel } from '../engine/program';
import { groupName, type MuscleGroup, type RankUp } from '../engine/ranks';
import { plural } from '../lib/format';
import { formatDuration } from '../lib/units';
import { replace } from '../router';
import { RecordRow } from './Records';
import { useSessionRecords, useWorkout } from '../workout/useWorkout';

/** The best news as a plate, the rest as a list. */
function RankUps({ ups }: { ups: RankUp[] }) {
  const exercises = useExercises();
  const [first, ...rest] = ups;
  if (!first || !exercises) return null;
  const name = (u: RankUp) => (u.kind === 'overall' ? 'Overall' : u.kind === 'muscle' ? groupName(u.id as MuscleGroup) : exercises.get(u.id)?.name ?? 'Deleted exercise');
  return (
    <section className="rank-up" aria-label="Rank up">
      <RankPlate rating={first.rating} size={200} />
      <div className="stack tight center"><h2>{first.kind === 'overall' ? `You are ${first.to.label} overall` : `${name(first)} is ${first.from ? 'now ' : ''}${first.to.label}`}</h2>
        <p className="dim">{first.from ? `Up from ${first.from.label}` : 'Ranked for the first time'}</p></div>
      {rest.length > 0 && (
        <ul className="list">
          {rest.map((u) => (
            <li key={`${u.kind}-${u.id}`} className="item"><RankPlate rating={u.rating} size={40} />
              <span className="grow"><h3>{name(u)}</h3><span className="dim small">{u.from ? `Up from ${u.from.label}` : 'Ranked for the first time'}</span></span>
              <strong>{u.to.label}</strong></li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FinishScreen({ sessionId }: { sessionId: string }) {
  const data = useWorkout(sessionId);
  const records = recordFeed(useSessionRecords(sessionId));
  const { units } = useSettings();
  const ups = useLiveQuery(() => sessionRankUps(sessionId), [sessionId]);
  const block = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId);
    const program = session?.programId ? await db.programs.get(session.programId) : undefined;
    if (!session || !program) return null;
    const days = await db.programDays.where({ programId: program.id }).toArray();
    const sessions = await db.sessions.where({ programId: program.id }).toArray();
    return { program, next: followingWeek(program, days), outcome: afterFinish(program, days, sessions, session), moved: session.week < program.currentWeek, week: session.week };
  }, [sessionId]);
  if (data === undefined || block === undefined || ups === undefined) return null;
  if (!data) return <main className="screen"><h1>That workout is gone</h1><button className="btn primary big" onClick={() => replace('')}>Go to today</button></main>;

  const { session, sets, exercises } = data;
  const working = sets.filter((s) => s.type === 'working');
  return (
    <main className="screen finish-screen">
      <div className="stack tight"><p className="dim">{splitDayLabel(session.dayLabel).title}</p><h1>Workout done</h1></div>
      <RankUps ups={ups} />
      <dl className="totals card two">
        <div><dt>duration</dt><dd className="num">{formatDuration(((session.endedAt ?? session.startedAt) - session.startedAt) / 1000)}</dd></div>
        <div><dt>{working.length === 1 ? 'set completed' : 'sets completed'}</dt><dd className="num">{working.length}</dd></div>
      </dl>
      {records.length > 0 && (
        <section className="section">
          <header><h2 className="red">{plural(records.length, 'record')} set</h2></header>
          <ul className="list">{records.map((r) => <li key={`${r.set.id}-${r.kind}`}><RecordRow record={r} exercise={exercises.get(r.set.exerciseId)} units={units} showDate={false} /></li>)}</ul>
        </section>
      )}
      {block?.outcome === 'ask' && block.next && (
        <div className="card pad stack">
          <div><h3>Week {block.week} still has a workout open</h3><p className="dim small">You finished its last day. Go back for the one you missed, or move on.</p></div>
          <div className="row">
            <button className="btn grow" onClick={() => replace('')}>Stay in week {block.week}</button>
            <button className="btn grow" onClick={async () => { await db.programs.update(block.program.id, { currentWeek: block.next! }); replace(''); }}>Go to week {block.next}</button>
          </div>
        </div>
      )}
      {block?.moved && <p className="card pad"><strong>Week {block.week} is complete.</strong> Week {block.program.currentWeek} starts with your next workout{block.program.deloadWeeks.includes(block.program.currentWeek) ? ', and it is a deload' : ''}.</p>}
      {block?.outcome === 'complete' && <p className="card pad"><strong>That was the last workout of {block.program.name}.</strong> {plural(block.program.weeks, 'week')} done.</p>}
      <button className="btn primary big" onClick={() => replace('')}>Done</button>
    </main>
  );
}
