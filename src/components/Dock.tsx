import { useEffect, useRef } from 'react';
import type { Exercise, RestTimer, SessionEntry, SetLog, Units } from '../db/types';
import { formatLoadUnit } from '../lib/format';
import { formatDuration } from '../lib/units';
import { playTone } from '../workout/audio';
import { restView } from '../workout/flow';
import { adjustRest, answerRir, clearRest } from '../workout/session';
import { useNow } from './hooks';

/** The rest countdown. Yellow only ever means rest. */
export function RestSlab({ timer, sessionId }: { timer: RestTimer; sessionId: string }) {
  const now = useNow(200);
  const { remaining, over, fraction } = restView(timer, now);
  const done = remaining === 0;
  const signalled = useRef<number | null>(null);

  useEffect(() => {
    if (!done || signalled.current === timer.endsAt) return;
    signalled.current = timer.endsAt;
    // Only sound at the moment it ends. If it ended while the app was away, the text says so instead.
    if (over <= 2 && document.visibilityState === 'visible') playTone();
  }, [done, over, timer.endsAt]);

  return (
    <div className="rest" data-done={done || undefined} data-testid="rest-timer">
      <i className="rest-fill" style={{ transform: `scaleX(${fraction})` }} />
      <button aria-label="15 seconds less" onClick={() => adjustRest(sessionId, -15)} disabled={done}>−15</button>
      <div className="rest-time" role="timer" aria-label="Rest">
        <strong className="num">{done ? 'Go' : formatDuration(remaining)}</strong>
        {done && <span>Rest ended {formatDuration(over)} ago</span>}
      </div>
      <button aria-label="15 seconds more" onClick={() => adjustRest(sessionId, 15)}>+15</button>
      <button className="rest-skip" onClick={() => clearRest(sessionId)}>{done ? 'Done' : 'Skip'}</button>
    </div>
  );
}

export function RirQuestion({ entry, name }: { entry: SessionEntry; name: string }) {
  return (
    <div className="rir" role="group" aria-label="Reps in reserve">
      <div className="row"><h3 className="grow">{name}: how many more reps could you have done?</h3>
        <button className="text-btn" onClick={() => answerRir(entry.id, null)}>Skip</button></div>
      <div className="rir-options">
        {[0, 1, 2, 3, 4].map((n) => <button key={n} className="num" onClick={() => answerRir(entry.id, n)}>{n === 4 ? '4+' : n}</button>)}
      </div>
    </div>
  );
}

export function NextUp({ set, entry, exercise, total, units, onLog, onEdit }: {
  set: SetLog; entry: SessionEntry; exercise: Exercise | undefined; total: number; units: Units; onLog: () => void; onEdit: () => void;
}) {
  const what = set.type === 'warmup' ? 'warm-up' : set.type === 'drop' ? 'drop, no rest' : `set ${set.setNumber} of ${total}`;
  const ready = set.weight != null && set.reps != null;
  return (
    <div className="next">
      <button className="grow next-text" onClick={onEdit} aria-label="Change the next set">
        <span className="dim small clip">{exercise?.name} · {what}</span>
        <span className="num next-load">{set.weight == null ? 'Pick a weight' : `${formatLoadUnit(set.weight, exercise, units)} × ${set.reps ?? (entry.amrap ? 'AMRAP' : '–')}`}</span>
      </button>
      <button className="btn primary big" onClick={onLog}>{ready ? 'Log set' : 'Enter'}</button>
    </div>
  );
}
