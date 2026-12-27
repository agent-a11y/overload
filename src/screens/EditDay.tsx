import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { ExercisePicker } from '../components/ExercisePicker';
import { useExercises, useSettings } from '../components/hooks';
import { Confirm, Icon, NumberInput, Segmented, Sheet, toast, Toggle, TopBar } from '../components/ui';
import { addDay, blankDay, NEW_DAY, readDay, saveDay, type DayToEdit, type Scope } from '../db/editProgram';
import type { Exercise } from '../db/types';
import { linkNext, moveRow, newRow, rowsEqual, tidyRows, type Row } from '../engine/editDay';
import { keepDraft, readDraft, type Draft } from '../lib/draft';
import { formatRange, plural } from '../lib/format';
import { formatDuration } from '../lib/units';
import { back } from '../router';
import { activeSession } from '../workout/session';

/** A day of the plan, or with the id "new" one to add to a week. */
export function EditDayScreen({ dayId, programId, week }: { dayId: string; programId: string; week: number }) {
  const day = useLiveQuery(() => (dayId === NEW_DAY ? blankDay(programId, week) : readDay(dayId)), [dayId, programId, week]);
  if (day === undefined) return null;
  if (!day) return <main className="screen"><TopBar fallback="program" /><h1>That day is no longer in the program</h1></main>;
  return <Editor key={dayId} day={day} />;
}

function Editor({ day: { program, day, rows: savedRows, later } }: { day: DayToEdit }) {
  const adds = day.id === NEW_DAY;
  const draftKey = adds ? `new-${program.id}-${day.week}` : day.id;
  const fromDeload = program.deloadWeeks.includes(day.week);
  const saved: Draft = { label: day.label, rows: savedRows };
  const settings = useSettings();
  const exercises = useExercises();
  const open = useLiveQuery(async () => (await activeSession())?.dayId === day.id, [day.id]);
  const [kept] = useState(() => readDraft(draftKey, saved));
  const [draft, setDraft] = useState<Draft>(kept ?? saved);
  const [scope, setScope] = useState<Scope>(fromDeload ? 'week' : 'onward');
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!exercises) return null;

  const changed = draft.label.trim() !== day.label || !rowsEqual(draft.rows, savedRows);
  const change = (next: Partial<Draft>) => {
    const now = { ...draft, ...next };
    setDraft(now);
    keepDraft(draftKey, saved, now);
  };
  const setRows = (rows: Row[]) => change({ rows });
  const row = draft.rows.find((r) => r.id === editing);
  const leave = () => { keepDraft(draftKey, saved, null); back(`edit/${program.id}/${day.week}`); };
  const save = async () => {
    setBusy(true);
    try {
      const weeks = adds ? await addDay({ programId: program.id, week: day.week, ...draft, scope }) : await saveDay({ dayId: day.id, ...draft, scope });
      toast(weeks > 1 ? `Saved in ${plural(weeks, 'week')}` : 'Saved');
      leave();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const name = (r: Row) => exercises.get(r.exerciseId)?.name ?? 'Deleted exercise';

  return (
    <main className="screen">
      <div className="topbar"><button className="icon-btn" aria-label="Back" onClick={() => (changed ? setLeaving(true) : leave())}><Icon name="back" /></button>
        <h3 className="grow">{program.repeating ? program.name : `${program.name}, week ${day.week}`}</h3></div>
      <label className="field"><span>Day name</span><input className="input" value={draft.label} onChange={(e) => change({ label: e.target.value })} autoComplete="off" /></label>
      {kept && changed && <p className="dim small">These are your changes from before. They are not saved yet.</p>}
      {open && <p className="dim small">Your open workout keeps the plan it started with.</p>}

      {draft.rows.length > 0 ? (
        <ol className="list edit-rows">
          {draft.rows.map((r, i) => (
            <li key={r.id} className="edit-row" data-linked={(r.superset != null && r.superset === draft.rows[i + 1]?.superset) || undefined} data-in-superset={r.superset != null || undefined}>
              <button className="grow" onClick={() => setEditing(r.id)}><h3>{name(r)}</h3>
                <span className="dim small block">{[`${r.sets} × ${formatRange(r)}`, `rest ${formatDuration(r.rest ?? settings.defaultRest)}`, r.superset && 'superset', r.dropSet && 'drop set', r.optional && 'optional', r.notes].filter(Boolean).join(' · ')}</span></button>
              <button className="icon-btn" aria-label={`Move ${name(r)} up`} disabled={i === 0} onClick={() => setRows(moveRow(draft.rows, r.id, -1))}><Icon name="up" /></button>
              <button className="icon-btn" aria-label={`Move ${name(r)} down`} disabled={i === draft.rows.length - 1} onClick={() => setRows(moveRow(draft.rows, r.id, 1))}><Icon name="down" /></button>
            </li>
          ))}
        </ol>
      ) : <p className="empty card">No exercises yet. Add the first one.</p>}
      <button className="btn wide" onClick={() => setAdding(true)}><Icon name="plus" />Add an exercise</button>

      {program.repeating ? <p className="dim small">This program repeats one week, so a change counts every week.</p> : later > 0 && (
        <div className="stack tight">
          <Segmented label="Which weeks to change" value={scope} onChange={setScope} options={[['onward', `Week ${day.week} and later`], ['week', `Only week ${day.week}`]] as const} />
          <p className="dim small">{scope === 'week' ? 'Every other week stays as it is.' : `${adds ? 'Adds' : 'Changes'} this day in ${plural(later + 1, 'week')}. ${fromDeload ? 'Normal weeks keep their own sets and notes.' : 'Deload weeks keep their lighter sets.'}`} Finished workouts never change.</p>
        </div>
      )}
      {changed && <div className="dock-bar"><button className="btn primary big wide" disabled={busy} onClick={save}>{!program.repeating && later > 0 ? `Save for week ${day.week} ${scope === 'onward' ? 'and later' : 'only'}` : 'Save'}</button></div>}

      {row && <RowSheet row={row} exercise={exercises.get(row.exerciseId)} name={name(row)} defaultRest={settings.defaultRest} next={draft.rows[draft.rows.indexOf(row) + 1]} nextName={(r) => name(r)}
        onChange={(patch) => setRows(draft.rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)))}
        onLink={(on) => setRows(linkNext(draft.rows, row.id, on))}
        onRemove={() => { setEditing(null); setRows(tidyRows(draft.rows.filter((r) => r.id !== row.id))); }}
        onClose={() => setEditing(null)} />}
      {adding && <ExercisePicker title="Add an exercise" onClose={() => setAdding(false)} onPick={(e) => { const added = newRow(e.id); setRows([...draft.rows, added]); setAdding(false); setEditing(added.id); }} />}
      {leaving && <Confirm danger title="Discard your changes?" body="This day goes back to how it was saved." action="Discard changes" onClose={() => setLeaving(false)} onConfirm={leave} />}
    </main>
  );
}

