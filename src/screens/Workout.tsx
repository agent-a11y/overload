import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { NextUp, RestSlab, RirQuestion } from '../components/Dock';
import { EntryCard } from '../components/EntryCard';
import { ExercisePicker } from '../components/ExercisePicker';
import { ExerciseSheet } from '../components/ExerciseSheet';
import { SetSheet } from '../components/SetSheet';
import { Confirm, Icon, toast } from '../components/ui';
import { useExercises, useNow, useSettings } from '../components/hooks';
import { db } from '../db/db';
import { rankConfig } from '../db/ranks';
import type { Exercise, SetLog } from '../db/types';
import { bodyweightOn } from '../engine/ranks';
import { standardFor } from '../engine/standards';
import { localDate } from '../lib/dates';
import { plural } from '../lib/format';
import { splitDayLabel } from '../engine/program';
import { formatDuration } from '../lib/units';
import { href, replace } from '../router';
import { unlockAudio } from '../workout/audio';
import { blocks, nextSet, openSets, pendingRir } from '../workout/flow';
import { addExercise, discardSession, finishSession, logSet, unlogSet } from '../workout/session';
import { nextWeight, rankNote } from '../workout/rankNote';
import { useWakeLock } from '../workout/useWakeLock';
import { useSessionRecords, useWorkout } from '../workout/useWorkout';

/**
 * Every set logs from the same spot, so a double tap would log two sets, take one back or finish the
 * workout. Nobody does a set in half a second.
 */
const justLogged = (at: number | null) => {
  const since = Date.now() - (at ?? 0);
  return since >= 0 && since < 500;
};

