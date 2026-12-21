import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { RankPlate } from '../components/RankPlate';
import { ShareButton } from '../components/ShareButton';
import { Icon, NumberInput, TopBar } from '../components/ui';
import { useSettings } from '../components/hooks';
import { saveBodyweight } from '../db/bodyweight';
import { db } from '../db/db';
import { refreshRanks } from '../db/ranks';
import { updateSettings } from '../db/setup';
import type { Settings, StoredRank } from '../db/types';
import { bodyweightOn, GROUPS, LIFTS, nextTier, poundsToNext, REFERENCE, tierOf, TIERS, type Lift } from '../engine/ranks';
import { formatDate, localDate } from '../lib/dates';
import { drawRankCard } from '../lib/shareCard';
import { fromDisplay, toDisplay } from '../lib/units';
import { href } from '../router';

export const CREDIT = 'Standards adapted from Strength Level community data.';

export function RanksScreen() {
  const settings = useSettings();
  useEffect(() => { void refreshRanks(); }, []);
  const data = useLiveQuery(async () => ({
    ranks: new Map((await db.ranks.toArray()).map((r) => [r.id, r])),
    bodyweights: await db.bodyweight.toArray(),
  }));
  if (!data) return null;
  const { ranks, bodyweights } = data;
  const { sex, units } = settings;
  const bodyweight = bodyweightOn(bodyweights, localDate());
  const overall = ranks.get('overall');
  const lifts = LIFTS.flatMap((lift) => { const rank = ranks.get(lift.id); return rank ? [{ lift, rank }] : []; })
    .sort((a, b) => (b.rank.rating ?? -1) - (a.rank.rating ?? -1) || b.rank.peak - a.rank.peak);
  const current = lifts.filter((l) => l.rank.rating != null);
  const groups = new Set(current.map((l) => l.lift.group).filter(Boolean));
  const missing = GROUPS.filter((g) => !groups.has(g));
  const next = overall?.rating != null ? nextTier(overall.rating) : null;

  if (!sex || (bodyweight == null && settings.bodyweightExponent > 0)) {
    return (
      <main className="screen">
        <TopBar fallback="progress" />
        <div className="stack"><h1>Strength ranks</h1><p className="dim">Each lift is rated from Iron to Diamond against published strength standards, adjusted for your bodyweight.</p></div>
        {!sex ? (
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

  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <section className="overall">
        <RankPlate tier={overall?.rating != null ? tierOf(overall.rating) : null} rating={overall?.rating} size={232} />
        {overall?.rating != null ? (
          <div className="stack tight center">
            <h1>{tierOf(overall.rating)} overall</h1>
            <p className="dim">{next ? `${next.at - overall.rating} points to ${next.tier}` : 'The top tier'} · peak {overall.peak}</p>
            {missing.length > 0 && <p className="dim small">Not counted yet: {missing.join(', ')}</p>}
          </div>
        ) : (
          <div className="stack tight center">
            <h1>No overall rank yet</h1>
            <p className="dim">It averages your best lift in each group and needs three groups. {groups.size ? `You have ${groups.size}.` : ''} Still open: {missing.join(', ')}.</p>
            {overall && <p className="dim small">Peak {overall.peak}, {tierOf(overall.peak)}</p>}
          </div>
        )}
      </section>

      {lifts.length ? (
        <ul className="stack">{lifts.map(({ lift, rank }) => <LiftCard key={lift.id} lift={lift} rank={rank} settings={settings} bodyweight={bodyweight} />)}</ul>
      ) : <p className="empty card">Log a working set of 10 reps or fewer on a ranked lift, such as bench press, squat, deadlift or row.</p>}

      {current.length > 0 && (
        <ShareButton className="btn primary big" build={() => drawRankCard({ overall: overall?.rating ?? null, lifts: current.map((l) => ({ name: l.lift.name, rating: l.rank.rating! })), credit: CREDIT, date: formatDate(localDate(), 'long') })}>
          <Icon name="share" />Share my ranks</ShareButton>
      )}
      <div className="stack tight dim small">
        <p>Ratings use your best estimated 1RM from the last 8 weeks, from working sets of 10 reps or fewer. They go down as well as up. Your peak stays.</p>
        <p>{TIERS.map((t) => `${t.tier} ${t.from ? `${t.from}+` : 'under 500'}`).join(', ')}.</p>
        <p>{CREDIT}</p>
      </div>
      <a className="btn" href={href('settings')}>Rank settings</a>
    </main>
  );
}

function LiftCard({ lift, rank, settings, bodyweight }: { lift: Lift; rank: StoredRank; settings: Settings; bodyweight: number | null }) {
  const { units, sex } = settings;
  const { rating, best } = rank;
  const tier = rating == null ? null : tierOf(rating);
  const next = rating == null ? null : nextTier(rating);
  const more = rating == null || !best ? null : poundsToNext({
    e1rm: best.e1rm, rating, bodyweight, standards: lift[sex!]!,
    config: { exponent: settings.bodyweightExponent, reference: settings.referenceBodyweight ?? REFERENCE[sex!] },
  });
  const floor = tier ? TIERS.find((t) => t.tier === tier)!.from : 0;
  const share = next && rating != null ? ((rating - floor) / (next.at - floor)) * 100 : 100;
  const added = lift.addBodyweight && best ? (best.weight ? `bodyweight + ${toDisplay(best.weight, units)}` : 'bodyweight') : best && `${toDisplay(best.weight, units)} ${units}${lift.perDumbbell ? ' each' : ''}`;

  return (
    <li className="card pad rank-card" aria-label={lift.name}>
      <RankPlate tier={tier} size={56} />
      <div className="grow">
        <div className="row"><h2 className="grow">{lift.name}</h2><span className="num rank-rating">{rating ?? '–'}</span></div>
        <p className="dim small">{tier ?? 'No sets in the last 8 weeks'} · peak {rank.peak}{rank.peak !== rating && ` ${tierOf(rank.peak)}, ${formatDate(rank.peakDate)}`}</p>
        {rating != null && (
          <>
            <div className="bar rank-bar"><i style={{ width: `${share}%` }} /></div>
            <p>{next && more != null ? <><strong>{Math.max(1, Math.ceil(toDisplay(more, units)))} {units}</strong> more{lift.perDumbbell && ' per dumbbell'} for {next.tier}</> : 'Top tier'}</p>
            <p className="dim small">Estimated 1RM {Math.round(toDisplay(best!.e1rm, units))} {units}{lift.addBodyweight && ' with bodyweight'}, from {added} × {best!.reps} on {formatDate(best!.date)}</p>
          </>
        )}
      </div>
    </li>
  );
}