function Setting({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <div className="row"><div className="grow"><h3>{title}</h3>{note && <p className="dim small">{note}</p>}</div>{children}</div>;
}

function RowSheet({ row, exercise, name, defaultRest, next, nextName, onChange, onLink, onRemove, onClose }: {
  row: Row; exercise: Exercise | undefined; name: string; defaultRest: number; next: Row | undefined; nextName: (r: Row) => string;
  onChange: (patch: Partial<Row>) => void; onLink: (on: boolean) => void; onRemove: () => void; onClose: () => void;
}) {
  const [swapping, setSwapping] = useState(false);
  if (swapping) {
    return <ExercisePicker title={`Swap ${name}`} filter={(e) => e.id !== row.exerciseId && (!exercise || e.primary === exercise.primary)} onClose={() => setSwapping(false)}
      onPick={(e) => { onChange({ exerciseId: e.id }); setSwapping(false); }} />;
  }
  const whole = (n: number) => Math.round(n);
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <Setting title="Sets"><NumberInput label="Sets" min={1} max={20} value={row.sets} onCommit={(v) => onChange({ sets: whole(v) })} /></Setting>
        {!row.amrap && (
          <Setting title="Reps" note="Lowest and highest">
            <NumberInput className="input compact num narrow" label="Lowest reps" min={1} max={100} value={row.repMin} onCommit={(v) => onChange({ repMin: whole(v), repMax: Math.max(whole(v), row.repMax ?? 0) })} />
            <span className="dim">to</span>
            <NumberInput className="input compact num narrow" label="Highest reps" min={1} max={100} value={row.repMax} onCommit={(v) => onChange({ repMax: whole(v), repMin: Math.min(whole(v), row.repMin ?? 100) })} />
          </Setting>
        )}
        <Setting title="As many reps as possible"><Toggle label="As many reps as possible" checked={row.amrap} onChange={(amrap) => onChange(amrap ? { amrap, repMin: null, repMax: null } : { amrap, repMin: 8, repMax: 12 })} /></Setting>
        <div className="row">
          <div className="grow"><h3>Rest</h3><p className="dim small">{row.rest == null ? 'The default from Settings' : <button className="yellow" onClick={() => onChange({ rest: null })}>Use the default, {defaultRest} s</button>}</p></div>
          <NumberInput label="Rest in seconds" max={1800} value={row.rest ?? defaultRest} onCommit={(v) => { if (whole(v) !== (row.rest ?? defaultRest)) onChange({ rest: whole(v) }); }} /><span className="dim">s</span>
        </div>
        {next && <Setting title="Superset" note={`With ${nextName(next)}, the next one`}><Toggle label={`Superset with ${nextName(next)}`} checked={row.superset != null && row.superset === next.superset} onChange={onLink} /></Setting>}
        <Setting title="Drop set" note="On the last set"><Toggle label="Drop set" checked={row.dropSet} onChange={(dropSet) => onChange({ dropSet })} /></Setting>
        <Setting title="Optional" note="Left out on low-energy days"><Toggle label="Optional" checked={row.optional} onChange={(optional) => onChange({ optional })} /></Setting>
        <label className="field"><span>Notes</span><textarea className="input" rows={2} value={row.notes} onChange={(e) => onChange({ notes: e.target.value })} /></label>
        <button className="btn primary wide" onClick={onClose}>Done</button>
        <button className="btn wide" onClick={() => setSwapping(true)}><Icon name="swap" />Swap for another exercise</button>
        <button className="btn danger wide" onClick={onRemove}><Icon name="trash" />Remove from this day</button>
      </div>
    </Sheet>
  );
}
