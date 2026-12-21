import { useMemo, useState } from 'react';
import sampleJson from '../../samples/push-pull-legs.json?raw';
import { EquipmentSelect, MuscleSelect, titleCase } from '../components/ExerciseForm';
import { ExercisePicker } from '../components/ExercisePicker';
import { NumberInput, Toggle, toast, TopBar } from '../components/ui';
import { useExercises } from '../components/hooks';
import type { Exercise } from '../db/types';
import { readProgram } from '../import/read';
import { matchNames, saveProgram, type Resolution, type UnknownName } from '../import/save';
import type { ParsedExercise, ParsedProgram, RowIssue } from '../import/types';
import { localDate } from '../lib/dates';
import { formatDuration } from '../lib/units';
import { replace } from '../router';

export function ImportScreen() {
  const [parsed, setParsed] = useState<ParsedProgram | null>(null);
  const [error, setError] = useState('');

  const open = async (name: string, buffer: Promise<ArrayBuffer>) => {
    setError('');
    try {
      setParsed(await readProgram(name, await buffer));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The file could not be read.');
    }
  };

  if (parsed) return <Preview key={parsed.name} parsed={parsed} onCancel={() => setParsed(null)} />;
  return (
    <main className="screen">
      <TopBar fallback="program" />
      <div className="stack">
        <h1>Import a program</h1>
        <p className="dim">Pick a spreadsheet (.xlsx or .csv) or a program file (.json). You see everything before it is saved.</p>
      </div>
      <label className="btn primary big">
        Choose a file
        {/* No accept filter: iPhones grey out good files when a listed type is one they do not know. The contents are checked instead. */}
        <input className="sr" type="file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f.name, f.arrayBuffer()); e.target.value = ''; }} />
      </label>
      {error && <div className="card pad" role="alert"><h3 className="red">That file did not import</h3><p>{error}</p></div>}
      <section className="section">
        <header><h2>Spreadsheet columns</h2></header>
        <div className="card pad stack tight dim small">
          <p>Week, Day, Exercise, Sets, Reps, Rest (seconds), Superset, Notes.</p>
          <p>Use one tab per week, or one sheet with a Week column. With neither, the sheet repeats every week.</p>
          <p>A week with DELOAD in its notes becomes a deload week.</p>
        </div>
        <button className="text-btn" onClick={() => void open('push-pull-legs.json', Promise.resolve(new TextEncoder().encode(sampleJson).buffer as ArrayBuffer))}>
          Try the sample program instead
        </button>
      </section>
    </main>
  );
}

