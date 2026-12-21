import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { titleCase } from '../components/ExerciseForm';
import { ShareButton } from '../components/ShareButton';
import { Confirm, Icon, Segmented, Sheet, toast, TopBar } from '../components/ui';
import { db } from '../db/db';
import { addPhoto, importPhotos, zipPhotos } from '../db/photos';
import { POSES, type Photo, type Pose } from '../db/types';
import { daysBetween, formatDate, localDate } from '../lib/dates';
import { plural } from '../lib/format';

const POSE_OPTIONS = POSES.map((p) => [p, titleCase(p)] as const);

function Picture({ photo, className }: { photo: Photo; className?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(new Blob([photo.data], { type: photo.mime }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo.id]);
  return url ? <img className={className} src={url} alt={`${titleCase(photo.pose)}, ${formatDate(photo.date, 'long')}`} loading="lazy" /> : null;
}

export function PhotosScreen() {
  const photos = useLiveQuery(async () => (await db.photos.toArray()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt));
  const [pose, setPose] = useState<Pose>('front');
  const [open, setOpen] = useState<Photo | null>(null);
  const [comparing, setComparing] = useState(false);
  const [deleting, setDeleting] = useState<Photo | null>(null);
  if (!photos) return null;
  const inPose = photos.filter((p) => p.pose === pose);

  const add = async (file: File) => {
    try { await addPhoto(file, pose); toast('Photo saved'); } catch (e) { toast((e as Error).message); }
  };
  const restore = async (file: File) => {
    try {
      const added = await importPhotos(new Uint8Array(await file.arrayBuffer()));
      toast(added ? `${plural(added, 'photo')} added` : 'You already have all of those');
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <main className="screen">
      <TopBar fallback="progress" />
      <h1>Progress photos</h1>
      <Segmented label="Pose" value={pose} options={POSE_OPTIONS} onChange={setPose} />
      <div className="row">
        <label className="btn primary grow"><Icon name="camera" />Take photo
          <input className="sr" type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; if (f) void add(f); e.target.value = ''; }} /></label>
        <label className="btn grow">Pick photo
          <input className="sr" type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void add(f); e.target.value = ''; }} /></label>
      </div>
      {inPose.length > 1 && <button className="btn" onClick={() => setComparing(true)}>Compare two dates</button>}
      {inPose.length ? (
        <ul className="photo-grid">
          {inPose.map((p) => <li key={p.id}><button onClick={() => setOpen(p)}><Picture photo={p} /><span>{formatDate(p.date)}</span></button></li>)}
        </ul>
      ) : <p className="empty card">No {pose} photos yet. Same spot and light each time makes them easier to compare.</p>}

      <section className="section">
        <p className="dim small">Photos stay on this phone and are not part of the normal backup. Export them on their own.</p>
        {photos.length > 0 && <ShareButton build={async () => new File([zipPhotos(await db.photos.toArray()) as BlobPart], `overload-photos-${localDate()}.zip`, { type: 'application/zip' })}><Icon name="share" />Export {plural(photos.length, 'photo')} as a zip</ShareButton>}
        <label className="btn">Bring back photos from a zip
          <input className="sr" type="file" accept=".zip,application/zip" onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} /></label>
      </section>

      {open && (
        <Sheet title={formatDate(open.date, 'long')} onClose={() => setOpen(null)}
          action={<button className="icon-btn" aria-label="Delete photo" onClick={() => { setDeleting(open); setOpen(null); }}><Icon name="trash" /></button>}>
          <Picture photo={open} className="photo-full" />
        </Sheet>
      )}
      {comparing && <Compare photos={inPose} onClose={() => setComparing(false)} />}
      {deleting && <Confirm danger title="Delete this photo?" body="It is removed from this phone for good." action="Delete photo" onClose={() => setDeleting(null)}
        onConfirm={async () => { await db.photos.delete(deleting.id); setDeleting(null); toast('Photo deleted'); }} />}
    </main>
  );
}

function Compare({ photos, onClose }: { photos: Photo[]; onClose: () => void }) {
  const [ids, setIds] = useState<[string, string]>([photos.at(-1)!.id, photos[0]!.id]);
  const pair = ids.map((id) => photos.find((p) => p.id === id)!) as [Photo, Photo];
  const apart = Math.abs(daysBetween(pair[0].date, pair[1].date));
  return (
    <Sheet title={apart ? `${plural(apart, 'day')} apart` : 'Same day'} onClose={onClose}>
      <div className="compare">
        {pair.map((photo, side) => (
          <div key={side} className="stack tight">
            <Picture key={photo.id} photo={photo} />
            <select className="input" aria-label={side ? 'Second photo' : 'First photo'} value={photo.id}
              onChange={(e) => setIds((now) => (side ? [now[0], e.target.value] : [e.target.value, now[1]]))}>
              {photos.map((p) => <option key={p.id} value={p.id}>{formatDate(p.date)}</option>)}
            </select>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
