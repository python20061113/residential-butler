import {DatabaseSync} from 'node:sqlite';
export function openMemory(path){
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS turns(id INTEGER PRIMARY KEY,at INTEGER,role TEXT,content TEXT,actions TEXT);
    CREATE TABLE IF NOT EXISTS terms(term TEXT,id INTEGER,PRIMARY KEY(term,id)) WITHOUT ROWID;
    DELETE FROM terms WHERE term='@preference' AND id IN (
      SELECT id FROM turns WHERE content GLOB '*[放播听歌]*' OR content LIKE '%日推%' OR content LIKE '%歌单%' OR content LIKE '%最喜欢%'
    );`);
  const save=db.prepare('INSERT INTO turns(at,role,content,actions) VALUES(?,?,?,?)');
  const index=db.prepare('INSERT OR IGNORE INTO terms VALUES(?,?)');
  const tokens=s=>[...new Set(s.toLowerCase().match(/[a-z0-9_.-]{2,}|[一-鿿](?=[一-鿿])/g)?.filter(x=>x.length>1).concat([...s.matchAll(/(?=([一-鿿]{2}))/g)].map(m=>m[1]))||[])].slice(0,160);
  function write(role,text,actions=[]){
    db.exec('BEGIN IMMEDIATE');
    try{
      const id=save.run(Date.now(),role,text,JSON.stringify(actions.map(({type,room,cmd,open})=>({type,room,cmd,open})))).lastInsertRowid;
      for(const t of tokens(text))index.run(t,id);
      if(role==='user'&&/请记住|记住我|我叫|我的名字|偏好|习惯|以后都|不要再/.test(text)&&!/[放播听歌]|日推|歌单/.test(text))index.run('@preference',id);
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  function recall(query){
    const keys=['@preference',...tokens(query).slice(0,32)];
    const relatedRows=db.prepare(`SELECT id,role,content,actions FROM turns WHERE role='user' AND id IN
      (SELECT id FROM terms WHERE term IN (${keys.map(()=>'?').join(',')}) GROUP BY id ORDER BY count(*) DESC,id DESC LIMIT 8)
      ORDER BY id DESC LIMIT 6`).all(...keys);
    const recentRows=db.prepare(`SELECT id,role,content,actions FROM turns ORDER BY id DESC LIMIT 10`).all().reverse();
    const recentIds=new Set(recentRows.map(r=>r.id));
    const filteredRelated=relatedRows.filter(r=>!recentIds.has(r.id)).reverse();
    const extract=r=>[r.role,r.content.slice(0,80),JSON.parse(r.actions).slice(0,1)];
    return JSON.stringify({related:filteredRelated.map(extract),recent:recentRows.map(extract)});
  }
  return {write,recall,close:()=>db.close()};
}
