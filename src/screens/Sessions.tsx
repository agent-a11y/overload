import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { SetSheet } from '../components/SetSheet';
import { Confirm, Icon, toast, TopBar } from '../components/ui';
import { useSettings } from '../components/hooks';
import { db } from '../db/db';
import { splitDayLabel } from '../engine/program';
import { formatDate } from '../lib/dates';
import { formatLoad, plural, setLabel } from '../lib/format';
import { formatDuration } from '../lib/units';
import { href, replace } from '../router';
import { discardSession } from '../workout/session';
import { useWorkout } from '../workout/useWorkout';

export function SessionsScreen() {
  const [limit, setLimit] = useState(30);
  const data = useLiveQuery(async () => {
    const sessions = (await db.sessions.where('status').equals('done').toArray()).sort((a, b) => b.startedAt - a.startedAt);
    const shown = sessions.slice(0, limit);
    const counts = new Map<string, number>();
    await db.sets.where('sessionId').anyOf(shown.map((s) => s.id)).each((s) => { if (s.type === 'working') counts.set(s.sessionId, (counts.get(s.sessionId) ?? 0) + 1); });
    return { shown, counts, more: sessions.length > limit };
  }, [limit]);
  if (!data) return null;
  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <h1>Workouts</h1>
      {data.shown.length ? (
        <ul className="list">
          {data.shown.map((s) => (
            <li key={s.id}><a className="item" href={href('session', s.id)}>
              <span className="grow"><h3>{splitDayLabel(s.dayLabel).title}</h3>
                <span className="dim small">{formatDate(s.date, 'day')} · {plural(data.counts.get(s.id) ?? 0, 'set')} · {formatDuration(((s.endedAt ?? s.startedAt) - s.startedAt) / 1000)}</span></span>
              {(s.deload || s.lowEnergy) && <span className="tag blue">{s.deload ? 'Deload' : 'Low energy'}</span>}
              <span className="chev"><Icon name="chevron" /></span></a></li>
          ))}
        </ul>
      ) : <p className="empty card">Finished workouts are listed here.</p>}
      {data.more && <button className="text-btn" onClick={() => setLimit(limit + 50)}>Show older workouts</button>}
    </main>
  );
}

/** A finished workout. Tap a set to correct a typo, so it does not steer the next recommendation. */
export function SessionScreen({ sessionId }: { sessionId: string }) {
  const data = useWorkout(sessionId);
  const settings = useSettings();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  if (data === undefined) return null;
  if (data === null) return <main className="screen"><TopBar fallback="progress" /><h1>That workout is gone</h1></main>;
  const { session, entries, sets, exercises } = data;
  const { kicker, title } = splitDayLabel(session.dayLabel);
  const set = editing ? sets.find((s) => s.id === editing) : undefined;
  const entry = set && entries.find((e) => e.id === set.entryId);
  const exercise = entry && exercises.get(entry.exerciseId);

  return (
    <main className="screen">
      <TopBar fallback="progress/workouts" right={<button className="icon-btn" aria-label="Delete workout" onClick={() => setDeleting(true)}><Icon name="trash" /></button>} />
      <div className="stack tight">
        <p className="dim">{formatDate(session.date, 'long')} · {[session.programName, kicker].filter(Boolean).join(', ')}</p>
        <h1>{title}</h1>
        {(session.deload || session.lowEnergy) && <div className="row">{session.deload && <span className="tag blue">Deload</span>}{session.lowEnergy && <span className="tag blue">Low energy</span>}</div>}
        <p className="dim small">Tap a set to correct it.</p>
      </div>
      {entries.map((e) => {
        const ex = exercises.get(e.exerciseId);
        const own = sets.filter((s) => s.entryId === e.id);
        const rir = own.findLast((s) => s.rir != null)?.rir;
        return (
          <section key={e.id} className="card pad stack">
            <a href={href('exercise', e.exerciseId)}><h2>{ex?.name ?? 'Deleted exercise'}</h2></a>
            <div className="chips">
              {own.map((s) => (
                <button key={s.id} className="chip num done-set" aria-label={`Edit set ${s.setNumber}`} onClick={() => setEditing(s.id)}>
                  {s.type !== 'working' && <span className="dim small">{setLabel(s)} </span>}{formatLoad(s.weight, ex, settings.units)} × {s.reps}
                </button>
              ))}
            </div>
            {rir != null && <p className="dim small">{rir === 4 ? '4 or more' : rir} left in the tank on the last set</p>}
          </section>
        );
      })}
      {set && entry && exercise && <SetSheet key={set.id} set={set} entry={entry} exercise={exercise} settings={settings} start="weight" live={false} hasDrops={false} offerWarmups={false} onClose={() => setEditing(null)} />}
      {deleting && <Confirm danger title="Delete this workout?" body="Its sets, records and place in your progression go with it." action="Delete workout" onClose={() => setDeleting(false)}
        onConfirm={async () => { await discardSession(session.id); toast('Workout deleted'); replace('progress', 'workouts'); }} />}
    </main>
  );
}
