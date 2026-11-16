// Separate from the sale catalog: only the most recent known radar data is retained.
export function createRadarCache(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS radar_games (
    appid INTEGER PRIMARY KEY, data TEXT NOT NULL, discounted INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS radar_excluded (appid INTEGER PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS radar_scan (
    id INTEGER PRIMARY KEY CHECK(id=1), next_start INTEGER NOT NULL DEFAULT 0,
    total INTEGER, unverified INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0,
    completed_at INTEGER
  );
  INSERT OR IGNORE INTO radar_scan(id) VALUES(1);`)
  const getStatus=db.prepare("SELECT next_start,total,unverified,complete,completed_at FROM radar_scan WHERE id=1")
  const getGame=db.prepare("SELECT data FROM radar_games WHERE appid=?")
  const upsert=db.prepare("INSERT INTO radar_games(appid,data,discounted) VALUES(?,?,?) ON CONFLICT(appid) DO UPDATE SET data=excluded.data, discounted=excluded.discounted")
  const markDiscount=db.prepare("UPDATE radar_games SET discounted=1 WHERE appid=?")
  const getExcluded=db.prepare("SELECT 1 FROM radar_excluded WHERE appid=?")
  const exclude=db.prepare("INSERT OR IGNORE INTO radar_excluded(appid) VALUES(?)")
  const rows=db.prepare("SELECT data FROM radar_games WHERE discounted=0 ORDER BY appid LIMIT ? OFFSET ?")
  const rowsAfter=db.prepare("SELECT appid,data FROM radar_games WHERE discounted=0 AND appid>? ORDER BY appid LIMIT ?")
  const count=db.prepare("SELECT COUNT(*) AS count FROM radar_games WHERE discounted=0")
  function status() {
    const value=getStatus.get()
    return {nextStart:value.next_start,total:value.total,unverified:value.unverified,complete:!!value.complete,completedAt:value.completed_at}
  }
  return {
    status,
    known(appid) { const row=getGame.get(appid); return row ? JSON.parse(row.data) : null },
    knownNonGame(appid) { return !!getExcluded.get(appid) },
    list(offset,limit) { return {items:rows.all(limit,offset).map(row=>JSON.parse(row.data)),total:Number(count.get().count),scan:status()} },
    listAfter(appid,limit) { return {items:rowsAfter.all(appid,limit).map(row=>JSON.parse(row.data)),total:Number(count.get().count),scan:status()} },
    restart() {
      db.prepare("UPDATE radar_scan SET next_start=0,total=NULL,unverified=0,complete=0 WHERE id=1").run()
      return status()
    },
    savePage(start,total,items,discountedIds,unverified,excludedIds=[]) {
      db.exec("BEGIN IMMEDIATE")
      try {
        const current=status()
        if(current.complete||current.nextStart!==start)throw new Error("Průběh hledání se mezitím změnil.")
        for(const item of items)upsert.run(item.appid,JSON.stringify(item),0)
        for(const id of discountedIds)markDiscount.run(id)
        for(const id of excludedIds)exclude.run(id)
        const next=start+100
        const complete=next>=total
        db.prepare("UPDATE radar_scan SET next_start=?,total=?,unverified=?,complete=?,completed_at=? WHERE id=1")
          .run(next,total,current.unverified+unverified,complete?1:0,complete?Date.now():current.completedAt)
        db.exec("COMMIT")
        return status()
      } catch(error) { db.exec("ROLLBACK"); throw error }
    },
  }
}
