import { useEffect, useRef, useState } from 'react';
import { NextUp, RestSlab, RirQuestion } from '../components/Dock';
import { EntryCard } from '../components/EntryCard';
import { ExercisePicker } from '../components/ExercisePicker';
import { ExerciseSheet } from '../components/ExerciseSheet';
import { SetSheet } from '../components/SetSheet';
import { Confirm, Icon, toast } from '../components/ui';
import { useExercises, useNow, useSettings } from '../components/hooks';
import type { SetLog } from '../db/types';
import { plural } from '../lib/format';
import { splitDayLabel } from '../engine/program';
import { formatDuration } from '../lib/units';
import { href, replace } from '../router';
import { unlockAudio } from '../workout/audio';
import { blocks, nextSet, openSets, pendingRir } from '../workout/flow';
import { addExercise, discardSession, finishSession, logSet, unlogSet } from '../workout/session';
import { useWakeLock } from '../workout/useWakeLock';
import { useSessionRecords, useWorkout } from '../workout/useWorkout';

export function WorkoutScreen() {
  const data = useWorkout();
  const settings = useSettings();
  const records = useSessionRecords(data?.session.id);
  const names = useExercises();
  const [editing, setEditing] = useState<{ id: string; field: 'weight' | 'reps' } | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<'finish' | 'discard' | null>(null);
  const wake = useWakeLock(Boolean(data));
  const scrolledFor = useRef<string | null>(null);

  // iOS can lock audio again after the phone sleeps, so every tap keeps it open.
  useEffect(() => {
    document.addEventListener('pointerup', unlockAudio);
    return () => document.removeEventListener('pointerup', unlockAudio);
  }, []);

  const next = data ? nextSet(data.entries, data.sets) : null;
  const nextEntry = next?.entryId ?? null;
  useEffect(() => {
    if (!nextEntry || scrolledFor.current === nextEntry) return;
    const first = scrolledFor.current === null;
    scrolledFor.current = nextEntry;
    document.getElementById(`entry-${nextEntry}`)?.scrollIntoView({ block: 'start', behavior: first ? 'instant' : 'smooth' });
  }, [nextEntry]);

  if (data === undefined) return null;
  if (data === null) {
    return <main className="screen"><h1>No workout in progress</h1><a className="btn primary big" href={href()}>Go to today</a></main>;
  }

  const { session, entries, sets, exercises } = data;
  const logged = sets.filter((s) => s.at != null).length;
  const left = openSets(entries, sets).filter((s) => s.type !== 'warmup').length;
  const rir = pendingRir(entries, sets);
  const { kicker, title } = splitDayLabel(session.dayLabel);
  const editSetRow = editing && sets.find((s) => s.id === editing.id);
  const editEntry = editSetRow && entries.find((e) => e.id === editSetRow.entryId);
  const editExercise = editEntry && exercises.get(editEntry.exerciseId);

  const log = (s: SetLog) => {
    if (s.weight == null || s.reps == null) return setEditing({ id: s.id, field: s.weight == null ? 'weight' : 'reps' });
    void logSet(s.id, { weight: s.weight, reps: s.reps }).catch((e: Error) => toast(e.message));
  };
  const toggle = (s: SetLog) => (s.at == null ? log(s) : void unlogSet(s.id));
  const finish = async () => { await finishSession(session.id); replace('finish', session.id); };

  return (
    <>
      <header className="workout-head">
        <Clock startedAt={session.startedAt} />
        <div className="grow"><span className="dim small clip">{[kicker, session.lowEnergy && 'Low energy', session.deload && 'Deload', wake === 'off' && 'Screen may sleep'].filter(Boolean).join(' · ')}</span><h3 className="clip">{title}</h3></div>
        <button className="btn finish" onClick={() => (logged === 0 ? setEnding('discard') : left > 0 ? setEnding('finish') : void finish())}>Finish</button>
      </header>
      <main className="workout">
        {blocks(entries).map((block) => {
          const cards = block.flatMap((e) => {
            const exercise = exercises.get(e.exerciseId);
            return exercise ? [
              <EntryCard key={e.id} entry={e} exercise={exercise} sets={sets.filter((s) => s.entryId === e.id)} settings={settings}
                nextId={next?.id ?? null} inSuperset={block.length > 1} records={records} originalName={e.swappedFrom ? names?.get(e.swappedFrom)?.name : undefined}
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
            onLog={() => log(next)} onEdit={() => setEditing({ id: next.id, field: 'weight' })} />
        ) : (
          <div className="next"><span className="grow"><h3>Every set is logged</h3></span><button className="btn primary big" onClick={finish} disabled={logged === 0}>Finish</button></div>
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
    </>
  );
}

function Clock({ startedAt }: { startedAt: number }) {
  const now = useNow(1000);
  return <span className="clock num" role="timer" aria-label="Workout time">{formatDuration((now - startedAt) / 1000)}</span>;
}
