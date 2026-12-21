import { useEffect, useState } from 'react';

/** Keeps the screen on while `active`. iOS drops the lock when the app is hidden, so ask again on return. */
export function useWakeLock(active: boolean): 'on' | 'off' | 'unsupported' {
  const [state, setState] = useState<'on' | 'off' | 'unsupported'>('wakeLock' in navigator ? 'off' : 'unsupported');
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const acquire = async () => {
      if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) return void next.release();
        lock = next;
        setState('on');
        next.addEventListener('release', () => setState('off'));
      } catch {
        // Low Power Mode can refuse. The next return or tap tries again.
        setState('off');
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    document.addEventListener('pointerup', acquire);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', acquire);
      document.removeEventListener('pointerup', acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
  return state;
}
