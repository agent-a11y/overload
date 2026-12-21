import { beforeEach, expect, test } from 'vitest';
import { unzipSync, zipSync } from 'fflate';
import { db } from '../src/db/db';
import { importPhotos, unzipPhotos, zipPhotos } from '../src/db/photos';
import type { Photo } from '../src/db/types';

const photo = (id: string, date: string, pose: Photo['pose'], bytes: number[]): Photo => ({ id, date, pose, mime: 'image/jpeg', data: new Uint8Array(bytes).buffer, createdAt: 5 });
const A = photo('3f2a-1', '2026-12-01', 'front', [1, 2, 3]);
const B = photo('3f2a-2', '2026-12-21', 'back', [4, 5]);
beforeEach(async () => { await db.delete(); await db.open(); });

test('photos go into the zip under names a person can read', () => {
  expect(Object.keys(unzipSync(zipPhotos([A, B]))).sort()).toEqual(['overload-photos/2026-12-01_front_3f2a-1.jpg', 'overload-photos/2026-12-21_back_3f2a-2.jpg']);
});
test('a zip reads back to the same photos', () => {
  const back = unzipPhotos(zipPhotos([A, B])).sort((a, b) => a.date.localeCompare(b.date));
  expect(back.map((p) => [p.id, p.date, p.pose, p.mime, [...new Uint8Array(p.data)]])).toEqual([['3f2a-1', '2026-12-01', 'front', 'image/jpeg', [1, 2, 3]], ['3f2a-2', '2026-12-21', 'back', 'image/jpeg', [4, 5]]]);
});
test('importing twice does not double the photos, and other files are ignored', async () => {
  const zip = zipSync({ ...unzipSync(zipPhotos([A, B])), '__MACOSX/._x.jpg': new Uint8Array([9]), 'notes.txt': new Uint8Array([9]) });
  expect(await importPhotos(zip)).toBe(2);
  expect(await importPhotos(zip)).toBe(0);
  expect(await db.photos.count()).toBe(2);
});
test('a file that is not a photo zip says so', async () => {
  await expect(importPhotos(new Uint8Array([1, 2, 3]))).rejects.toThrow(/zip/i);
  await expect(importPhotos(zipSync({ 'a.txt': new Uint8Array([1]) }))).rejects.toThrow(/no photos/i);
});
