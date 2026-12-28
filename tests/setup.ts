import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { buildBackup, parseBackup } from '../src/db/backup';
import { db } from '../src/db/db';

// Whatever a test leaves behind must be accepted as a backup. A rule in src/db/check.ts that is too
// strict would otherwise only show up on the day someone needs their data back.
afterEach(async () => {
  if (db.isOpen() && (await db.settings.count())) parseBackup(JSON.stringify(await buildBackup()));
});
