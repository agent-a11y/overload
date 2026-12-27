import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { Program, ProgramDay } from '../db/types';
import { splitDayLabel } from '../engine/program';
import { formatLoadUnit, formatRange } from '../lib/format';
import { href, replace } from '../router';
import { unlockAudio } from '../workout/audio';
import { blocks } from '../workout/flow';
import { activeSession, previewDay, startSession } from '../workout/session';
import { useSettings } from './hooks';
import { toast, Toggle } from './ui';

/** A planned day with its recommended weights and the Start button. */
export function DayStart({ program, day, week, done }: { program: Program; day: ProgramDay; week: number; done?: boolean }) {
  const settings = useSettings();
  const [lowEnergy, setLowEnergy] = useState(false);
  const deload = program.deloadWeeks.includes(week);
  const preview = useLiveQuery(() => previewDay(day.id, { deload, lowEnergy }), [day.id, deload, lowEnergy, settings]);
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e])));
  const open = useLiveQuery(async () => (await activeSession()) ?? null);
  const { kicker, title } = splitDayLabel(day.label);

  const start = async () => {
    unlockAudio();
    try {
      await startSession({ dayId: day.id, week, lowEnergy });
      replace('workout');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      <div className="stack tight">
        <p className="dim">{[kicker, `Week ${week}${program.weeks ? ` of ${program.weeks}` : ''}`].filter(Boolean).join(' · ')}</p>
        <h1>{title}</h1>
        {(deload || done) && <div className="row">{deload && <span className="tag blue">Deload week</span>}{done && <span className="tag green">Already done this week</span>}</div>}
      </div>
      {!open && (
        <div className="low-energy" data-on={lowEnergy || undefined}>
          <span className="grow"><h3>Low energy today</h3>
            <span className="dim small">{lowEnergy ? 'Half the sets, no optional exercises. It will not affect your progression.' : 'Do about half, at the same weights'}</span></span>
          <Toggle tone="blue" label="Low energy today" checked={lowEnergy} onChange={setLowEnergy} />
        </div>
      )}
      {preview && exercises && (
        <ul className="list plan">
          {blocks(preview.map((p) => p.entry)).map((block) => (
            <li key={block[0]!.id} className={block.length > 1 ? 'plan-block superset-mini' : 'plan-block'}>
              {block.map((e) => {
                const exercise = exercises.get(e.exerciseId);
                return (
                  <div key={e.id} className="plan-line">
                    <span className="grow"><h3>{exercise?.name}</h3>
                      <span className="dim small">{e.plannedSets} × {formatRange(e)}</span></span>
                    <span className="num plan-load">{e.rec.weight == null ? <span className="dim small">Pick a weight</span> : formatLoadUnit(e.rec.weight, exercise, settings.units)}</span>
                  </div>
                );
              })}
            </li>
          ))}
        </ul>
      )}
      <a className="btn wide" href={href('edit-day', day.id)}>Edit this workout</a>
      <div className="dock-bar">
        {open
          ? <button className="btn primary big wide" onClick={() => { unlockAudio(); replace('workout'); }}>Resume your open workout</button>
          : <button className="btn primary big wide" onClick={start}>Start workout</button>}
      </div>
    </>
  );
}