export function WorkoutScreen() {
  const data = useWorkout();
  const settings = useSettings();
  const records = useSessionRecords(data?.session.id);
  const names = useExercises();
  const ranks = useLiveQuery(async () => ({ stored: new Map((await db.ranks.toArray()).map((r) => [r.id, r.rating])), bodyweight: bodyweightOn(await db.bodyweight.toArray(), localDate()) }));
  const [editing, setEditing] = useState<{ id: string; field: 'weight' | 'reps' } | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<'finish' | 'discard' | null>(null);
  const wake = useWakeLock(Boolean(data));
  const scrolled = useRef(false);

  // iOS can lock audio again after the phone sleeps, so reopen it on return and on every tap.
  useEffect(() => {
    const events = ['pointerup', 'visibilitychange'] as const;
    events.forEach((e) => document.addEventListener(e, unlockAudio));
    return () => events.forEach((e) => document.removeEventListener(e, unlockAudio));
  }, []);

  // The keyboard can push the whole page up on an iPhone and leave it there.
  useEffect(() => {
    const settle = () => scrollTo(0, 0);
    document.addEventListener('focusout', settle);
    return () => document.removeEventListener('focusout', settle);
  }, []);

  const next = data ? nextSet(data.entries, data.sets) : null;
  const nextId = next?.id ?? null;
  useEffect(() => {
    if (!nextId) return;
    const first = !scrolled.current;
    scrolled.current = true;
    // Wait for the dock to settle, since starting or ending rest changes its height.
    const frame = requestAnimationFrame(() => revealSet(nextId, first ? 'instant' : 'smooth'));
    return () => cancelAnimationFrame(frame);
  }, [nextId]);

  if (data === undefined) return null;
  if (data === null) {
    return <main className="screen"><h1>No workout in progress</h1><a className="btn primary big" href={href()}>Go to today</a></main>;
  }

  const { session, entries, sets, exercises } = data;
  const logged = sets.filter((s) => s.at != null).length;
  const lastLogged = Math.max(0, ...sets.map((s) => s.at ?? 0));
  const left = openSets(entries, sets).filter((s) => s.type !== 'warmup').length;
  const rir = pendingRir(entries, sets);
  const { kicker, title } = splitDayLabel(session.dayLabel);
  const editSetRow = editing && sets.find((s) => s.id === editing.id);
  const editEntry = editSetRow && entries.find((e) => e.id === editSetRow.entryId);
  const editExercise = editEntry && exercises.get(editEntry.exerciseId);

  const config = rankConfig(settings);
  /** Light days are light on purpose, so they chase nothing. */
  const rankFor = (exercise: Exercise) => {
    if (!config || !ranks || session.deload || session.lowEnergy) return null;
    const standard = standardFor(exercise, config.sex);
    if (!standard) return null;
    const own = sets.filter((s) => s.exerciseId === exercise.id && s.type === 'working');
    const done = own.filter((s) => s.at != null && s.reps != null);
    const upcoming = own.find((s) => s.at == null) ?? null;
    const entry = upcoming && entries.find((e) => e.id === upcoming.entryId);
    return rankNote({
      standard, rating: ranks.stored.get(exercise.id) ?? null, bodyweight: ranks.bodyweight, config, next: upcoming, repMin: entry?.repMin,
      logged: done.map((s) => ({ weight: s.weight ?? 0, reps: s.reps! })),
      other: entry && nextWeight({ entry, exercise, kind: standard.kind, next: upcoming, logged: done, settings }),
    });
  };
  const log = (s: SetLog) => {
    if (s.weight == null || s.reps == null) return setEditing({ id: s.id, field: s.weight == null ? 'weight' : 'reps' });
    void logSet(s.id, { weight: s.weight, reps: s.reps }).catch((e: Error) => toast(e.message));
  };
  const toggle = (s: SetLog) => {
    if (s.at == null) log(s);
    else if (!justLogged(s.at)) void unlogSet(s.id);
  };
  /** Asks the log, not the screen, which can be a moment behind a set that was just saved. */
  const requestFinish = async () => {
    const [allEntries, allSets] = await Promise.all([
      db.entries.where({ sessionId: session.id }).toArray(),
      db.sets.where({ sessionId: session.id }).toArray(),
    ]);
    if (!allSets.some((s) => s.at != null)) setEnding('discard');
    else if (openSets(allEntries, allSets).some((s) => s.type !== 'warmup')) setEnding('finish');
    else await finish();
  };
  const finish = async () => { await finishSession(session.id); replace('finish', session.id); };

  return (
    <div className="workout-shell">
      <header className="workout-head">
        <Clock startedAt={session.startedAt} />
        <div className="grow"><span className="dim small clip">{[kicker, session.lowEnergy && 'Low energy', session.deload && 'Deload', wake === 'off' && 'Screen may sleep'].filter(Boolean).join(' · ')}</span><h3 className="clip">{title}</h3></div>
        <button className="btn finish" onClick={requestFinish}>Finish</button>
      </header>
      <main className="workout">
        {blocks(entries).map((block) => {
          const cards = block.flatMap((e) => {
            const exercise = exercises.get(e.exerciseId);
            return exercise ? [
              <EntryCard key={e.id} entry={e} exercise={exercise} sets={sets.filter((s) => s.entryId === e.id)} settings={settings}
                nextId={next?.id ?? null} inSuperset={block.length > 1} records={records} rank={rankFor(exercise)} originalName={e.swappedFrom ? names?.get(e.swappedFrom)?.name : undefined}
                onEdit={(s, field) => setEditing({ id: s.id, field })} onToggle={toggle} onHistory={() => setHistory(exercise.id)} />,
            ] : [];
          });
          return block.length > 1
            ? <section key={block[0]!.id} className="superset" aria-label="Superset"><span className="superset-label">Superset</span>{cards}</section>
            : <div key={block[0]!.id}>{cards}</div>;
        })}
        <button className="btn wide" onClick={() => setAdding(true)}><Icon name="plus" />Add an exercise</button>
        <button className="text-btn" onClick={() => setEnding('discard')}>Discard workout</button>
      </main>

      <footer className="dock">
        {rir && <RirQuestion entry={rir} name={exercises.get(rir.exerciseId)?.name ?? 'That exercise'} />}
        {session.timer && <RestSlab timer={session.timer} sessionId={session.id} />}
        {next ? (
          <NextUp set={next} entry={entries.find((e) => e.id === next.entryId)!} exercise={exercises.get(entries.find((e) => e.id === next.entryId)!.exerciseId)}
            total={entries.find((e) => e.id === next.entryId)!.plannedSets} units={settings.units}
            onLog={() => { if (next.weight == null || next.reps == null || !justLogged(lastLogged)) log(next); }} onEdit={() => setEditing({ id: next.id, field: 'weight' })} />
        ) : (
          <div className="next"><span className="grow"><h3>Every set is logged</h3></span><button className="btn primary big" onClick={() => { if (!justLogged(lastLogged)) void finish(); }} disabled={logged === 0}>Finish</button></div>
        )}
      </footer>

      {editSetRow && editEntry && editExercise && (
        <SetSheet key={editSetRow.id} set={editSetRow} entry={editEntry} exercise={editExercise} settings={settings} start={editing.field} live
          hasDrops={sets.some((s) => s.parentId === editSetRow.id)}
          offerWarmups={editEntry.warmups && editSetRow.type === 'working' && editSetRow.setNumber === 1 && editSetRow.weight == null && editExercise.equipment !== 'bodyweight'} onClose={() => setEditing(null)} />
      )}
      {history && <ExerciseSheet exerciseId={history} onClose={() => setHistory(null)} />}
      {adding && <ExercisePicker title="Add an exercise" onClose={() => setAdding(false)} onPick={async (e) => { await addExercise(session.id, e.id); setAdding(false); toast(`${e.name} added at the end`); }} />}
      {ending === 'finish' && (
        <Confirm title="Finish now?" body={`${plural(left, 'set')} not logged. They are left out, and this day counts as done.`} action="Finish workout" onClose={() => setEnding(null)} onConfirm={finish} />
      )}
      {ending === 'discard' && (
        <Confirm danger title="Discard this workout?" body={logged ? `${plural(logged, 'logged set')} will be deleted.` : 'Nothing is logged yet, so nothing is lost.'} action="Discard workout"
          onClose={() => setEnding(null)} onConfirm={async () => { await discardSession(session.id); replace(''); }} />
      )}
    </div>
  );
}

/** Brings the next set into the space between the header and the dock, with its exercise name if both fit. */
function revealSet(setId: string, behavior: ScrollBehavior) {
  const row = document.getElementById(`set-${setId}`)?.getBoundingClientRect();
  const card = document.getElementById(`set-${setId}`)?.closest('.entry')?.getBoundingClientRect();
  const list = document.querySelector('main.workout');
  if (!row || !card || !list) return;
  const space = list.getBoundingClientRect();
  const top = space.top + 12;
  const bottom = space.bottom - 12;
  if (card.top >= top && row.bottom <= bottom) return;
  const nameFits = row.bottom - card.top <= bottom - top;
  list.scrollBy({ top: nameFits ? card.top - top : row.bottom - bottom + Math.min(140, (bottom - top) / 3), behavior });
}

function Clock({ startedAt }: { startedAt: number }) {
  const now = useNow(1000);
  return <span className="clock num" role="timer" aria-label="Workout time">{formatDuration((now - startedAt) / 1000)}</span>;
}
