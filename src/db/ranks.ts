import { liveQuery, type Subscription } from 'dexie';
import { computeRanks, liftFor, rankUps, REFERENCE, type Ranks, type RankSet, type RankUp } from '../engine/ranks';
import { localDate } from '../lib/dates';
import { db } from './db';
import { getSettings } from './setup';
import type { StoredRank } from './types';

/** Ranks from the log, or null until the standards are chosen. Can leave one session out to compare. */
export async function loadRanks(today = localDate(), without?: string): Promise<Ranks | null> {
  const settings = await getSettings();
  if (!settings.sex) return null;
  const lifts = new Map((await db.exercises.toArray()).flatMap((e) => { const lift = liftFor(e); return lift ? [[e.id, lift.id] as const] : []; }));
  const dates = new Map((await db.sessions.where('status').equals('done').toArray()).filter((s) => s.id !== without).map((s) => [s.id, s.date]));
  const sets: RankSet[] = (await db.sets.where('exerciseId').anyOf([...lifts.keys()]).toArray())
    .filter((s) => s.type === 'working' && s.at != null && s.reps != null && dates.has(s.sessionId))
    .map((s) => ({ liftId: lifts.get(s.exerciseId)!, sessionId: s.sessionId, date: dates.get(s.sessionId)!, weight: s.weight ?? 0, reps: s.reps! }));
  return computeRanks({
    sets, today,
    bodyweights: await db.bodyweight.toArray(),
    config: { sex: settings.sex, exponent: settings.bodyweightExponent, reference: settings.referenceBodyweight ?? REFERENCE[settings.sex] },
  });
}

const toStored = ({ lifts, overall }: Ranks): StoredRank[] => [
  ...lifts.map((l) => ({ id: l.lift.id, rating: l.rating, peak: l.peak, peakDate: l.peakDate, best: l.best })),
  ...(overall.peak != null ? [{ id: 'overall', rating: overall.rating, peak: overall.peak, peakDate: overall.peakDate, best: null }] : []),
];

async function store(ranks: Ranks | null): Promise<void> {
  await db.transaction('rw', db.ranks, async () => {
    await db.ranks.clear();
    if (ranks) await db.ranks.bulkAdd(toStored(ranks));
  });
}

export const refreshRanks = async (today?: string): Promise<void> => store(await loadRanks(today));

/** Keeps the stored ranks in step with the log, bodyweight and settings, and with the passing of days. */
export function keepRanksFresh(): () => void {
  let subscription: Subscription;
  let day = '';
  const start = () => {
    subscription?.unsubscribe();
    day = localDate();
    subscription = liveQuery(() => loadRanks()).subscribe({ next: (r) => void store(r), error: (e) => console.error('Ranks could not be updated', e) });
  };
  const onReturn = () => { if (document.visibilityState === 'visible' && localDate() !== day) start(); };
  start();
  document.addEventListener('visibilitychange', onReturn);
  return () => { subscription.unsubscribe(); document.removeEventListener('visibilitychange', onReturn); };
}

/** The tiers one finished workout moved, judged on the day it was done. */
export async function sessionRankUps(sessionId: string): Promise<RankUp[]> {
  const session = await db.sessions.get(sessionId);
  if (!session) return [];
  const [before, after] = [await loadRanks(session.date, sessionId), await loadRanks(session.date)];
  return before && after ? rankUps(before, after) : [];
}
