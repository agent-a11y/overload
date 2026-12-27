import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { buildBackup, buildCsv, parseBackup, restoreBackup, type Backup } from '../db/backup';
import { db } from '../db/db';
import { updateSettings } from '../db/setup';
import { formatDate, localDate } from '../lib/dates';
import { clearDrafts } from '../lib/draft';
import { plural } from '../lib/format';
import { useSettings } from './hooks';
import { ShareButton } from './ShareButton';
import { Confirm, Icon, toast } from './ui';

/** The one-tap backup. A cancelled share sheet does not count as a backup. */
export function BackupButton({ className, children }: { className?: string; children: React.ReactNode }) {
  // A ref, because the share finishes before the next render.
  const at = useRef(0);
  return (
    <ShareButton className={className} onShared={() => updateSettings({ lastBackupAt: at.current })}
      build={async () => {
        at.current = Date.now();
        return new File([JSON.stringify(await buildBackup(at.current))], `overload-backup-${localDate()}.json`, { type: 'application/json' });
      }}>{children}</ShareButton>
  );
}

const count = (b: Backup, table: string) => b.data[table]?.length ?? 0;

export function BackupSection() {
  const settings = useSettings();
  const workouts = useLiveQuery(() => db.sessions.where('status').equals('done').count()) ?? 0;
  const [pending, setPending] = useState<Backup | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async (file: File) => {
    try {
      setPending(parseBackup(await file.text()));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const restore = async () => {
    setBusy(true);
    try {
      await restoreBackup(pending!);
      clearDrafts();
      toast('Backup restored');
      setPending(null);
    } catch {
      toast('The backup could not be restored. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <header><h2>Your data</h2><span className="dim small">{settings.lastBackupAt ? `Backed up ${formatDate(localDate(new Date(settings.lastBackupAt)))}` : 'Never backed up'}</span></header>
      <p className="dim small">Everything lives on this phone only. Save a backup to Files or send it to yourself.</p>
      <BackupButton className="btn primary wide"><Icon name="share" />Back up now</BackupButton>
      <label className="btn wide">Restore a backup
        <input className="sr" type="file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = ''; }} /></label>
      <ShareButton build={async () => new File([await buildCsv()], `overload-sets-${localDate()}.csv`, { type: 'text/csv' })}>Export every set as CSV</ShareButton>
      {pending && (
        <Confirm danger title="Replace everything with this backup?"
          body={`The backup from ${formatDate(localDate(new Date(pending.exportedAt)), 'long')} has ${plural(pending.data.sessions!.length, 'workout')}, ${plural(count(pending, 'sets'), 'set')} and ${plural(count(pending, 'programs'), 'program')}. It replaces the ${plural(workouts, 'workout')} on this phone. Photos are not touched.`}
          action={busy ? 'Restoring…' : 'Replace my data'} onClose={() => setPending(null)} onConfirm={restore} />
      )}
    </section>
  );
}
