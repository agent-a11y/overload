import { useState } from 'react';
import type { Exercise, SessionEntry, SetLog, Settings } from '../db/types';
import { stepFrom } from '../engine/loads';
import { fromDisplay, toDisplay } from '../lib/units';
import { gridFor } from '../workout/history';
import { editSet, logSet, removeSet, toggleDrop, unlogSet } from '../workout/session';
import { PlateBar } from './PlateBar';
import { Icon, Sheet, toast } from './ui';

type Field = 'weight' | 'reps';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'erase'] as const;

const title = (s: SetLog) => (s.type === 'warmup' ? `Warm-up ${s.setNumber}` : s.type === 'drop' ? `Drop from set ${s.setNumber}` : `Set ${s.setNumber}`);

/** Weight and reps on one sheet: steppers for nudges, a pad for new numbers. */
export function SetSheet({ set, entry, exercise, settings, start, hasDrops, offerWarmups, live, onClose }: {
  set: SetLog; entry: SessionEntry; exercise: Exercise; settings: Settings; start: Field; hasDrops: boolean;
  /** The first weight is being picked, so warm-ups can be worked out from it. */
  offerWarmups: boolean;
  /** False when correcting a finished workout. */
  live: boolean; onClose: () => void;
}) {
  const { units } = settings;
  const grid = gridFor(exercise, settings);
  const [field, setField] = useState<Field>(set.weight == null ? 'weight' : start);
  const [text, setText] = useState<Record<Field, string>>({
    weight: set.weight == null ? '' : String(toDisplay(set.weight, units)),
    reps: set.reps == null ? '' : String(set.reps),
  });
  const [fresh, setFresh] = useState(true);
  const weight = text.weight === '' ? null : Number(text.weight);
  const reps = text.reps === '' ? null : Number(text.reps);

  const choose = (f: Field) => { setField(f); setFresh(true); };
  const press = (key: (typeof KEYS)[number]) => {
    setText((t) => {
      const now = fresh && key !== 'erase' ? '' : t[field];
      if (key === 'erase') return { ...t, [field]: now.slice(0, -1) };
      if (key === '.') return field === 'reps' || now.includes('.') ? t : { ...t, weight: `${now || '0'}.` };
      const next = (now === '0' ? '' : now) + key;
      const tooLong = field === 'reps' ? Number(next) > 200 : Number(next) > 2000 || /\.\d{3}/.test(next);
      return tooLong ? t : { ...t, [field]: next };
    });
    setFresh(false);
  };
  const step = (f: Field, by: 1 | -1) => {
    choose(f);
    setText((t) => (f === 'reps'
      ? { ...t, reps: String(Math.max(1, (reps ?? (by > 0 ? 0 : 2)) + by)) }
      : { ...t, weight: String(weight == null ? grid.min || grid.increment : stepFrom(weight, grid, by)) }));
  };
  const values = () => ({
    // An untouched number keeps its exact stored value, so nothing drifts in kilograms.
    weight: weight == null ? null : set.weight != null && weight === toDisplay(set.weight, units) ? set.weight : fromDisplay(weight, units),
    reps,
  });
  const run = (fn: () => Promise<void>) => fn().then(onClose, (e: Error) => toast(e.message));
  const log = () => {
    if (weight == null) return choose('weight');
    if (!reps) return choose('reps');
    void run(() => (set.at == null ? logSet(set.id, values()) : editSet(set.id, values())));
  };

  return (
    <Sheet title={`${exercise.name}, ${title(set).toLowerCase()}`} onClose={onClose}>
      <div className="stack">
        {(['weight', 'reps'] as const).map((f) => (
          <div key={f} className="stepper" data-active={field === f || undefined}>
            <button aria-label={`Less ${f}`} onClick={() => step(f, -1)}><Icon name="minus" /></button>
            <button className="stepper-value" aria-label={`Edit ${f}`} onClick={() => choose(f)}>
              <span className="num">{text[f] || '–'}</span>
              <span className="dim small">{f === 'reps' ? 'reps' : exercise.equipment === 'bodyweight' ? `${units} added` : exercise.equipment === 'dumbbell' ? `${units} per hand` : units}</span>
            </button>
            <button aria-label={`More ${f}`} onClick={() => step(f, 1)}><Icon name="plus" /></button>
          </div>
        ))}
        {exercise.equipment === 'barbell' && weight != null && <PlateBar weight={weight} settings={settings} increment={grid.increment} />}
        <div className="keypad" role="group" aria-label={`Number pad for ${field}`}>
          {KEYS.map((k) => (
            <button key={k} className="num" aria-label={k === 'erase' ? 'Erase' : k} disabled={k === '.' && field === 'reps'} onClick={() => press(k)}>
              {k === 'erase' ? <Icon name="erase" /> : k}
            </button>
          ))}
        </div>
        {offerWarmups && <button className="btn primary big wide" onClick={() => (weight == null ? choose('weight') : run(() => editSet(set.id, values())))}>Warm up first</button>}
        <button className={`btn big wide ${offerWarmups ? '' : 'primary'}`} onClick={log}>{set.at == null ? 'Log set' : 'Save set'}</button>
        <div className="row wrap" style={{ justifyContent: 'center', gap: 4 }}>
          {set.at == null && !offerWarmups && <button className="text-btn" onClick={() => run(() => editSet(set.id, values()))}>Save for later</button>}
          {live && set.at != null && <button className="text-btn" onClick={() => run(() => unlogSet(set.id))}>Mark as not done</button>}
          {live && set.type === 'working' && <button className="text-btn" onClick={() => run(() => toggleDrop(set.id))}>{hasDrops ? 'Remove drops' : 'Make it a drop set'}</button>}
          <button className="text-btn red" onClick={() => run(() => removeSet(set.id))}>Remove set</button>
        </div>
        {entry.amrap && <p className="dim small center">AMRAP: log as many reps as you got.</p>}
      </div>
    </Sheet>
  );
}
