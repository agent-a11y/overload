import { useLiveQuery } from 'dexie-react-hooks';
import { BackupButton } from '../components/BackupSection';
import { DayStart } from '../components/DayStart';
import { backupDue } from '../db/backup';
import { db } from '../db/db';
import { getSettings } from '../db/setup';
import { restartProgram } from '../db/programs';
import type { Session } from '../db/types';
import { followingWeek, weekProgress } from '../engine/program';
import { useNow } from '../components/hooks';
import { plural } from '../lib/format';
import { formatDuration } from '../lib/units';
import { href, replace } from '../router';
import { unlockAudio } from '../workout/audio';
import { activeSession } from '../workout/session';

export function TodayScreen() {
  const data = useLiveQuery(async () => {
    const program = await db.programs.where('active').equals(1).first();
    const open = (await activeSession()) ?? null;
    const settings = await getSettings();
    const first = await db.sessions.where('status').equals('done').sortBy('startedAt').then((l) => l[0]?.startedAt ?? null);
    const remind = backupDue(settings, first, Date.now()) ? { ever: settings.lastBackupAt != null, days: Math.floor((Date.now() - (settings.lastBackupAt ?? first ?? 0)) / 86_400_000) } : null;
    const logged = open ? await db.sets.where({ sessionId: open.id }).filter((s) => s.at != null).count() : 0;
    if (!program) return { program: null, open, logged, remind };
    const days = await db.programDays.where({ programId: program.id }).toArray();
    const sessions = await db.sessions.where({ programId: program.id }).toArray();
    return { program, open, logged, remind, week: weekProgress(program, days, sessions, program.currentWeek), following: followingWeek(program, days) };
  });
  if (!data) return null;
  const { program, open, logged, remind } = data;

  return (
    <main className="screen">
      <p className="dim today-date">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      {remind && !open && (
        <div className="notice">
          <span className="grow"><h3>Time for a backup</h3><span className="dim small">{remind.ever ? `The last one was ${remind.days} days ago.` : `You have ${remind.days} days of training with no copy.`}</span></span>
          <BackupButton className="btn">Back up</BackupButton>
        </div>
      )}
      {open ? <OpenWorkout session={open} logged={logged} />
        : !program ? (
          <>
            <div className="stack"><h1>Bring your program in</h1><p className="dim">Import a spreadsheet and today’s workout shows up here, with a weight and rep target for every set.</p></div>
            <a className="btn primary big" href={href('import')}>Import a program</a>
            <a className="btn" href={href('new')}>Create one here</a>
          </>
        ) : data.week.next ? <DayStart key={data.week.next.id + program.currentWeek} program={program} day={data.week.next} week={program.currentWeek} />
        : data.following ? (
          <>
            <div className="stack"><h1>Week {program.currentWeek} is done</h1><p className="dim">{data.week.done ? `All ${data.week.done} workouts are logged.` : 'There is nothing planned this week.'}</p></div>
            <button className="btn primary big" onClick={() => db.programs.update(program.id, { currentWeek: data.following! })}>Go to week {data.following}</button>
          </>
        ) : (
          <>
            <div className="stack"><h1>{program.name} is finished</h1><p className="dim">Every workout in the program is done. Run it again with the weights you ended on, or bring in the next one.</p></div>
            <button className="btn primary big" onClick={() => restartProgram(program.id)}>Run it again</button>
            <a className="btn" href={href('import')}>Import a new program</a>
          </>
        )}
    </main>
  );
}

function OpenWorkout({ session, logged }: { session: Session; logged: number }) {
  const now = useNow(1000);
  return (
    <>
      <div className="stack">
        <p className="num open-clock">{formatDuration((now - session.startedAt) / 1000)}</p>
        <h1>Your workout is still open</h1>
        <p className="dim">{session.dayLabel}. {plural(logged, 'set')} logged so far.</p>
      </div>
      <button className="btn primary big" onClick={() => { unlockAudio(); replace('workout'); }}>Resume workout</button>
    </>
  );
}
