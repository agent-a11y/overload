import { useLayoutEffect, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CrashGuard } from './components/CrashGuard';
import { Icon, Toaster, type IconName } from './components/ui';
import { href, useRoute } from './router';
import { DayScreen } from './screens/Day';
import { EditDayScreen } from './screens/EditDay';
import { EditProgramScreen, NewProgramScreen } from './screens/EditProgram';
import { ExerciseScreen } from './screens/Exercise';
import { ExercisesScreen } from './screens/Exercises';
import { FinishScreen } from './screens/Finish';
import { ImportScreen } from './screens/Import';
import { ProgressScreen } from './screens/Progress';
import { ProgramScreen } from './screens/Program';
import { SessionScreen } from './screens/Sessions';
import { SettingsScreen } from './screens/Settings';
import { TodayScreen } from './screens/Today';
import { WorkoutScreen } from './screens/Workout';

const TABS: { path: string; label: string; icon: IconName; owns: string[] }[] = [
  { path: '', label: 'Today', icon: 'today', owns: ['', 'day'] },
  { path: 'program', label: 'Program', icon: 'program', owns: ['program', 'import', 'new', 'edit', 'edit-day'] },
  { path: 'progress', label: 'Progress', icon: 'progress', owns: ['progress', 'session', 'exercise'] },
  { path: 'settings', label: 'Settings', icon: 'settings', owns: ['settings', 'exercises'] },
];

function screenFor(route: string[]): ReactNode {
  const [name = '', id = '', extra = '', last = ''] = route;
  switch (name) {
    case 'day': return <DayScreen dayId={id} week={Number(extra)} />;
    case 'workout': return <WorkoutScreen />;
    case 'finish': return <FinishScreen sessionId={id} />;
    case 'program': return <ProgramScreen />;
    case 'import': return <ImportScreen />;
    case 'new': return <NewProgramScreen />;
    case 'edit': return <EditProgramScreen key={id} programId={id} week={Number(extra) || 1} />;
    case 'edit-day': return <EditDayScreen dayId={id} programId={extra} week={Number(last) || 1} />;
    case 'progress': return <ProgressScreen view={id} />;
    case 'session': return <SessionScreen sessionId={id} />;
    case 'exercise': return <ExerciseScreen key={id} exerciseId={id} />;
    case 'settings': return <SettingsScreen />;
    case 'exercises': return <ExercisesScreen />;
    default: return <TodayScreen />;
  }
}

/** Full-screen steps hide the tab bar so nothing competes with the workout. */
const NO_TABS = new Set(['workout', 'finish']);

export function App() {
  const route = useRoute();
  const name = route[0] ?? '';
  // Braces matter: newer browsers return a promise from scrollTo, and React would treat it as a cleanup function.
  useLayoutEffect(() => { scrollTo(0, 0); }, [route.join('/')]);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // A Home Screen app can stay open for days, so look for updates when it comes back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) void registration?.update().catch(() => {});
      });
    },
  });

  return (
    <>
      {needRefresh && !NO_TABS.has(name) && (
        <div className="update"><div className="notice">
          <span className="grow"><h3>Update available</h3><span className="dim small">Your data stays as it is.</span></span>
          <button className="btn" onClick={() => void updateServiceWorker(true)}>Update</button>
        </div></div>
      )}
      <div key={name}><CrashGuard place={route.join('/')}>{screenFor(route)}</CrashGuard></div>
      {!NO_TABS.has(name) && (
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <a key={t.path} href={href(t.path)} aria-current={t.owns.includes(name) ? 'page' : undefined}><Icon name={t.icon} />{t.label}</a>
          ))}
        </nav>
      )}
      <Toaster />
    </>
  );
}
