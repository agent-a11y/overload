import { useState, type ReactNode } from 'react';
import { shareFile, type ShareResult } from '../lib/share';
import { toast } from './ui';

/**
 * Builds a file, then opens the share sheet. If iOS wants a fresh tap because the
 * file took too long, the button turns into "Share now" with the file ready.
 */
export function ShareButton({ build, onShared, children, className = 'btn wide' }: {
  build: () => Promise<File>; onShared?: (r: ShareResult) => void; children: ReactNode; className?: string;
}) {
  const [ready, setReady] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const file = ready ?? (await build());
      const result = await shareFile(file);
      setReady(result === 'needs-tap' ? file : null);
      if (result === 'downloaded') toast(`Saved ${file.name}`);
      if (result === 'shared' || result === 'downloaded') onShared?.(result);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return <button className={className} disabled={busy} onClick={run}>{ready ? 'Share now' : busy ? 'Preparing…' : children}</button>;
}
