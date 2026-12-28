import type { Session } from '../src/db/types';

/** A finished workout with nothing in it, for tests that only care about a few fields. */
export const aSession = (more: Partial<Session> & Pick<Session, 'id' | 'date'>): Session => ({
  programId: null, programName: '', dayId: null, dayLabel: '', week: 1, startedAt: 0, endedAt: null,
  status: 'done', lowEnergy: false, deload: false, timer: null, ...more,
});
