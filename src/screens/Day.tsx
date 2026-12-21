import { useLiveQuery } from 'dexie-react-hooks';
import { DayStart } from '../components/DayStart';
import { TopBar } from '../components/ui';
import { db } from '../db/db';
import { weekProgress } from '../engine/program';

export function DayScreen({ dayId, week }: { dayId: string; week: number }) {
  const data = useLiveQuery(async () => {
    const day = await db.programDays.get(dayId);
    const program = day && (await db.programs.get(day.programId));
    if (!day || !program) return null;
    const days = await db.programDays.where({ programId: program.id }).toArray();
    const sessions = await db.sessions.where({ programId: program.id }).toArray();
    return { day, program, done: weekProgress(program, days, sessions, week).days.some((d) => d.day.id === dayId && d.done) };
  }, [dayId, week]);
  if (data === undefined) return null;
  return (
    <main className="screen">
      <TopBar fallback="program" />
      {data ? <DayStart {...data} week={week} /> : <h1>That day is no longer in the program</h1>}
    </main>
  );
}
