import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const db = new DatabaseSync(workerData.database);
db.function('parent_folder', { deterministic: true }, dirname);
db.exec('PRAGMA busy_timeout=15000; PRAGMA temp_store=MEMORY; BEGIN');
try {
  db.exec(`
    CREATE INDEX IF NOT EXISTS entries_name ON entries(name COLLATE NOCASE, id);
    CREATE INDEX IF NOT EXISTS entries_kind_name ON entries(is_folder, name COLLATE NOCASE, id);
    DROP TABLE IF EXISTS fast_names;
    CREATE VIRTUAL TABLE fast_names USING fts5(name, content='entries', content_rowid='id', tokenize='trigram');
    INSERT INTO fast_names(rowid,name) SELECT id,name FROM entries;
    DROP TABLE IF EXISTS drawers;
    CREATE TABLE drawers(room_key TEXT, shelf INTEGER, name TEXT COLLATE NOCASE, id INTEGER PRIMARY KEY);
    INSERT INTO drawers SELECT child.room_key,
      CASE WHEN lower(substr(child.name,1,1)) BETWEEN 'a' AND 'f' THEN 1
           WHEN lower(substr(child.name,1,1)) BETWEEN 'g' AND 'm' THEN 2
           WHEN lower(substr(child.name,1,1)) BETWEEN 'n' AND 'z' THEN 3 ELSE 4 END,
      child.name, child.id
    FROM entries child LEFT JOIN entries parent ON parent.path=parent_folder(child.path)
    WHERE child.is_folder=1 AND (parent.id IS NULL OR parent.id=child.id OR parent.room_key<>child.room_key);
    CREATE INDEX drawers_order ON drawers(room_key,shelf,name,id);
    COMMIT;
  `);
  parentPort.postMessage(true);
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
} finally {
  db.close();
}
