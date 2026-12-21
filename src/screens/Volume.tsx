import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { titleCase } from '../components/ExerciseForm';
import { Icon, TopBar } from '../components/ui';
import { useSettings } from '../components/hooks';
import { DEFAULT_BAND } from '../db/defaults';
import { setsBetween } from '../db/stats';
import { MUSCLES } from '../db/types';
import { bandState, weeklyVolume } from '../engine/volume';
import { addDays, formatDate, localDate, weekStart } from '../lib/dates';
import { href } from '../router';

export function VolumeScreen() {
  const settings = useSettings();
  const thisWeek = weekStart(localDate());
  const [from, setFrom] = useState(thisWeek);
  const to = addDays(from, 6);
  const volume = useLiveQuery(async () => weeklyVolume(await setsBetween(from, to)), [from]);
  if (!volume) return null;

  const rows = MUSCLES.map((m) => ({ m, count: volume.get(m) ?? 0, band: settings.volume[m] ?? DEFAULT_BAND }));
  const trained = rows.filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
  const resting = rows.filter((r) => r.count === 0 && r.band.min > 0);
  // One scale for every row, so bars can be compared with each other.
  const max = Math.max(24, ...rows.map((r) => Math.max(r.count, r.band.max) * 1.1));

  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <h1>Weekly sets</h1>
      <div className="row">
        <button className="icon-btn" aria-label="Previous week" onClick={() => setFrom(addDays(from, -7))}><Icon name="back" /></button>
        <h3 className="grow center">{from === thisWeek ? 'This week' : `${formatDate(from)} to ${formatDate(to)}`}</h3>
        <button className="icon-btn" aria-label="Next week" disabled={from === thisWeek} style={{ opacity: from === thisWeek ? 0.25 : 1 }} onClick={() => setFrom(addDays(from, 7))}><Icon name="chevron" /></button>
      </div>
      {trained.length ? (
        <ul className="card pad volume">
          {trained.map(({ m, count, band }) => {
            const { state, text } = bandState(count, band);
            return (
              <li key={m}>
                <div className="row"><h3 className="grow">{titleCase(m)}</h3><span className="small dim">{text}</span><span className="num volume-count">{count}</span></div>
                <div className="volume-track" role="img" aria-label={`${count} sets, target ${band.min} to ${band.max}`}>
                  <i className="volume-band" style={{ left: `${(band.min / max) * 100}%`, width: `${((band.max - band.min) / max) * 100}%` }} />
                  <i className="volume-bar" data-state={state} style={{ width: `${(count / max) * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="empty card">No sets logged {from === thisWeek ? 'this week yet' : 'that week'}.</p>}
      <p className="dim small">The outlined zone is your target. A main muscle counts one set and a helping muscle half. Warm-ups and drops do not count.</p>
      {trained.length > 0 && resting.length > 0 && <p className="dim small">Not trained: {resting.map((r) => r.m).join(', ')}.</p>}
      <a className="btn" href={href('settings')}>Change targets in Settings</a>
    </main>
  );
}
