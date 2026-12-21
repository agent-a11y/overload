import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Chart } from '../components/Chart';
import { Icon, NumberInput, toast, TopBar } from '../components/ui';
import { useSettings } from '../components/hooks';
import { deleteBodyweight, saveBodyweight } from '../db/bodyweight';
import { db } from '../db/db';
import { averageOn, weeklyRate } from '../engine/bodyweight';
import { formatDate, localDate } from '../lib/dates';
import { formatWeight, fromDisplay, round2, toDisplay } from '../lib/units';

export function BodyweightScreen() {
  const { units } = useSettings();
  const entries = useLiveQuery(() => db.bodyweight.orderBy('date').toArray());
  const [date, setDate] = useState(localDate());
  const points = useMemo(() => (entries ?? []).map((e) => ({ date: e.date, dot: toDisplay(e.weight, units), line: toDisplay(averageOn(entries!, e.date)!, units) })), [entries, units]);
  if (!entries) return null;
  const rate = weeklyRate(entries);
  const shown = rate == null ? null : round2(toDisplay(rate, units));
  const existing = entries.find((e) => e.date === date);

  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <h1>Bodyweight</h1>
      <div className="card pad stack">
        <div className="row">
          <NumberInput className="input num weigh-in" label={`Bodyweight in ${units}`} min={units === 'lb' ? 50 : 25} max={units === 'lb' ? 700 : 320}
            placeholder={entries.length ? toDisplay(entries.at(-1)!.weight, units).toFixed(1) : '0'} value={existing ? toDisplay(existing.weight, units) : null}
            onCommit={async (v) => { await saveBodyweight(date, fromDisplay(v, units)); toast(`${v} ${units} saved for ${formatDate(date)}`); }} />
          <span className="dim">{units}</span>
        </div>
        <label className="field"><span>Date</span><input className="input" type="date" max={localDate()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      </div>
      {points.length > 0 && (
        <>
          <Chart points={points} label="7-day average" dotLabel="weighed" format={(n) => `${n.toFixed(1)} ${units}`} />
          <p className="dim small legend"><i className="legend-line" />7-day average<i className="legend-dot" />Single weigh-in</p>
          <div className="card pad"><h3>{shown == null ? 'Weekly change needs two weeks of entries' : Math.abs(shown) < 0.05 ? 'Holding steady' : `${shown > 0 ? 'Up' : 'Down'} ${Math.abs(shown).toFixed(1)} ${units} a week`}</h3>
            {shown != null && <p className="dim small">This week’s average against last week’s</p>}</div>
          <section className="section">
            <header><h2>Entries</h2></header>
            <ul className="list">
              {[...entries].reverse().slice(0, 60).map((e) => (
                <li key={e.id} className="item"><span className="grow">{formatDate(e.date, 'day')}</span><span className="num plan-load">{formatWeight(e.weight, units)}</span>
                  <button className="icon-btn" aria-label={`Delete ${formatDate(e.date)}`} onClick={() => deleteBodyweight(e.id)}><Icon name="trash" /></button></li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
