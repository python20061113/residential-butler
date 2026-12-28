import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { location } from './storage.mjs';

const { database, roots } = workerData;
const db = new DatabaseSync(database);
db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL');
const insert = db.prepare(`INSERT INTO entries(path,name,is_folder,room_key,room,cabinet,trail,ext)
  VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET name=excluded.name, is_folder=excluded.is_folder,
  room_key=excluded.room_key, room=excluded.room, cabinet=excluded.cabinet, trail=excluded.trail, ext=excluded.ext`);
const ignored = /^(?:\$Recycle\.Bin|System Volume Information|node_modules|dist|build|\.git|\.next)$/i;
const counters = { folders: 0, files: 0, skipped: 0, phase: '正在分类', current: '' };
let pending = 0;
let reported = 0;
let currentRoot;

function add(path, folder) {
  const spot = location(path, currentRoot, folder);
  insert.run(path, spot.name, Number(folder), spot.key, spot.room, spot.cabinet, spot.trail, folder ? '' : extname(path).toLowerCase());
  counters[folder ? 'folders' : 'files']++;
  if (++pending >= 2500) {
    db.exec('COMMIT; BEGIN');
    pending = 0;
  }
}

const stack = [];
db.exec('BEGIN');
try {
  for (const root of roots) {
    currentRoot = root;
    stack.push(root);
    while (stack.length) {
      const path = stack.pop();
      counters.current = path;
      add(path, true);
      let entries;
      try {
        entries = readdirSync(path, { withFileTypes: true });
      } catch {
        counters.skipped++;
        continue;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink() || (entry.isDirectory() && ignored.test(entry.name))) {
          if (entry.isDirectory() || entry.isSymbolicLink()) counters.skipped++;
          continue;
        }
        const child = join(path, entry.name);
        if (entry.isDirectory()) stack.push(child);
        else if (entry.isFile()) add(child, false);
      }
      if (Date.now() - reported > 500) {
        if (pending) db.exec('COMMIT; BEGIN');
        pending = 0;
        reported = Date.now();
        parentPort.postMessage(counters);
      }
    }
  }
  db.exec('COMMIT');
  parentPort.postMessage({ ...counters, phase: '已生成收纳表', current: '' });
} catch (error) {
  db.exec('ROLLBACK');
  parentPort.postMessage({ ...counters, phase: '分类中断', error: error.message });
} finally {
  db.close();
}
