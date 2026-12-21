import Dexie, { type EntityTable } from 'dexie';
import type {
  BodyweightEntry, Exercise, Photo, PlannedExercise, Program, ProgramDay,
  Session, SessionEntry, SetLog, Settings, StoredRank,
} from './types';

export class OverloadDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  programs!: EntityTable<Program, 'id'>;
  programDays!: EntityTable<ProgramDay, 'id'>;
  plannedExercises!: EntityTable<PlannedExercise, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  entries!: EntityTable<SessionEntry, 'id'>;
  sets!: EntityTable<SetLog, 'id'>;
  bodyweight!: EntityTable<BodyweightEntry, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  ranks!: EntityTable<StoredRank, 'id'>;

  constructor(name = 'overload') {
    super(name);
    this.version(1).stores({
      exercises: 'id, &key, name, primary',
      programs: 'id, active',
      programDays: 'id, programId, [programId+week]',
      plannedExercises: 'id, programId, dayId, exerciseId',
      sessions: 'id, status, date, programId, [programId+week]',
      entries: 'id, sessionId, exerciseId',
      sets: 'id, sessionId, entryId, exerciseId',
      bodyweight: 'id, &date',
      photos: 'id, date',
      settings: 'id',
      ranks: 'id',
    });
  }
}

export const db = new OverloadDB();
