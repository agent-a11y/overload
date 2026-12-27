import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { BodyMap } from '../components/BodyMap';
import { RankPlate, StepBar } from '../components/RankPlate';
import { ShareButton } from '../components/ShareButton';
import { Icon, NumberInput, TopBar } from '../components/ui';
import { useExercises, useSettings } from '../components/hooks';
import { saveBodyweight } from '../db/bodyweight';
import { db } from '../db/db';
import { loadSeasons, rankConfig, refreshRanks, type Season } from '../db/ranks';
import { updateSettings } from '../db/setup';
import type { Exercise, Settings, StoredRank } from '../db/types';
import { bodyweightOn, groupName, groupOf, GROUPS, MUSCLES_NEEDED, nextStep, stepOf, TIERS, type MuscleGroup, type Ranks } from '../engine/ranks';
import { standardFor } from '../engine/standards';
import { formatDate, localDate } from '../lib/dates';
import { plural } from '../lib/format';
import { describeBest, describeMore } from '../lib/rankText';
import { drawRankCard } from '../lib/shareCard';
import { fromDisplay } from '../lib/units';
import { href } from '../router';

export const CREDIT = 'Uses data from the OpenPowerlifting project, openpowerlifting.org.';

export function RanksScreen() {
  const settings = useSettings();
  const exercises = useExercises();
  useEffect(() => { void refreshRanks(); }, []);
  const data = useLiveQuery(async () => ({ ranks: await db.ranks.toArray(), bodyweights: await db.bodyweight.toArray() }));
  const seasons = useLiveQuery(() => loadSeasons());
  const [open, setOpen] = useState<MuscleGroup | null>(null);
  const list = useRef<HTMLUListElement>(null);
  if (!data || !exercises) return null;
  const bodyweight = bodyweightOn(data.bodyweights, localDate());
  const config = rankConfig(settings);

  if (!config || (bodyweight == null && settings.bodyweightExponent > 0)) return <Setup settings={settings} chosen={config != null} />;

  const overall = data.ranks.find((r) => r.kind === 'overall');
  const muscles = new Map(GROUPS.map((g) => [g.id, data.ranks.find((r) => r.id === `muscle:${g.id}`)]));
  const lifts = data.ranks.filter((r) => r.kind === 'lift' && exercises.has(r.id)).sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || b.peak - a.peak);
  const placed = GROUPS.filter((g) => muscles.get(g.id)?.rating != null);
  const unplaced = GROUPS.filter((g) => !muscles.get(g.id));
  const next = overall?.rating != null ? nextStep(overall.rating) : null;
  const show = (group: MuscleGroup) => {
    setOpen(group);
    requestAnimationFrame(() => list.current?.querySelector(`[data-muscle="${group}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };

  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <section className="overall">
        <RankPlate rating={overall?.rating} size={200} />
        {overall?.rating != null ? (
          <>
            <div className="stack tight center">
              <h1>{stepOf(overall.rating).label} overall</h1>
              <p className="dim">{next ? `${next.from - overall.rating} points to ${next.label}` : 'The very top'} · peak {overall.peak}</p>
            </div>
            <StepBar rating={overall.rating} label="Progress to the next overall rank" />
          </>
        ) : (
          <div className="stack tight center">
            <h1>No overall rank yet</h1>
            <p className="dim">It averages your muscles and needs {MUSCLES_NEEDED} of them. You have {placed.length}.</p>
            {overall && <p className="dim small">Peak {overall.peak}, {stepOf(overall.peak).label}</p>}
          </div>
        )}
      </section>

      <BodyMap ratings={new Map(GROUPS.map((g) => [g.id, muscles.get(g.id)?.rating ?? null]))} selected={open} onSelect={show} />

      {lifts.length ? (
        <ul className="stack tight" ref={list}>
          {GROUPS.filter((g) => muscles.get(g.id)).sort((a, b) => (muscles.get(b.id)!.rating ?? -1) - (muscles.get(a.id)!.rating ?? -1)).map((g) => (
            <MuscleCard key={g.id} group={g.id} rank={muscles.get(g.id)!} lifts={lifts.filter((l) => groupOf(exercises.get(l.id)!.primary) === g.id)}
              exercises={exercises} settings={settings} bodyweight={bodyweight} open={open === g.id} onToggle={(on) => setOpen((now) => (on ? g.id : now === g.id ? null : now))} />
          ))}
        </ul>
      ) : <p className="empty card">Finish a workout and your muscles show up here. Almost every exercise counts.</p>}
      {lifts.length > 0 && unplaced.length > 0 && <p className="dim small">Not ranked yet: {unplaced.map((g) => g.name.toLowerCase()).join(', ')}. An exercise ranks its main muscle.</p>}

      {seasons && seasons.length > 0 && (
        <section className="section">
          <header><h2>Seasons</h2></header>
          <ul className="list">{seasons.map((s) => <SeasonRow key={s.id} season={s} />)}</ul>
          <p className="dim small">Each run through a program is a season. Your ranks carry on from one to the next.</p>
        </section>
      )}

      {placed.length > 0 && (
        <ShareButton className="btn primary big" build={() => drawRankCard({ overall: overall?.rating ?? null, rows: placed.map((g) => ({ name: g.name, rating: muscles.get(g.id)!.rating! })), credit: CREDIT, date: formatDate(localDate(), 'long') })}>
          <Icon name="share" />Share my ranks</ShareButton>
      )}
      <div className="stack tight dim small">
        <p>A lift ranks on your best set of the last 8 weeks. Reps past 10 count half, and 20 is the most that counts. A muscle takes your two best lifts. Ranks go down as well as up. Your peak stays.</p>
        <p>{TIERS.map((t) => `${t.tier} ${t.from ? `${t.from}+` : 'under 500'}`).join(', ')}. Each has three steps, III up to I.</p>
        <p>Bench press, squat and deadlift are measured against drug-tested competition lifters. Gold III starts at the lower tenth, Platinum III in the middle and Diamond III at the top tenth. Everything else is an estimate. If a machine feels off, edit the exercise and move its Gold mark.</p>
        <p>{CREDIT}</p>
      </div>
      <a className="btn" href={href('settings')}>Rank settings</a>
    </main>
  );
}

function Setup({ settings, chosen }: { settings: Settings; chosen: boolean }) {
  const { units } = settings;
  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <div className="stack"><h1>Strength ranks</h1><p className="dim">Every muscle you train gets a rank from Iron III to Diamond I, measured against other lifters and adjusted for your bodyweight.</p></div>
      {!chosen ? (
        <div className="card pad stack">
          <div><h2>Which standards should it use?</h2><p className="dim small">You can change this in Settings.</p></div>
          <div className="row">
            <button className="btn grow" onClick={() => updateSettings({ sex: 'men' })}>Men’s</button>
            <button className="btn grow" onClick={() => updateSettings({ sex: 'women' })}>Women’s</button>
          </div>
        </div>
      ) : (
        <div className="card pad stack">
          <div><h2>What do you weigh?</h2><p className="dim small">Ratings are adjusted for bodyweight. This goes in your bodyweight log.</p></div>
          <div className="row"><NumberInput className="input num weigh-in" label={`Bodyweight in ${units}`} placeholder="0" min={units === 'lb' ? 50 : 25} max={units === 'lb' ? 700 : 320} value={null}
            onCommit={(v) => saveBodyweight(localDate(), fromDisplay(v, units))} /><span className="dim">{units}</span></div>
        </div>
      )}
    </main>
  );
}

function MuscleCard({ group, rank, lifts, exercises, settings, bodyweight, open, onToggle }: {
  group: MuscleGroup; rank: StoredRank; lifts: StoredRank[]; exercises: Map<string, Exercise>; settings: Settings; bodyweight: number | null; open: boolean; onToggle: (open: boolean) => void;
}) {
  const next = rank.rating != null ? nextStep(rank.rating) : null;
  return (
    <li data-muscle={group}>
      <details className="card fold muscle" open={open} onToggle={(e) => { if (e.currentTarget.open !== open) onToggle(e.currentTarget.open); }}>
        <summary aria-label={`${groupName(group)}, ${rank.rating != null ? stepOf(rank.rating).label : 'no rank right now'}`}>
          <RankPlate rating={rank.rating} size={48} />
          <span className="grow">
            <span className="row"><h2 className="grow">{groupName(group)}</h2><span className="num rank-rating">{rank.rating ?? '–'}</span></span>
            <span className="dim small block">{rank.rating != null ? stepOf(rank.rating).label : 'Nothing in the last 8 weeks'}{next && ` · ${next.from - rank.rating!} to ${next.label}`}{rank.peak !== rank.rating && ` · peak ${rank.peak}`}</span>
            {rank.rating != null && <StepBar rating={rank.rating} label={`${groupName(group)} progress`} />}
          </span>
        </summary>
        <ul className="fold-body">
          {lifts.map((l) => <LiftRow key={l.id} rank={l} exercise={exercises.get(l.id)!} counts={rank.lifts.includes(l.id)} settings={settings} bodyweight={bodyweight} />)}
        </ul>
      </details>
    </li>
  );
}

function LiftRow({ rank, exercise, counts, settings, bodyweight }: { rank: StoredRank; exercise: Exercise; counts: boolean; settings: Settings; bodyweight: number | null }) {
  const config = rankConfig(settings)!;
  const standard = standardFor(exercise, config.sex);
  const { rating, best } = rank;
  const more = rating != null && best && standard && describeMore(rating, best, standard, { equipment: exercise.equipment, units: settings.units, bodyweight, config });
  return (
    <li><a className="rank-lift" href={href('exercise', exercise.id)} aria-label={exercise.name}>
      <RankPlate rating={rating} size={36} />
      <span className="grow">
        <span className="row"><h3 className="grow">{exercise.name}</h3>{counts && <span className="tag">Counts</span>}<span className="num rank-number">{rating ?? '–'}</span></span>
        <span className="small block">{rating == null ? `Peak ${rank.peak}, ${stepOf(rank.peak).label}, ${formatDate(rank.peakDate)}` : more ?? 'The very top'}</span>
        {best && standard && <span className="dim small block">{describeBest(best, standard, settings.units)}{standard.like && `. Ranked like ${standard.like}`}</span>}
      </span>
    </a></li>
  );
}

const ratingOf = (r: Ranks, g: MuscleGroup) => r.muscles.find((m) => m.group === g)?.rating ?? null;

function SeasonRow({ season }: { season: Season }) {
  const { start, end } = season;
  const climbs = GROUPS.flatMap((g) => {
    const [a, b] = [ratingOf(start, g.id), ratingOf(end, g.id)];
    return a != null && b != null && b > a ? [{ name: g.name, by: b - a }] : [];
  }).sort((a, b) => b.by - a.by).slice(0, 3);
  return (
    <li className="item season">
      <RankPlate rating={end.overall.rating} size={48} />
      <span className="grow">
        <h3>{season.name}</h3>
        <span className="dim small block">Season {season.number} · {formatDate(season.from)} to {season.current ? 'now' : formatDate(season.to)} · {plural(season.workouts, 'workout')}</span>
        <span className="small block">{end.overall.rating == null ? 'No overall rank' : start.overall.rating == null ? `${season.current ? 'Now' : 'Ended'} ${stepOf(end.overall.rating).label}, ${end.overall.rating}` : `${stepOf(start.overall.rating).label} to ${stepOf(end.overall.rating).label}, ${end.overall.rating >= start.overall.rating ? 'up' : 'down'} ${Math.abs(end.overall.rating - start.overall.rating)}`}</span>
        {climbs.length > 0 && <span className="dim small block">Most gained: {climbs.map((c) => `${c.name.toLowerCase()} +${c.by}`).join(', ')}</span>}
      </span>
      {season.current && <span className="tag">Now</span>}
    </li>
  );
}
