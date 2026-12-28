import { Component, useState, type ReactNode } from 'react';
import { db } from '../db/db';
import { href, replace } from '../router';
import { activeSession, discardSession, finishSession } from '../workout/session';
import { BackupButton, RestoreButton } from './BackupSection';
import { Confirm, Icon, toast, Toaster } from './ui';

/** Opens the app afresh on Today, as the newest version that has been downloaded. */
async function restart() {
  // Not through the router, which would draw Today for a moment first.
  history.replaceState(null, '', '#/');
  try {
    const waiting = (await navigator.serviceWorker?.getRegistration())?.waiting;
    if (waiting) {
      const taken = new Promise((done) => {
        navigator.serviceWorker.addEventListener('controllerchange', done, { once: true });
        setTimeout(done, 2000);
      });
      waiting.postMessage({ type: 'SKIP_WAITING' });
      await taken;
    }
  } catch {
    // An older version is still better than a blank screen.
  }
  location.reload();
}

const explain = (error: unknown, place: string) =>
  [error instanceof Error ? `${error.name}: ${error.message}` : String(error), `Screen: ${place || 'today'}`, `Version: ${__APP_VERSION__}`,
    ...(error instanceof Error ? (error.stack ?? '').split('\n').slice(0, 8) : [])].join('\n');

/** Shown when something cannot be drawn. It shows nothing from the database, so damaged data cannot break it too. */
export function CrashScreen({ error, place, whole, title, advice, onRetry }: {
  error: unknown;
  place: string;
  /** Nothing else of the app is on screen: no tabs and no messages. */
  whole?: boolean;
  title?: string;
  advice?: string;
  onRetry?: () => void;
}) {
  const [ending, setEnding] = useState(false);
  const workout = place === 'workout';
  const details = explain(error, place);

  const endWorkout = async () => {
    try {
      const open = await activeSession();
      // With nothing logged, saving it would tick the day off and could move the program on a week.
      const logged = open ? await db.sets.where({ sessionId: open.id }).filter((s) => s.at != null).count() : 0;
      if (open) await (logged ? finishSession : discardSession)(open.id);
      toast(logged ? 'Workout saved' : 'Workout removed');
      replace('');
    } catch {
      setEnding(false);
      toast('That did not work. Save a backup, then restart the app.');
    }
  };

  return (
    <main className="screen">
      <div className="stack" role="alert">
        <h1>{title ?? (whole ? 'Overload stopped working' : 'This screen stopped working')}</h1>
        <p className="dim">{advice ?? `Every set you logged is still saved on this phone. ${onRetry ? 'Try again first. If it keeps happening, save a backup, then restart the app.' : 'Restart the app. If it keeps happening, save a backup.'}`}</p>
      </div>
      {onRetry && <button className="btn primary big" onClick={onRetry}>Try again</button>}
      {workout && <a className="btn" href={href('')}>Go to Today</a>}
      {workout && <button className="btn" onClick={() => setEnding(true)}>End this workout</button>}
      <button className={onRetry ? 'btn' : 'btn primary big'} onClick={restart}>Restart the app</button>
      <BackupButton><Icon name="share" />Save a backup</BackupButton>
      {/* Settings is where a backup is normally restored, so it needs its own way when it is what broke. */}
      {(whole || place.startsWith('settings')) && <RestoreButton onRestored={onRetry ?? restart} />}
      <details className="card fold">
        <summary><h3 className="grow">What went wrong</h3><span className="chev"><Icon name="chevron" /></span></summary>
        <div className="fold-body stack">
          <p className="crash-details">{details}</p>
          <button className="btn wide" onClick={() => navigator.clipboard.writeText(details).then(() => toast('Copied'), () => toast('Copying did not work'))}>Copy the details</button>
        </div>
      </details>
      {ending && <Confirm title="End this workout?" body="It keeps every set you logged and drops the rest. If you logged none, the workout is removed and the day stays open." action="End workout" onClose={() => setEnding(false)} onConfirm={endWorkout} />}
      {whole && <Toaster />}
    </main>
  );
}

/** Without this, one error while drawing leaves the whole app blank. */
export class CrashGuard extends Component<{ place: string; whole?: boolean; children: ReactNode }, { crash: { error: unknown } | null }> {
  override state: { crash: { error: unknown } | null } = { crash: null };

  static getDerivedStateFromError(error: unknown) {
    return { crash: { error } };
  }

  /** Going to another screen starts clean. */
  override componentDidUpdate(before: { place: string }, { crash }: { crash: unknown }) {
    if (crash && before.place !== this.props.place) this.setState({ crash: null });
  }

  override render() {
    const { crash } = this.state;
    const { place, whole, children } = this.props;
    if (!crash) return children;
    return <CrashScreen error={crash.error} place={place} whole={whole} onRetry={whole ? undefined : () => this.setState({ crash: null })} />;
  }
}
