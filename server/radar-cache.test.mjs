import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { openCatalogDatabase } from "./db.mjs"
import { createRadarCache } from "./radar-cache.mjs"

test("radar saves completed pages atomically and resumes after reopening", async () => {
  const directory=await mkdtemp(join(tmpdir(),"radar-cache-test-"))
  const path=join(directory,"catalog.sqlite")
  let db=await openCatalogDatabase(path)
  try {
    let cache=createRadarCache(db)
    cache.savePage(0,201,[{appid:1,name:"First"}],[],0)
    assert.throws(()=>cache.savePage(0,201,[{appid:2}],[],0))
    assert.equal(cache.known(2),null)
    db.close()
    db=await openCatalogDatabase(path)
    cache=createRadarCache(db)
    assert.equal(cache.status().nextStart,100)
    assert.deepEqual(cache.list(0,1000).items,[{appid:1,name:"First"}])
    cache.savePage(100,201,[{appid:2,name:"Second"}],[],0)
    cache.savePage(200,201,[],[],0)
    assert.equal(cache.status().complete,true)
    cache.restart()
    assert.equal(cache.status().nextStart,0)
    assert.equal(cache.list(0,1000).total,2)
    cache.savePage(0,1,[],[1],0)
    assert.deepEqual(cache.list(0,1000).items,[{appid:2,name:"Second"}])
  } finally { db.close(); await rm(directory,{recursive:true,force:true}) }
})
