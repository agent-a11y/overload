import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles/app.css';
import { App } from './App';
import { keepRanksFresh } from './db/ranks';
import { ensureSeeded } from './db/setup';

const root = createRoot(document.getElementById('root')!);

ensureSeeded()
  .then(() => {
    keepRanksFresh();
    // Ask the browser not to clear the database when storage runs low.
    void navigator.storage?.persist?.().catch(() => false);
    root.render(<StrictMode><App /></StrictMode>);
  })
  .catch((error: unknown) => {
    root.render(
      <main className="screen">
        <h1>Overload could not open its storage</h1>
        <p>Close the app fully and open it again. If you are in a private browsing window, use a normal one: private windows cannot keep your data.</p>
        <p className="dim">{String(error)}</p>
      </main>,
    );
  });
