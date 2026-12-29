import { useState } from 'react';
import { db } from '../db/db';
import type { Exercise, SessionEntry, SetLog, Settings } from '../db/types';
import type { RecordEvent } from '../engine/records';
import type { RankNote } from '../workout/rankNote';
import { formatLoad, formatLoadUnit, formatRange, plural, setLabel } from '../lib/format';
import { formatDuration, toDisplay } from '../lib/units';
import { gridFor } from '../workout/history';
import { addSet, fillOpenSets, moveEntry, skipEntry, swapEntry, trySet } from '../workout/session';
import { ExerciseForm } from './ExerciseForm';
import { ExercisePicker } from './ExercisePicker';
import { PlateBar } from './PlateBar';
import { RankPlate } from './RankPlate';
import { Icon, Sheet, toast } from './ui';

export function EntryCard({ entry, exercise, sets, settings, nextId, inSuperset, originalName, records, rank, onEdit, onToggle, onHistory }: {
  entry: SessionEntry; exercise: Exercise; sets: SetLog[]; settings: Settings; nextId: string | null; inSuperset: boolean;
  /** Set when this exercise stands in for another one today. */
  originalName?: string;
  records: RecordEvent[];
  rank: RankNote | null;
  onEdit: (set: SetLog, field: 'weight' | 'reps') => void; onToggle: (set: SetLog) => void; onHistory: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const { units } = settings;
  const working = sets.filter((s) => s.type === 'working');
  const first = working[0];
  const open = working.find((s) => s.at == null);
  const started = sets.some((s) => s.at != null);
  const onBar = sets.find((s) => s.id === nextId) ?? sets.find((s) => s.at == null && s.type === 'working') ?? sets.at(-1);
  const swap = async (id: string) => {
    try { await swapEntry(entry.id, id); } catch (e) { toast((e as Error).message); }
    setSwapping(false); setMenu(false);
  };

  return (
    <article className="entry" id={`entry-${entry.id}`} data-skipped={entry.skipped || undefined} aria-label={exercise.name}>
      <header className="entry-head">
        <button className="grow" onClick={onHistory}><h2>{exercise.name}</h2></button>
        <button className="icon-btn" aria-label={`Options for ${exercise.name}`} onClick={() => setMenu(true)}><Icon name="more" /></button>
      </header>
      <p className="dim small">
        {plural(entry.plannedSets, 'set')} × {formatRange(entry)} · rest {formatDuration(entry.rest)}{entry.optional && ' · optional'}{entry.notes && ` · ${entry.notes}`}
      </p>
      {originalName && <p className="swapped">In place of {originalName} today</p>}
      {entry.skipped ? (
        <button className="btn wide" onClick={() => skipEntry(entry.id, false)}>Skipped. Bring it back</button>
      ) : (
        <>
          <MachineNote exercise={exercise} />
          <p className="reason" data-stalled={entry.rec.stalled || undefined}>{entry.rec.reason}</p>
          {rank && (
            <p className="rank-line" data-reached={rank.reached || undefined}><RankPlate rating={rank.step.from} size={26} />
              <span>{rank.reached ? <strong>{rank.step.label} reached.</strong> : !rank.target && rank.step.label}{rank.target && <> {rank.change && `One step ${rank.change}, `}{formatLoad(rank.target.weight, exercise, units)} × {rank.target.reps} gets you {rank.target.step.label}</>}</span>
              {rank.change && open && <button className="btn try" aria-label={`Try ${formatLoad(rank.target!.weight, exercise, units)} × ${rank.target!.reps} on the next set`} onClick={() => trySet(open.id, rank.target!)}>Try it</button>}</p>
          )}
          {entry.rec.suggestLoad != null && first && first.at == null && first.weight === 0 && (
            <button className="btn wide" onClick={() => fillOpenSets(entry.id, { weight: entry.rec.suggestLoad, reps: entry.repMin })}>Add {formatLoadUnit(entry.rec.suggestLoad, undefined, units)}</button>
          )}
          {exercise.equipment === 'barbell' && onBar?.weight != null && <PlateBar weight={toDisplay(onBar.weight, units)} settings={settings} grid={gridFor(exercise, settings)} />}
          <table className="sets">
            <thead><tr><th scope="col">Set</th><th scope="col">Last time</th><th scope="col">{exercise.equipment === 'dumbbell' ? `${units} each` : units} × reps</th><th scope="col"><span className="sr">Done</span></th></tr></thead>
            <tbody>
              {sets.map((s) => {
                const record = records.some((r) => r.set.id === s.id);
                const last = s.type === 'working' ? entry.previous[s.setNumber - 1] : undefined;
                return (
                  <tr key={s.id} id={`set-${s.id}`} data-type={s.type} data-done={s.at != null || undefined} data-next={s.id === nextId || undefined}>
                    <td className="num">{record ? <span className="pr" aria-label="Record">PR</span> : setLabel(s)}</td>
                    <td className="num dim">{last ? `${formatLoad(last.weight, exercise, units)} × ${last.reps}` : s.type === 'warmup' ? 'Warm-up' : s.type === 'drop' ? 'Drop' : '–'}</td>
                    <td>
                      <span className="set-values">
                        <button className="num" aria-label={`Weight for ${exercise.name} ${s.type === 'working' ? 'set' : s.type} ${s.setNumber}`} onClick={() => onEdit(s, 'weight')}>{formatLoad(s.weight, exercise, units)}</button>
                        <span className="dim">×</span>
                        <button className="num" aria-label={`Reps for ${exercise.name} ${s.type === 'working' ? 'set' : s.type} ${s.setNumber}`} onClick={() => onEdit(s, 'reps')}>{s.reps ?? '–'}</button>
                      </span>
                    </td>
                    <td><button className="log" aria-pressed={s.at != null} aria-label={`Log ${exercise.name} ${s.type === 'working' ? 'set' : s.type} ${s.setNumber}`} onClick={() => onToggle(s)}><Icon name="check" /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button className="text-btn add-set" onClick={() => addSet(entry.id)}><Icon name="plus" />Add a set</button>
        </>
      )}
      {menu && (
        <Sheet title={exercise.name} onClose={() => setMenu(false)}>
          <div className="stack">
            {!started && <button className="btn wide" onClick={() => setSwapping(true)}><Icon name="swap" />Swap for today</button>}
            {!started && entry.swappedFrom && <button className="btn wide" onClick={() => swap(entry.swappedFrom!)}>Go back to {originalName}</button>}
            <div className="row">
              <button className="btn grow" onClick={() => moveEntry(entry.id, -1).then(() => setMenu(false))}><Icon name="up" />Move up</button>
              <button className="btn grow" onClick={() => moveEntry(entry.id, 1).then(() => setMenu(false))}><Icon name="down" />Move down</button>
            </div>
            {inSuperset && <p className="dim small center">A superset moves together.</p>}
            <button className="btn wide" onClick={() => skipEntry(entry.id, !entry.skipped).then(() => setMenu(false))}><Icon name="skip" />{entry.skipped ? 'Bring it back' : started ? 'Skip the rest of it' : 'Skip this exercise'}</button>
            <button className="btn wide" onClick={() => { setMenu(false); setEditing(true); }}>Edit exercise details</button>
          </div>
        </Sheet>
      )}
      {swapping && <ExercisePicker title={`Swap for today: ${exercise.primary}`} filter={(e) => e.primary === exercise.primary && e.id !== exercise.id} onPick={(e) => swap(e.id)} onClose={() => setSwapping(false)} />}
      {editing && <ExerciseForm exercise={exercise} onClose={() => setEditing(false)} />}
    </article>
  );
}

/** Seat height, pin position. Saved to the exercise, so it is there next time. */
function MachineNote({ exercise }: { exercise: Exercise }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft == null) {
    return <button className={exercise.notes ? 'note' : 'note empty-note'} onClick={() => setDraft(exercise.notes)}>{exercise.notes || 'Add seat, pin or grip'}</button>;
  }
  const save = () => { void db.exercises.update(exercise.id, { notes: draft.trim() }); setDraft(null); };
  return (
    <input className="input" autoFocus aria-label={`Machine note for ${exercise.name}`} placeholder="Seat 4, pin 7" enterKeyHint="done"
      value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
  );
}
