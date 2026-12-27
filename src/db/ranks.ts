import { liveQuery, type Subscription } from 'dexie';
import { followingWeek, weekProgress } from '../engine/program';
import { computeRanks, groupOf, rankUps, REFERENCE, type RankConfig, type RankLift, type Ranks, type RankSet, type RankUp } from '../engine/ranks';
import { standardFor } from '../engine/standards';
import { addDays, localDate } from '../lib/dates';
import { db } from './db';
import { getSettings } from './setup';
import type { Session, Settings, StoredRank } from './types';

/** How to rate, from the settings. Null until the standards are chosen. */
export function rankConfig(settings: Settings): RankConfig | null {
  return settings.sex && { sex: settings.sex, exponent: settings.bodyweightExponent, reference: settings.referenceBodyweight ?? REFERENCE[settings.sex] };
}

/** Everything ranks are worked out from, read once. Null until the standards are chosen. */
async function readLog() {
  const config = rankConfig(await getSettings());
  if (!config) return null;
  const lifts: RankLift[] = (await db.exercises.toArray()).flatMap((e) => {
    const standard = standardFor(e, config.sex);
    return standard ? [{ id: e.id, group: groupOf(e.primary), standard }] : [];
  });
  const sessions = await db.sessions.where('status').equals('done').toArray();
  const dates = new Map(sessions.map((s) => [s.id, s.date]));
  const sets: (RankSet & { sessionId: string })[] = (await db.sets.toArray())
    .filter((s) => s.type === 'working' && s.at != null && s.reps != null && dates.has(s.sessionId))
    .map((s) => ({ liftId: s.exerciseId, sessionId: s.sessionId, date: dates.get(s.sessionId)!, weight: s.weight ?? 0, reps: s.reps! }));
  return { config, lifts, sessions, sets, bodyweights: await db.bodyweight.toArray() };
}

export async function loadRanks(today = localDate()): Promise<Ranks | null> {
  const log = await readLog();
  return log && computeRanks({ ...log, today });
}

const toStored = ({ lifts, muscles, overall }: Ranks): StoredRank[] => [
  ...lifts.map((l) => ({ id: l.id, kind: 'lift' as const, rating: l.rating, peak: l.peak, peakDate: l.peakDate, best: l.best, lifts: [] })),
  ...muscles.map((m) => ({ id: `muscle:${m.group}`, kind: 'muscle' as const, rating: m.rating, peak: m.peak, peakDate: m.peakDate, best: null, lifts: m.lifts })),
  ...(overall.peak != null ? [{ id: 'overall', kind: 'overall' as const, rating: overall.rating, peak: overall.peak, peakDate: overall.peakDate, best: null, lifts: [] }] : []),
];

async function store(ranks: Ranks | null): Promise<void> {
  await db.transaction('rw', db.ranks, async () => {
    await db.ranks.clear();
    if (ranks) await db.ranks.bulkAdd(toStored(ranks));
  });
}

export const refreshRanks = async (today?: string): Promise<void> => store(await loadRanks(today));

/** What ranks depend on besides sets, as text to compare. */
async function inputs(): Promise<string> {
  const config = rankConfig(await getSettings());
  return JSON.stringify([
    config, (await db.exercises.toArray()).map((e) => [e.id, e.key, e.aliases, e.primary, e.equipment, e.steady, e.rankScale]),
    await db.bodyweight.toArray(), await db.sessions.where('status').equals('done').primaryKeys(),
  ]);
}

/**
 * Keeps the stored ranks in step with the log, bodyweight, exercises and settings, and with the passing
 * of days. While a workout is open it does not watch sets: those do not count yet, and reading years of
 * them after each one would make logging feel slow.
 */
export function keepRanksFresh(): () => void {
  let subscription: Subscription;
  let day = '';
  let last = '';
  const start = () => {
    subscription?.unsubscribe();
    day = localDate();
    last = '';
    subscription = liveQuery(async () => {
      const now = await inputs();
      const open = await db.sessions.where('status').equals('active').count();
      return { now, ranks: open ? undefined : await loadRanks() };
    }).subscribe({
      next: ({ now, ranks }) => {
        // Opening a workout changes nothing by itself.
        if (ranks !== undefined) void store(ranks);
        else if (now !== last) void refreshRanks();
        last = now;
      },
      error: (e) => console.error('Ranks could not be updated', e),
    });
  };
  const onReturn = () => { if (document.visibilityState === 'visible' && localDate() !== day) start(); };
  start();
  document.addEventListener('visibilitychange', onReturn);
  return () => { subscription.unsubscribe(); document.removeEventListener('visibilitychange', onReturn); };
}

/** The steps one finished workout climbed, judged on the day it was done. */
export async function sessionRankUps(sessionId: string): Promise<RankUp[]> {
  const log = await readLog();
  const today = log?.sessions.find((s) => s.id === sessionId)?.date;
  if (!log || !today) return [];
  return rankUps(computeRanks({ ...log, today, sets: log.sets.filter((s) => s.sessionId !== sessionId) }), computeRanks({ ...log, today }));
}

/** One run through a program. */
export interface Season {
  id: string;
  /** Counts up from 1, oldest first. */
  number: number;
  name: string;
  from: string;
  /** The day of its last workout. */
  to: string;
  workouts: number;
  /** The program you are on now, until its last workout. */
  current: boolean;
  /** The day before it began. */
  start: Ranks;
  /** Today for the current season, otherwise its last day. */
  end: Ranks;
}
/** Fewer workouts than this was trying a program out, not a season. */
const SEASON_WORKOUTS = 3;

/** Worked out from the log each time, so all seasons are measured the same way. Newest first. */
export async function loadSeasons(today = localDate(), limit = 6): Promise<Season[]> {
  const log = await readLog();
  if (!log) return [];
  const programs = new Map((await db.programs.toArray()).map((p) => [p.id, p]));
  const runs = new Map<string, Session[]>();
  for (const s of log.sessions.sort((a, b) => a.startedAt - b.startedAt)) {
    if (!s.programId) continue;
    const id = `${s.programId}:${s.run ?? 0}`;
    (runs.get(id) ?? runs.set(id, []).get(id)!).push(s);
  }
  const active = [...programs.values()].find((p) => p.active);
  const days = active ? await db.programDays.where({ programId: active.id }).toArray() : [];
  const finished = active && days.length > 0 && !weekProgress(active, days, log.sessions, active.currentWeek).next && followingWeek(active, days) == null;
  const now = active && !finished ? `${active.id}:${active.runStartedAt}` : null;
  return [...runs]
    .filter(([id, list]) => id === now || list.length >= SEASON_WORKOUTS)
    .map(([id, list], i) => ({ id, number: i + 1, name: list.at(-1)!.programName, from: list[0]!.date, to: list.at(-1)!.date, workouts: list.length, current: id === now }))
    .reverse().slice(0, limit)
    .map((s) => ({ ...s, start: computeRanks({ ...log, today: addDays(s.from, -1) }), end: computeRanks({ ...log, today: s.current ? today : s.to }) }));
}
