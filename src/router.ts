import { useSyncExternalStore } from 'react';

const read = () => location.hash.replace(/^#\/?/, '');
const subscribe = (fn: () => void) => {
  addEventListener('hashchange', fn);
  return () => removeEventListener('hashchange', fn);
};

/** Hash routes work from any folder on any static host, with no server rewrites. */
export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, read).split('/').filter(Boolean).map(decodeURIComponent);
}

export const href = (...parts: (string | number)[]) => `#/${parts.map((p) => encodeURIComponent(p)).join('/')}`;

export function go(...parts: (string | number)[]) {
  location.hash = href(...parts);
}

/** Go somewhere without leaving the current screen in the back stack. */
export function replace(...parts: (string | number)[]) {
  location.replace(href(...parts));
}

export function back(fallback = '') {
  if (history.length > 1) history.back();
  else go(...fallback.split('/'));
}
