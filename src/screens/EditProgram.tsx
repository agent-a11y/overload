import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Confirm, Icon, NumberInput, Segmented, Sheet, toast, TopBar } from '../components/ui';
import { db } from '../db/db';
import { copyProgram, createProgram, moveDay, NEW_DAY, removeDay, setWeeks, whyNotReady, type Scope } from '../db/editProgram';
import { activateProgram } from '../db/programs';
import type { ProgramDay } from '../db/types';
import { templateWeek } from '../engine/program';
import { plural } from '../lib/format';
import { href, replace } from '../router';

const say = (e: unknown) => toast(e instanceof Error ? e.message : 'That did not work. Try again.');

/** The days of one week, and what holds for the whole program. */
export function EditProgramScreen({ programId, week: wanted }: { programId: string; week: number }) {
  const data = useLiveQuery(async () => {
    const program = await db.programs.get(programId);
    if (!program) return null;
    const days = await db.programDays.where({ programId }).toArray();
    const counts = new Map<string, { exercises: number; sets: number }>();
    for (const p of await db.plannedExercises.where({ programId }).toArray()) {
      const c = counts.get(p.dayId) ?? counts.set(p.dayId, { exercises: 0, sets: 0 }).get(p.dayId)!;
      c.exercises++; c.sets += p.sets;
    }
    return { program, days, counts, missing: await whyNotReady(programId) };
  }, [programId]);
  const [scope, setScope] = useState<Scope>('onward');
  const [menu, setMenu] = useState<ProgramDay | null>(null);
  const [removing, setRemoving] = useState<ProgramDay | null>(null);
  const [cutting, setCutting] = useState<number | null>(null);
  const [name, setName] = useState<string | null>(null);
  // Counts refusals, to put the saved number back in the box.
  const [refused, setRefused] = useState(0);
  if (data === undefined) return null;
  if (!data) return <main className="screen"><TopBar fallback="program" /><h1>That program is gone</h1></main>;

  const { program, days, counts, missing } = data;
  const weeks = [...new Set(days.map((d) => d.week))].sort((a, b) => a - b);
  const week = weeks.includes(templateWeek(program, wanted)) ? templateWeek(program, wanted) : weeks[0]!;
  const at = weeks.indexOf(week);
  const own = days.filter((d) => d.week === week).sort((a, b) => a.order - b.order);
  const deload = program.deloadWeeks.includes(week);
  const more = at < weeks.length - 1;
  const show = (w: number) => replace('edit', program.id, w);
  const lengthen = async (n: number) => {
    if (n === program.weeks) return;
    if (!program.repeating && n < program.weeks && n >= program.currentWeek) return setCutting(n);
    try { await setWeeks(program.id, n); toast(n ? plural(n, 'week') : 'Repeats until you stop'); } catch (e) { say(e); setRefused(refused + 1); }
  };

  return (
    <main className="screen">
      <TopBar fallback="program" title="Edit program" />
      <div className="card pad stack">
        <label className="field"><span>Name</span><input className="input" value={name ?? program.name} onChange={(e) => setName(e.target.value)} autoComplete="off"
          onBlur={() => { if (name?.trim()) void db.programs.update(program.id, { name: name.trim() }); setName(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
        <div className="row"><div className="grow"><h3>Weeks</h3><p className="dim small">{program.repeating ? '0 repeats until you stop' : 'New weeks copy the last normal one'}</p></div>
          <NumberInput key={refused} label="Weeks" min={program.repeating ? 0 : 1} max={104} value={program.weeks} onCommit={(n) => void lengthen(Math.round(n))} /></div>
      </div>

      {weeks.length > 1 && (
        <div className="row">
          <button className="icon-btn" aria-label="Previous week" disabled={at === 0} style={{ opacity: at === 0 ? 0.25 : 1 }} onClick={() => show(weeks[at - 1]!)}><Icon name="back" /></button>
          <h2 className="grow center">Week {week} of {weeks.at(-1)}{deload && <> <span className="tag blue">Deload</span></>}</h2>
          <button className="icon-btn" aria-label="Next week" disabled={!more} style={{ opacity: more ? 1 : 0.25 }} onClick={() => show(weeks[at + 1]!)}><Icon name="chevron" /></button>
        </div>
      )}
      <ul className="list">
        {own.map((d) => {
          const c = counts.get(d.id);
          return (
            <li key={d.id} className="edit-row">
              <a className="grow" href={href('edit-day', d.id)}><h3>{d.label}</h3><span className="dim small block">{c ? `${plural(c.exercises, 'exercise')}, ${plural(c.sets, 'set')}` : 'No exercises yet'}</span></a>
              <button className="icon-btn" aria-label={`Options for ${d.label}`} onClick={() => setMenu(d)}><Icon name="more" /></button>
            </li>
          );
        })}
      </ul>
      <a className="btn wide" href={href('edit-day', NEW_DAY, program.id, week)}><Icon name="plus" />Add a day</a>
      {more && (
        <div className="stack tight">
          <Segmented label="Which weeks to change" value={scope} onChange={setScope} options={[['onward', `Week ${week} and later`], ['week', `Only week ${week}`]] as const} />
          <p className="dim small">For moving and removing days. Inside a day you choose again.</p>
        </div>
      )}
      <button className="text-btn" onClick={() => db.programs.update(program.id, { deloadWeeks: deload ? program.deloadWeeks.filter((w) => w !== week) : [...program.deloadWeeks, week].sort((a, b) => a - b) })} hidden={program.repeating}>
        {deload ? `Week ${week} is not a deload` : `Make week ${week} a deload`}</button>
      {!program.active && (
        <div className="stack tight">
          <button className="btn primary big" disabled={missing != null} onClick={() => activateProgram(program.id).then(() => { toast(`${program.name} is now active`); replace('program'); }, say)}>Use this program</button>
          {missing && <p className="dim small center">{missing}</p>}
        </div>
      )}

      {menu && (
        <Sheet title={menu.label} onClose={() => setMenu(null)}>
          <div className="stack">
            <div className="row">
              <button className="btn grow" disabled={own[0]?.id === menu.id} onClick={() => moveDay({ dayId: menu.id, direction: -1, scope }).then(() => setMenu(null), say)}><Icon name="up" />Move up</button>
              <button className="btn grow" disabled={own.at(-1)?.id === menu.id} onClick={() => moveDay({ dayId: menu.id, direction: 1, scope }).then(() => setMenu(null), say)}><Icon name="down" />Move down</button>
            </div>
            <button className="btn danger wide" onClick={() => { setRemoving(menu); setMenu(null); }}><Icon name="trash" />Remove day</button>
          </div>
        </Sheet>
      )}
      {removing && <Confirm danger title={`Remove ${removing.label}?`} action="Remove day" onClose={() => setRemoving(null)}
        body={`It leaves the plan ${more && scope === 'onward' ? `in week ${week} and every later week` : more ? `in week ${week} only` : 'for good'}. Workouts you did stay in your history.`}
        onConfirm={() => removeDay({ dayId: removing.id, scope }).then(() => setRemoving(null), (e) => { say(e); setRemoving(null); })} />}
      {cutting != null && <Confirm danger title={`Shorten to ${plural(cutting, 'week')}?`} body={`The plan for ${cutting + 1 === program.weeks ? `week ${program.weeks}` : `weeks ${cutting + 1} to ${program.weeks}`} is removed. Workouts you did stay in your history.`} action="Shorten program"
        onClose={() => { setCutting(null); setRefused(refused + 1); }} onConfirm={() => setWeeks(program.id, cutting).then(() => { setCutting(null); toast(plural(cutting, 'week')); }, (e) => { say(e); setCutting(null); })} />}
    </main>
  );
}

export function NewProgramScreen() {
  const programs = useLiveQuery(async () => (await db.programs.toArray()).sort((a, b) => b.active - a.active || b.createdAt - a.createdAt));
  const [from, setFrom] = useState<'blank' | 'copy'>('blank');
  const [name, setName] = useState('');
  const [days, setDays] = useState(4);
  const [weeks, setWeekCount] = useState(8);
  const [deloads, setDeloads] = useState<number[]>([]);
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  if (!programs) return null;
  const copied = programs.find((p) => p.id === source) ?? programs[0];
  const create = async () => {
    setBusy(true);
    try {
      const id = from === 'copy' && copied ? await copyProgram(copied.id, name.trim() || `${copied.name} copy`) : await createProgram({ name, weeks, days, deloadWeeks: deloads });
      replace('edit', id, 1);
    } catch (e) { say(e); setBusy(false); }
  };
  return (
    <main className="screen">
      <TopBar fallback="program" />
      <h1>Create a program</h1>
      {programs.length > 0 && <Segmented label="Start from" value={from} onChange={setFrom} options={[['blank', 'Start blank'], ['copy', 'Copy one']] as const} />}
      {from === 'copy' && copied && (
        <label className="field"><span>Program to copy</span><select className="input" value={copied.id} onChange={(e) => setSource(e.target.value)}>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      )}
      <label className="field"><span>Name</span><input className="input" value={name} placeholder={from === 'copy' && copied ? `${copied.name} copy` : 'My program'} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
      {from === 'blank' && (
        <>
          <div className="list">
            <div className="item"><h3 className="grow">Days a week</h3><NumberInput label="Days a week" min={1} max={14} value={days} onCommit={(n) => setDays(Math.round(n))} /></div>
            <div className="item"><span className="grow"><h3>Weeks</h3><span className="dim small">0 repeats until you stop</span></span>
              <NumberInput label="Weeks" max={104} value={weeks} onCommit={(n) => { setWeekCount(Math.round(n)); setDeloads((d) => d.filter((w) => w <= n)); }} /></div>
          </div>
          {weeks > 1 && (
            <div className="card pad stack">
              <div><h3>Deload weeks</h3><p className="dim small">Optional. The app uses lighter weights in these.</p></div>
              <div className="chips">{Array.from({ length: weeks }, (_, i) => i + 1).map((w) => (
                <button key={w} className="chip num" aria-label={`Week ${w} deload`} aria-pressed={deloads.includes(w)} onClick={() => setDeloads((d) => (d.includes(w) ? d.filter((x) => x !== w) : [...d, w]))}>{w}</button>
              ))}</div>
            </div>
          )}
        </>
      )}
      <button className="btn primary big" disabled={busy} onClick={create}>{from === 'copy' ? 'Copy and edit' : 'Create and add exercises'}</button>
      <p className="dim small">It is not in use until you say so. Your current program carries on.</p>
    </main>
  );
}
