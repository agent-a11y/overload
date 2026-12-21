import { unzipSync, zipSync } from 'fflate';
import { localDate } from '../lib/dates';
import { newId } from '../lib/id';
import { db } from './db';
import { POSES, type Photo, type Pose } from './types';

const NAME = /(\d{4}-\d{2}-\d{2})_([a-z]+)_([\w-]+)\.jpg$/;
const MAX_SIDE = 1600;

/** Date, pose and id are in the file name, so a zip can be read back. */
export function zipPhotos(photos: Photo[]): Uint8Array {
  const files = Object.fromEntries(photos.map((p) => [`overload-photos/${p.date}_${p.pose}_${p.id}.jpg`, new Uint8Array(p.data)]));
  // JPEGs are already compressed, so only store them.
  return zipSync(files, { level: 0 });
}

export function unzipPhotos(zip: Uint8Array): Photo[] {
  return Object.entries(unzipSync(zip)).flatMap(([path, bytes]) => {
    const m = path.startsWith('__MACOSX/') ? null : path.match(NAME);
    if (!m) return [];
    const pose = POSES.includes(m[2] as Pose) ? (m[2] as Pose) : 'other';
    return [{ id: m[3]!, date: m[1]!, pose, mime: 'image/jpeg', data: bytes.slice().buffer, createdAt: 0 }];
  });
}

/** Adds the photos that are not here yet. Returns how many were added. */
export async function importPhotos(zip: Uint8Array): Promise<number> {
  let photos: Photo[];
  try {
    photos = unzipPhotos(zip);
  } catch {
    throw new Error('This file is not a zip.');
  }
  if (!photos.length) throw new Error('There are no photos from this app in that zip.');
  const have = new Set(await db.photos.toCollection().primaryKeys());
  const fresh = photos.filter((p) => !have.has(p.id));
  await db.photos.bulkAdd(fresh.map((p) => ({ ...p, createdAt: Date.now() })));
  return fresh.length;
}

/** Shrinks a photo to a sensible size. Drawing it again also strips the location the camera stored. */
export async function addPhoto(file: File, pose: Pose, date = localDate()): Promise<void> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
    if (!blob) throw new Error();
    await db.photos.add({ id: newId(), date, pose, mime: 'image/jpeg', data: await blob.arrayBuffer(), createdAt: Date.now() });
  } catch {
    throw new Error('That photo could not be opened.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
