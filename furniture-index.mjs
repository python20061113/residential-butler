import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { furnitureKey, isContainerRoot, MAPPING_VERSION } from './home-placement.mjs';

const db = new DatabaseSync(workerData.database);
db.function('home_place', { deterministic: true }, (path, room, ext) => isContainerRoot(path) ? '__root__' : furnitureKey(path, room, ext));
db.function('home_parent', { deterministic: true }, dirname);
db.exec('PRAGMA busy_timeout=15000; BEGIN');
try {
  db.exec(`
    DROP TABLE IF EXISTS furniture_slots;
    CREATE TABLE furniture_slots(key TEXT, id INTEGER PRIMARY KEY, shelf INTEGER, visible INTEGER);
    INSERT INTO furniture_slots
      SELECT home_place(path,room_key,ext), id,
        (unicode(lower(substr(name,1,1))) % 4)+1, 0 FROM entries;
    UPDATE furniture_slots AS item SET visible=1 WHERE item.key <> '__root__' AND NOT EXISTS (
      SELECT 1 FROM entries e JOIN entries parent ON parent.path=home_parent(e.path)
      JOIN furniture_slots location ON location.id=parent.id
      WHERE e.id=item.id AND parent.id<>e.id AND location.key=item.key
    );
  `);
  // Enforce upstairs physical shelf capacity; overflow excess items cleanly into basement 'archive'
  const upstairsCaps = {
    gallery: 24, study: 32, lounge: 16, coffee: 8,
    pantry: 12, fridge: 10, utility: 16, night: 12, linen: 12,
  };
  const overflowStmt = db.prepare(`
    UPDATE furniture_slots SET key='archive'
    WHERE key=? AND visible=1 AND id NOT IN (
      SELECT fs.id FROM furniture_slots fs JOIN entries e ON e.id=fs.id
      WHERE fs.key=? AND fs.visible=1
      ORDER BY e.is_folder DESC, e.name COLLATE NOCASE, fs.id
      LIMIT ?
    )
  `);
  for (const [k, cap] of Object.entries(upstairsCaps)) overflowStmt.run(k, k, cap);
  db.exec(`
    CREATE INDEX furniture_slots_drawers ON furniture_slots(key,shelf,visible,id);
    PRAGMA user_version = ${MAPPING_VERSION};
    COMMIT;
  `);
  parentPort.postMessage(true);
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
} finally { db.close(); }
