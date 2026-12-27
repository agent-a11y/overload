import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import { rankConfig } from '../db/ranks';
import { incrementFor } from '../db/setup';
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type Muscle } from '../db/types';
import { guessDetails, nameKey } from '../import/names';
import { bodyweightOn, goldAt } from '../engine/ranks';
import { standardFor, type StandardKind } from '../engine/standards';
import { localDate } from '../lib/dates';
import { newId } from '../lib/id';
import { fromDisplay, toDisplay } from '../lib/units';
import { NumberInput, Sheet, toast, Toggle } from './ui';
import { useSettings } from './hooks';

export const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function MuscleSelect({ value, onChange, label = 'Main muscle' }: { value: Muscle; onChange: (m: Muscle) => void; label?: string }) {
  return (
    <label className="field grow">
      <span>{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value as Muscle)}>
        {MUSCLES.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
      </select>
    </label>
  );
}

export function EquipmentSelect({ value, onChange }: { value: Equipment; onChange: (e: Equipment) => void }) {
  return (
    <label className="field grow">
      <span>Equipment</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value as Equipment)}>
        {EQUIPMENT.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
      </select>
    </label>
  );
}

/** Creates a new exercise, or edits an existing one when `exercise` is given. */
export function ExerciseForm({ exercise, name: startName = '', onClose, onSaved }: {
  exercise?: Exercise; name?: string; onClose: () => void; onSaved?: (e: Exercise) => void;
}) {
  const settings = useSettings();
  const guess = guessDetails(startName);
  const [name, setName] = useState(exercise?.name ?? startName);
  const [primary, setPrimary] = useState<Muscle>(exercise?.primary ?? guess.primary);
  const [secondary, setSecondary] = useState<Muscle[]>(exercise?.secondary ?? []);
  const [equipment, setEquipment] = useState<Equipment>(exercise?.equipment ?? guess.equipment);
  const [increment, setIncrement] = useState<number | null>(exercise?.increment ?? null);
  const [barWeight, setBarWeight] = useState<number | null>(exercise?.barWeight ?? null);
  const [steady, setSteady] = useState(exercise?.steady ?? false);
  const [rankScale, setRankScale] = useState<number | null>(exercise?.rankScale ?? null);
  const [notes, setNotes] = useState(exercise?.notes ?? '');
  const [error, setError] = useState('');

  const save = async () => {
    const key = nameKey(name);
    if (!key) return setError('Give the exercise a name.');
    const clash = await db.exercises.where('key').equals(key).first();
    if (clash && clash.id !== exercise?.id) return setError(`You already have ${clash.name}.`);
    const record: Exercise = {
      ...(exercise ?? { id: newId(), custom: true, aliases: [] }),
      name: name.trim(), key, primary, equipment, increment, steady, rankScale, notes: notes.trim(),
      barWeight: equipment === 'barbell' ? barWeight : null,
      secondary: secondary.filter((m) => m !== primary),
    };
    await db.exercises.put(record);
    toast(exercise ? 'Exercise saved' : `${record.name} added`);
    onSaved?.(record);
    onClose();
  };

  return (
    <Sheet title={exercise ? 'Edit exercise' : 'New exercise'} onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <label className="field"><span>Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
        <div className="row" style={{ alignItems: 'end' }}>
          <MuscleSelect value={primary} onChange={setPrimary} />
          <EquipmentSelect value={equipment} onChange={setEquipment} />
        </div>
        <fieldset className="field" style={{ border: 0, margin: 0, padding: 0 }}>
          <span>Also works (counts as half a set)</span>
          <div className="chips">
            {MUSCLES.filter((m) => m !== primary).map((m) => (
              <button key={m} type="button" className="chip" aria-pressed={secondary.includes(m)}
                onClick={() => setSecondary((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}>{titleCase(m)}</button>
            ))}
          </div>
        </fieldset>
        <div className="row">
          <div className="grow"><h3>Weight step</h3>
            <p className="dim small">{increment == null ? `Default for ${equipment}` : 'Set for this exercise'}
              {increment != null && <> · <button className="yellow" onClick={() => setIncrement(null)}>Use default</button></>}</p></div>
          <NumberInput label="Weight step" min={0.25} max={100} value={increment ?? incrementFor({ equipment, increment: null }, settings)} onCommit={setIncrement} />
          <span className="dim">{settings.units}</span>
        </div>
        {equipment === 'barbell' && (
          <div className="row">
            <div className="grow"><h3>Bar weight</h3>
              <p className="dim small">{barWeight == null ? 'The bar in Settings' : 'This exercise only'}
                {barWeight != null && <> · <button className="yellow" onClick={() => setBarWeight(null)}>Use default</button></>}</p></div>
            <NumberInput label="Bar weight" max={200} value={barWeight ?? settings.barWeight} onCommit={setBarWeight} />
            <span className="dim">{settings.units}</span>
          </div>
        )}
        <div className="row">
          <div className="grow"><h3>Keep it steady</h3>
            <p className="dim small">Same weight and reps every time. For jumps and carries.</p></div>
          <Toggle label="Keep it steady" checked={steady} onChange={setSteady} />
        </div>
        <GoldMark exercise={{ id: exercise?.id, key: nameKey(name), aliases: exercise?.aliases, primary, equipment, steady }} scale={rankScale} onChange={setRankScale} />
        <label className="field"><span>Machine notes</span>
          <textarea className="input" rows={2} placeholder="Seat 4, pin 7" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {error && <p className="red" role="alert">{error}</p>}
        <button className="btn primary wide" onClick={save}>Save exercise</button>
      </div>
    </Sheet>
  );
}

const MEASURE: Record<StandardKind, string> = {
  load: 'Estimated one-rep max', bodyweight: 'One-rep max, counting you', assisted: 'One-rep max, counting you', distance: 'Weight per hand', reps: 'Reps in one set',
};

/** Machines differ from gym to gym, so where Gold starts can be moved. Every other rank moves with it. */
function GoldMark({ exercise, scale, onChange }: { exercise: Parameters<typeof standardFor>[0]; scale: number | null; onChange: (scale: number | null) => void }) {
  const settings = useSettings();
  const bodyweight = useLiveQuery(async () => bodyweightOn(await db.bodyweight.toArray(), localDate()));
  const config = rankConfig(settings);
  const standard = config && standardFor({ ...exercise, rankScale: null }, config.sex);
  if (!config || !standard || bodyweight === undefined || (bodyweight == null && standard.kind !== 'reps')) return null;
  const reps = standard.kind === 'reps';
  const usual = goldAt(standard, bodyweight, config);
  const shown = (value: number) => Math.round(reps ? value : toDisplay(value, settings.units));
  return (
    <div className="row">
      <div className="grow"><h3>Gold starts at</h3>
        <p className="dim small">{MEASURE[standard.kind]}. {scale == null ? 'Change it if this one runs heavy or light.' : <button className="yellow" onClick={() => onChange(null)}>Use the usual {shown(usual)}</button>}</p></div>
      <NumberInput label="Gold starts at" min={1} max={2000} value={shown(usual * (scale ?? 1))}
        onCommit={(v) => { if (v !== shown(usual * (scale ?? 1))) onChange(v === shown(usual) ? null : (reps ? v : fromDisplay(v, settings.units)) / usual); }} />
      <span className="dim">{reps ? 'reps' : settings.units}</span>
    </div>
  );
}