const repsText = (e: Pick<ParsedExercise, 'amrap' | 'repMin' | 'repMax'>) => (e.amrap ? 'AMRAP' : e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`);

function Preview({ parsed, onCancel }: { parsed: ParsedProgram; onCancel: () => void }) {
  const library = useExercises();
  const [name, setName] = useState(parsed.name);
  const [startDate, setStartDate] = useState(localDate());
  const [weekCount, setWeekCount] = useState(parsed.weekCount);
  const [deloads, setDeloads] = useState(() => new Set(parsed.weeks.filter((w) => w.deload).map((w) => w.week)));
  const [saving, setSaving] = useState(false);
  const { matched, unknown } = useMemo(() => matchNames(parsed, library?.values() ?? []), [parsed, library]);
  const [answers, setAnswers] = useState(new Map<string, Resolution>());

  const all = parsed.weeks.flatMap((w) => w.days.flatMap((d) => d.exercises));
  const totals: [number, string][] = [
    [parsed.repeating ? weekCount : parsed.weeks.length, parsed.repeating && !weekCount ? 'repeats weekly' : 'weeks'],
    [parsed.weeks.reduce((n, w) => n + w.days.length, 0), parsed.repeating ? 'days a week' : 'days'],
    [new Set(all.map((e) => e.name.toLowerCase())).size, 'exercises'],
    [all.reduce((n, e) => n + e.sets, 0), 'sets'],
  ];

  const save = async () => {
    setSaving(true);
    try {
      const resolutions = new Map(unknown.map((u) => [u.key, answers.get(u.key) ?? { kind: 'create', details: u.guess }] as [string, Resolution]));
      await saveProgram(
        { ...parsed, name: name.trim() || parsed.name, weekCount, weeks: parsed.weeks.map((w) => ({ ...w, deload: deloads.has(w.week) })) },
        { resolutions, startDate },
      );
      toast('Program saved');
      replace('');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The program was not saved.');
      setSaving(false);
    }
  };

  if (!library) return null;
  return (
    <main className="screen">
      <div className="topbar"><button className="text-btn" onClick={onCancel}>Cancel</button></div>
      <h1>Check the program</h1>
      <dl className="totals card">
        {totals.map(([n, label]) => <div key={label}><dt>{label}</dt><dd className="num">{n || '∞'}</dd></div>)}
      </dl>

      {parsed.errors.length > 0 && (
        <Issues title={`${parsed.errors.length} ${parsed.errors.length === 1 ? 'row' : 'rows'} could not be read`} tone="red" note="These are left out. Fix them in the file and import again, or save without them." issues={parsed.errors} />
      )}
      {unknown.length > 0 && (
        <section className="section">
          <header><h2>New exercises</h2><span className="dim small">{unknown.length} to check</span></header>
          <p className="dim small">These are not in the library yet. Check the muscle and equipment once and the app remembers.</p>
          {unknown.map((u) => (
            <Unknown key={u.key} item={u} library={library} answer={answers.get(u.key)}
              onChange={(r) => setAnswers((m) => new Map(m).set(u.key, r))} />
          ))}
        </section>
      )}

      <section className="section">
        <header><h2>Details</h2></header>
        <label className="field"><span>Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Start date</span><input className="input" type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} /></label>
        {parsed.repeating ? (
          <div className="list"><div className="item">
            <span className="grow"><h3>Weeks to run</h3><span className="dim small">0 repeats until you stop</span></span>
            <NumberInput label="Weeks to run" max={104} value={weekCount} onCommit={(n) => setWeekCount(Math.round(n))} />
          </div></div>
        ) : (
          <div className="card pad stack">
            <div><h3>Deload weeks</h3><p className="dim small">{deloads.size ? 'Found in the notes. Tap a week to change it.' : 'None found. Tap a week to mark one.'}</p></div>
            <div className="chips">
              {parsed.weeks.map((w) => (
                <button key={w.week} className="chip num" aria-label={`Week ${w.week} deload`} aria-pressed={deloads.has(w.week)}
                  onClick={() => setDeloads((s) => { const n = new Set(s); if (!n.delete(w.week)) n.add(w.week); return n; })}>{w.week}</button>
              ))}
            </div>
          </div>
        )}
      </section>

      {parsed.warnings.length > 0 && <Issues title="Read with a change" note="These rows are included." issues={parsed.warnings} />}

      <section className="section">
        <header><h2>Everything in it</h2></header>
        {parsed.weeks.map((w, i) => (
          <details key={w.week} className="card fold" open={i === 0}>
            <summary><h3 className="grow">{parsed.repeating ? 'Every week' : `Week ${w.week}`}</h3>
              {deloads.has(w.week) && <span className="tag blue">Deload</span>}<span className="dim small">{w.days.length} {w.days.length === 1 ? 'day' : 'days'}</span></summary>
            {w.days.map((d) => (
              <div key={d.label} className="fold-body">
                <h3>{d.label}</h3>
                <ul>
                  {d.exercises.map((e, n) => (
                    <li key={n} className="plan-row">
                      <span className="grow">{matched.get(e.name)?.name ?? e.name}
                        <span className="dim small block">{[e.superset, e.rest != null && `rest ${formatDuration(e.rest)}`, e.dropSet && !/drop/i.test(e.notes) && 'drop set', e.optional && !/optional/i.test(e.notes) && 'optional', e.notes].filter(Boolean).join(' · ')}</span></span>
                      <span className="num">{e.sets} × {repsText(e)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </details>
        ))}
      </section>

      <div className="dock-bar">
        <button className="btn primary big wide" disabled={saving} onClick={save}>
          {parsed.errors.length ? `Save without ${parsed.errors.length} ${parsed.errors.length === 1 ? 'row' : 'rows'}` : 'Save program'}
        </button>
      </div>
    </main>
  );
}

function Issues({ title, note, issues, tone }: { title: string; note: string; issues: RowIssue[]; tone?: 'red' }) {
  const [all, setAll] = useState(false);
  const shown = all ? issues : issues.slice(0, 5);
  return (
    <section className="section">
      <header><h2 className={tone}>{title}</h2></header>
      <p className="dim small">{note}</p>
      <ul className="list">
        {shown.map((e, i) => (
          <li key={i} className="item"><span className="grow"><h3>{e.reason}</h3><span className="dim small">{titleCase(e.where)}{e.text && `: ${e.text}`}</span></span></li>
        ))}
      </ul>
      {issues.length > shown.length && <button className="text-btn" onClick={() => setAll(true)}>Show all {issues.length}</button>}
    </section>
  );
}

function Unknown({ item, library, answer, onChange }: { item: UnknownName; library: Map<string, Exercise>; answer?: Resolution; onChange: (r: Resolution) => void }) {
  const [picking, setPicking] = useState(false);
  const same = answer?.kind === 'existing';
  const details = answer?.kind === 'create' ? answer.details : item.guess;
  return (
    <div className="card pad stack">
      <h3>{item.name}</h3>
      {same ? (
        <p>Same as {library.get(answer.exerciseId)?.name}</p>
      ) : (
        <div className="row" style={{ alignItems: 'end' }}>
          <MuscleSelect value={details.primary} onChange={(primary) => onChange({ kind: 'create', details: { ...details, primary } })} />
          <EquipmentSelect value={details.equipment} onChange={(equipment) => onChange({ kind: 'create', details: { ...details, equipment } })} />
        </div>
      )}
      <div className="row">
        <span className="grow dim small">It is another name for an exercise I have</span>
        <Toggle label={`${item.name} is an existing exercise`} checked={same} onChange={(on) => (on ? setPicking(true) : onChange({ kind: 'create', details: item.guess }))} />
      </div>
      {picking && <ExercisePicker title={`${item.name} is the same as`} onClose={() => setPicking(false)}
        onPick={(e) => { onChange({ kind: 'existing', exerciseId: e.id }); setPicking(false); }} />}
    </div>
  );
}
