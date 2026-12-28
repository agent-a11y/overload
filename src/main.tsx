import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles/app.css';
import { App } from './App';
import { CrashGuard, CrashScreen } from './components/CrashGuard';
import { keepRanksFresh } from './db/ranks';
import { ensureSeeded } from './db/setup';

const root = createRoot(document.getElementById('root')!);

ensureSeeded()
  .then(() => {
    keepRanksFresh();
    // Ask the browser not to clear the database when storage runs low.
    void navigator.storage?.persist?.().catch(() => false);
    root.render(<StrictMode><CrashGuard place="app" whole><App /></CrashGuard></StrictMode>);
  })
  .catch((error: unknown) => {
    root.render(<CrashScreen whole place="start" error={error} title="Overload could not open its storage"
      advice="Close the app fully and open it again. If you are in a private browsing window, use a normal one: private windows cannot keep your data." />);
  });
