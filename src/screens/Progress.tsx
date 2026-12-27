import { useLiveQuery } from 'dexie-react-hooks';
import { Icon } from '../components/ui';
import { useExercises, useSettings } from '../components/hooks';
import { db } from '../db/db';
import { DEFAULT_BAND } from '../db/defaults';
import { recordSets, setsBetween } from '../db/stats';
import type { Muscle } from '../db/types';
import { averageOn, weeklyRate } from '../engine/bodyweight';
import { stepOf } from '../engine/ranks';
import { findRecords, recordFeed } from '../engine/records';
import { weeklyVolume } from '../engine/volume';
import { addDays, formatDate, localDate, weekStart } from '../lib/dates';
import { plural } from '../lib/format';
import { toDisplay } from '../lib/units';
import { href } from '../router';
import { BodyweightScreen } from './Bodyweight';
import { PhotosScreen } from './Photos';
import { describeRecord, RecordsScreen } from './Records';
import { RanksScreen } from './Ranks';
import { SessionsScreen } from './Sessions';
import { VolumeScreen } from './Volume';

export function ProgressScreen({ view }: { view: string }) {
  switch (view) {
    case 'ranks': return <RanksScreen />;
    case 'volume': return <VolumeScreen />;
    case 'records': return <RecordsScreen />;
    case 'bodyweight': return <BodyweightScreen />;
    case 'photos': return <PhotosScreen />;
    case 'workouts': return <SessionsScreen />;
    default: return <Hub />;
  }
}

function Hub() {
  const settings = useSettings();
  const exercises = useExercises();
  const data = useLiveQuery(async () => {
    const from = weekStart(localDate());
    const sets = await setsBetween(from, addDays(from, 6));
    const weights = await db.bodyweight.orderBy('date').toArray();
    const last = await db.sessions.where('status').equals('done').sortBy('startedAt').then((l) => l.at(-1));
    return {
      sets: sets.length, volume: [...weeklyVolume(sets)], weights,
      record: recordFeed(findRecords(await recordSets()))[0],
      workouts: await db.sessions.where('status').equals('done').count(), last,
      photos: await db.photos.count(),
      ranks: await db.ranks.toArray(),
    };
  });
  if (!data || !exercises) return null;
  const { units } = settings;
  const onTarget = data.volume.filter(([m, n]: [Muscle, number]) => { const b = settings.volume[m] ?? DEFAULT_BAND; return n >= b.min && n <= b.max; }).length;
  const latest = data.weights.at(-1);
  const rate = weeklyRate(data.weights);
  const average = latest && averageOn(data.weights, latest.date);
  const record = data.record && { ...describeRecord(data.record, exercises.get(data.record.set.exerciseId), units), name: exercises.get(data.record.set.exerciseId)?.name };

  const overall = data.ranks.find((r) => r.id === 'overall')?.rating;
  const ranked = data.ranks.filter((r) => r.kind === 'muscle' && r.rating != null).length;

  const rows: [string, string, string][] = [
    ['ranks', 'Strength ranks', overall != null ? `${stepOf(overall).label} overall, ${overall}` : ranked ? `${plural(ranked, 'muscle')} ranked` : 'Not ranked yet'],
    ['volume', 'Weekly sets', data.sets ? `${plural(data.sets, 'set')} this week, ${plural(onTarget, 'muscle')} on target` : 'Nothing logged this week yet'],
    ['records', 'Records', record ? `${record.name}: ${record.title}` : 'None yet'],
    ['bodyweight', 'Bodyweight', average ? `${toDisplay(average, units).toFixed(1)} ${units} average${rate == null ? '' : Math.abs(rate) < 0.05 ? ', holding steady' : `, ${rate > 0 ? 'up' : 'down'} ${toDisplay(Math.abs(rate), units).toFixed(1)} a week`}` : 'No entries yet'],
    ['photos', 'Progress photos', data.photos ? plural(data.photos, 'photo') : 'None yet'],
    ['workouts', 'Workouts', data.last ? `${data.workouts} logged, last on ${formatDate(data.last.date)}` : 'None yet'],
  ];
  return (
    <main className="screen">
      <h1>Progress</h1>
      <ul className="list">
        {rows.map(([path, title, detail]) => (
          <li key={path}><a className="item tall" href={href('progress', path)}><span className="grow"><h2>{title}</h2><span className="dim small block">{detail}</span></span><span className="chev"><Icon name="chevron" /></span></a></li>
        ))}
      </ul>
    </main>
  );
}
