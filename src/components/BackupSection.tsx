import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { buildBackup, buildCsv, parseBackup, restoreBackup, type Backup } from '../db/backup';
import { findDamage } from '../db/check';
import { db } from '../db/db';
import { updateSettings } from '../db/setup';
import { formatDate, localDate } from '../lib/dates';
import { clearDrafts } from '../lib/draft';
import { plural } from '../lib/format';
import { useSettings } from './hooks';
import { ShareButton } from './ShareButton';
import { Confirm, Icon, toast } from './ui';

/** The one-tap backup. A cancelled share sheet does not count as a backup, and neither does one that could not be restored. */
export function BackupButton({ className, children }: { className?: string; children: React.ReactNode }) {
  // A ref, because the share finishes before the next render.
  const made = useRef({ at: 0, damaged: false });
  const onShared = () => {
    if (made.current.damaged) toast('Saved, but part of your data is damaged. This backup cannot be restored until that is repaired, so keep your older ones.', 9000);
    else void updateSettings({ lastBackupAt: made.current.at });
  };
  return (
    <ShareButton className={className} onShared={onShared}
      build={async () => {
        const at = Date.now();
        const backup = await buildBackup(at);
        made.current = { at, damaged: findDamage(backup.data) != null };
        return new File([JSON.stringify(backup)], `overload-backup-${localDate()}.json`, { type: 'application/json' });
      }}>{children}</ShareButton>
  );
}

const count = (b: Backup, table: string) => b.data[table]?.length ?? 0;

/** Checks the file, asks, then replaces everything. */
export function RestoreButton({ onRestored }: { onRestored?: () => void }) {
  const workouts = useLiveQuery(() => db.sessions.where('status').equals('done').count().catch(() => 0)) ?? 0;
  const [pending, setPending] = useState<Backup | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const open = async (file: File) => {
    setError('');
    try {
      setPending(parseBackup(await file.text()));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const restore = async () => {
    setBusy(true);
    try {
      await restoreBackup(pending!);
      clearDrafts();
      toast('Backup restored');
      onRestored?.();
    } catch {
      setError('The backup could not be restored. Nothing was changed.');
    } finally {
      setPending(null);
      setBusy(false);
    }
  };

  return (
    <>
      <label className="btn wide">Restore a backup
        <input className="sr" type="file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = ''; }} /></label>
      {error && <div className="card pad" role="alert"><h3 className="red">Not restored</h3><p>{error}</p></div>}
      {pending && (
        <Confirm danger title="Replace everything with this backup?"
          body={`The backup from ${formatDate(localDate(new Date(pending.exportedAt)), 'long')} has ${plural(pending.data.sessions!.length, 'workout')}, ${plural(count(pending, 'sets'), 'set')} and ${plural(count(pending, 'programs'), 'program')}. It replaces the ${plural(workouts, 'workout')} on this phone. Photos are not touched.`}
          action={busy ? 'Restoring…' : 'Replace my data'} onClose={() => setPending(null)} onConfirm={restore} />
      )}
    </>
  );
}

export function BackupSection() {
  const settings = useSettings();
  return (
    <section className="section">
      <header><h2>Your data</h2><span className="dim small">{settings.lastBackupAt ? `Backed up ${formatDate(localDate(new Date(settings.lastBackupAt)))}` : 'Never backed up'}</span></header>
      <p className="dim small">Everything lives on this phone only. Save a backup to Files or send it to yourself.</p>
      <BackupButton className="btn primary wide"><Icon name="share" />Back up now</BackupButton>
      <RestoreButton />
      <ShareButton build={async () => new File([await buildCsv()], `overload-sets-${localDate()}.csv`, { type: 'text/csv' })}>Export every set as CSV</ShareButton>
    </section>
  );
}
