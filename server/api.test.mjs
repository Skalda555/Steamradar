import assert from "node:assert/strict"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { createApiServer } from "./api.mjs"
import { createCatalogStore, openCatalogDatabase } from "./db.mjs"
import { resetExchangeRateCache } from "./exchange-rates.mjs"

const sampleGames = [
  { appid: 100, name: "Alpha Tactics", headerImage: null, steamUrl: "https://store.steampowered.com/app/100/", currency: "EUR", priceInitial: 2000, priceFinal: 1000, discountPercent: 50, reviewPercent: 90, reviewCount: 500, releaseYear: 2024, platforms: ["win"], genres: ["strategy"], tags: ["Turn-Based Tactics"], appType: "game", isFree: false, categories: [] },
  { appid: 101, name: "Beta DLC", headerImage: null, steamUrl: "https://store.steampowered.com/app/101/", currency: "EUR", priceInitial: 1000, priceFinal: 500, discountPercent: 50, reviewPercent: 80, reviewCount: 200, releaseYear: 2023, platforms: ["win"], genres: [], tags: [], appType: "dlc", isFree: false, categories: [] },
  { appid: 102, name: "Gamma Strategy", headerImage: null, steamUrl: "https://store.steampowered.com/app/102/", currency: "EUR", priceInitial: 3000, priceFinal: 600, discountPercent: 80, reviewPercent: 95, reviewCount: 900, releaseYear: 2022, platforms: ["win", "linux"], genres: ["strategy"], tags: ["Strategy"], appType: "game", isFree: false, categories: [] },
]
const saleRows = [sampleGames[0], sampleGames[1], sampleGames[1], sampleGames[2]]

async function waitForIdle(baseUrl) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/import/status`)
    const status = await response.json()
    if (!status.running) return status
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error("Import did not finish")
}

async function withApi(t, { failAtOffset = null, autoRefresh = false, rateLimit, saleDelayMs = 0, ggDealsLookup,
  fetchSteamAppDetails, metacriticGapMs, metacriticEligibleAppid = null, metacriticAutoRefresh = false,
  fetchImpl, metadataCalls, radarFails=false, importToken: token = "test-import-token-that-is-long-enough-for-production-validation" } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "steamradar-api-"))
  let fail = failAtOffset
  const steam = {
    async fetchRadarPage(start, count) {
      if(radarFails)throw new Error("Steam unavailable")
      const rows = [{...sampleGames[0], discountPercent:0}, {...sampleGames[1], discountPercent:0}, sampleGames[2]]
      return { totalCount: rows.length, rows: rows.slice(start, start + count) }
    },
    async fetchSalePage(start, count) {
      if (saleDelayMs) await new Promise((resolve) => setTimeout(resolve, saleDelayMs))
      if (start === fail) throw new Error("upstream unavailable")
      return { totalCount: saleRows.length, rows: saleRows.slice(start, start + count) }
    },
    async fetchMetadata(appids) {
      metadataCalls?.push([...appids])
      return appids.map((appid) => ({ appid, appType: appid === 101 ? "dlc" : "game", tags: [], steamTagWeights: [], reviewPercent: null, reviewCount: appid === metacriticEligibleAppid ? 2000 : null }))
    },
    async fetchTagDictionary() { return [{ tagid: 1, english_name: "Strategy" }] },
  }
  const server = createApiServer({ dbPath: join(directory, "catalog.sqlite"), steam, importToken: token, pageSize: 2, requestGapMs: 0, autoRefresh, rateLimit: rateLimit ?? { limit: 100, windowMs: 1000 }, ggDealsLookup, fetchSteamAppDetails, metacriticGapMs, metacriticAutoRefresh, fetchImpl })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`
  t.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  return { baseUrl, token, setFailure(offset) { fail = offset } }
}

test("radar scan reuses stored metadata when checking for new games", async (t) => {
  const calls=[]
  const api=await withApi(t,{metadataCalls:calls})
  const first=await fetch(`${api.baseUrl}/api/radar/scan/step`,{method:"POST"}).then(response=>response.json())
  assert.equal(first.scan.complete,true)
  assert.deepEqual(calls,[[100,101]])
  const cached=await fetch(`${api.baseUrl}/api/radar/cache?offset=0`).then(response=>response.json())
  assert.equal(cached.total,1)
  assert.equal(cached.items[0].appid,100)
  assert.equal(cached.items[0].releaseYear,2024)
  const restart=await fetch(`${api.baseUrl}/api/radar/scan/restart`,{method:"POST",headers:{Origin:api.baseUrl}})
  assert.equal(restart.status,200)
  const second=await fetch(`${api.baseUrl}/api/radar/scan/step`,{method:"POST"}).then(response=>response.json())
  assert.equal(second.scan.complete,true)
  assert.deepEqual(calls,[[100,101]])
  const forbidden=await fetch(`${api.baseUrl}/api/radar/scan/restart`,{method:"POST",headers:{Origin:"https://example.com"}})
  assert.equal(forbidden.status,403)
})

test("radar scan failures do not advance the stored checkpoint", async (t) => {
  const api=await withApi(t,{radarFails:true})
  const result=await fetch(`${api.baseUrl}/api/radar/scan/step`,{method:"POST"})
  assert.equal(result.status,502)
  const state=await fetch(`${api.baseUrl}/api/radar/cache`).then(response=>response.json())
  assert.equal(state.scan.nextStart,0)
  assert.equal(state.scan.complete,false)
})

test("radar page returns undiscounted games and leaves the sale catalog unchanged", async (t) => {
  const api = await withApi(t)
  await importFull(api.baseUrl, api.token)
  const before = await fetch(`${api.baseUrl}/api/catalog?limit=10`).then(response => response.json())
  const response = await fetch(`${api.baseUrl}/api/radar/steam-page?start=0`)
  const page = await response.json()
  assert.equal(response.status, 200)
  assert.equal(page.total, 3)
  assert.deepEqual(page.items.map(item => item.appid), [100])
  assert.equal(page.items[0].discountPercent, 0)
  const after = await fetch(`${api.baseUrl}/api/catalog?limit=10`).then(response => response.json())
  assert.equal(after.total, before.total)
  const invalid = await fetch(`${api.baseUrl}/api/radar/steam-page?start=1`)
  assert.equal(invalid.status, 400)
})

async function importFull(baseUrl, token) {
  const response = await fetch(`${baseUrl}/api/import/full`, { method: "POST", headers: { "x-import-token": token } })
  assert.equal(response.status, 202)
  return waitForIdle(baseUrl)
}

test("full import publishes a deduplicated catalog and the API filters before paging", async (t) => {
  const api = await withApi(t)
  const status = await importFull(api.baseUrl, api.token)
  assert.equal(status.state, "complete")
  assert.equal(status.steamItems, 4)
  assert.equal(status.stats.discountedItems, 4)
  assert.equal(status.games, 2)

  const response = await fetch(`${api.baseUrl}/api/catalog?type=game&minDiscount=50&genre=strategy&page=1&limit=1&sort=discount`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.total, 2)
  assert.equal(result.page, 1)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].appid, 102)
})

test("API can return the full catalog snapshot in one paged request", async (t) => {
  const api = await withApi(t)
  await importFull(api.baseUrl, api.token)
  const result = await fetch(`${api.baseUrl}/api/catalog?limit=50000&page=1`).then((response) => response.json())
  assert.equal(result.total, 3)
  assert.equal(result.items.length, 3)
  const status = await fetch(`${api.baseUrl}/api/import/status`).then((response) => response.json())
  assert.equal(status.coverage.games, 2)
  assert.equal(status.coverage.matchMetadataGames, 2)
})

test("exchange-rate API serves the daily cached CNB rate", async (t) => {
  resetExchangeRateCache()
  let requests = 0
  const api = await withApi(t, { fetchImpl: async () => {
    requests++
    return new Response('<kurzy datum="12.11.2026"><radek kod="EUR" mnozstvi="1" kurz="25,000"/></kurzy>')
  } })
  const health = await fetch(`${api.baseUrl}/health`).then(response => response.json())
  assert.equal(health.apiVersion, 4)
  const response = await fetch(`${api.baseUrl}/api/exchange-rates`)
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.rates.EUR, 25)
  assert.equal(result.rates.CZK, 1)
  assert.equal(requests, 1)
  resetExchangeRateCache()
})

test("catalog request enriches Metacritic from Steam appdetails and persists checked results", async (t) => {
  const requests = []
  const api = await withApi(t, {
    fetchSteamAppDetails: async (appid) => {
      requests.push(appid)
      return { metacriticScore: appid === 100 ? 86 : null }
    },
    metacriticGapMs: 0,
    metacriticEligibleAppid: 100,
    metacriticAutoRefresh: true,
  })
  await importFull(api.baseUrl, api.token)

  const pending = await fetch(`${api.baseUrl}/api/catalog?type=game&limit=10`)
  assert.equal(pending.status, 200) // katalog zůstává dostupný i při obohacování
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const status = await fetch(`${api.baseUrl}/api/import/status`).then((response) => response.json())
    if (!status.metacriticRunning) break
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const result = await fetch(`${api.baseUrl}/api/catalog?type=game&minMetacritic=80&limit=10`).then((response) => response.json())
  assert.deepEqual(result.items.map((game) => [game.appid, game.metacriticScore]), [[100, 86]])
  assert.deepEqual(requests, [100])
  const status = await fetch(`${api.baseUrl}/api/import/status`).then((response) => response.json())
  assert.equal(status.coverage.metacriticGames, 1)

  // Catalog refresh must carry the score and negative-result cache forward.
  const refreshed = await fetch(`${api.baseUrl}/api/import/full`, { method: "POST", headers: { "x-import-token": api.token } })
  assert.equal(refreshed.status, 202)
  await waitForIdle(api.baseUrl)
  const pendingRefresh = await fetch(`${api.baseUrl}/api/catalog?type=game&minMetacritic=80&limit=10`)
  assert.equal(pendingRefresh.status, 200)
  const afterRefresh = await fetch(`${api.baseUrl}/api/catalog?type=game&minMetacritic=80&limit=10`).then((response) => response.json())
  assert.deepEqual(afterRefresh.items.map((game) => game.metacriticScore), [86])
  assert.deepEqual(requests, [100])
})

test("sample import never replaces the published catalog", async (t) => {
  const api = await withApi(t)
  await importFull(api.baseUrl, api.token)
  const sample = await fetch(`${api.baseUrl}/api/import/sample`, { method: "POST", headers: { "x-import-token": api.token } })
  assert.equal(sample.status, 202)
  const state = await waitForIdle(api.baseUrl)
  assert.equal(state.state, "sample-complete")
  const result = await fetch(`${api.baseUrl}/api/catalog?type=game&limit=10`).then((response) => response.json())
  assert.deepEqual(result.items.map((game) => game.appid), [102, 100])
})

test("catalog is fresh until 24 hours after its last complete import", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "steamradar-cache-"))
  const store = createCatalogStore(await openCatalogDatabase(join(directory, "catalog.sqlite")))
  t.after(async () => {
    store.close()
    await rm(directory, { recursive: true, force: true })
  })
  const completedAt = 1_800_000_000_000
  store.publish({ completedAt, stats: { games: 1 }, requests: 2, durationMs: 10 })

  assert.equal(store.status(completedAt + 24 * 60 * 60 * 1000 - 1).stale, false)
  assert.equal(store.status(completedAt + 24 * 60 * 60 * 1000).stale, true)
})

test("Metacritic candidates are popularity-ranked, batch-limited, and cache missing scores for 30 days", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "steamradar-metacritic-cache-"))
  const store = createCatalogStore(await openCatalogDatabase(join(directory, "catalog.sqlite")))
  t.after(async () => { store.close(); await rm(directory, { recursive: true, force: true }) })
  const now = Date.now()
  store.insertPage(Array.from({ length: 30 }, (_, index) => ({
    ...sampleGames[0], appid: 1000 + index, productKey: `app:${1000 + index}`,
    productType: "game", discountPercent: 25, reviewCount: 5000 - index,
  })))
  store.publish({ completedAt: now, stats: { games: 30 }, requests: 0, durationMs: 0 })
  const candidates = store.metacriticCandidates(now, 30 * 24 * 60 * 60 * 1000, 24)
  assert.equal(candidates.length, 24)
  assert.equal(candidates[0], 1000)

  store.storeMetacriticScore(1000, null, now)
  assert.equal(store.metacriticCandidates(now, 30 * 24 * 60 * 60 * 1000, 24).includes(1000), false)
  assert.equal(store.metacriticCandidates(now + 31 * 24 * 60 * 60 * 1000, 30 * 24 * 60 * 60 * 1000, 24).includes(1000), true)
})

test("published catalog survives an API restart against the same SQLite file", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "steamradar-restart-"))
  const dbPath = join(directory, "catalog.sqlite")
  const token = "restart-test-token-with-at-least-thirty-two-characters"
  const steam = {
    async fetchSalePage() { return { totalCount: 1, rows: [sampleGames[0]] } },
    async fetchMetadata() { return [{ appid: 100, appType: "game", tags: ["Turn-Based Tactics"], steamTagWeights: [], reviewPercent: 90, reviewCount: 500 }] },
    async fetchTagDictionary() { return [{ tagid: 1, english_name: "Strategy" }] },
  }
  let server
  async function start() {
    server = createApiServer({ dbPath, steam, importToken: token, autoRefresh: false, rateLimit: { limit: 100, windowMs: 1000 } })
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    return `http://127.0.0.1:${server.address().port}`
  }
  async function stop() {
    if (!server) return
    const current = server
    server = null
    current.closeAllConnections()
    await new Promise(resolve => current.close(resolve))
  }
  t.after(async () => { await stop(); await rm(directory, { recursive: true, force: true }) })

  let baseUrl = await start()
  await importFull(baseUrl, token)
  await stop()

  baseUrl = await start()
  const restored = await fetch(`${baseUrl}/api/catalog?limit=10`).then(response => response.json())
  assert.equal(restored.total, 1)
  assert.equal(restored.items[0].appid, 100)
  assert.equal(restored.catalog.stale, false)
})

test("GG.deals endpoint calls the provider only on POST and never caches prices", async (t) => {
  const calls = []
  const api = await withApi(t, { ggDealsLookup: async (appid, options) => {
    calls.push({ appid, options })
    return { appid, region: "eu", checkedAt: Date.now(), price: null, source: "GG.deals" }
  } })
  const get = await fetch(`${api.baseUrl}/api/ggdeals/lookup`)
  assert.equal(get.status, 404)
  assert.equal(calls.length, 0)

  const response = await fetch(`${api.baseUrl}/api/ggdeals/lookup`, {
    method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ appid: 100 }),
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get("cache-control"), "no-store")
  assert.equal(response.headers.get("access-control-allow-origin"), "http://localhost:3000")
  assert.deepEqual(calls.map(call => call.appid), [100])
  assert.equal((await fetch(`${api.baseUrl}/api/import/status`).then(result => result.json())).products, 0)
})

test("failed full import preserves the last complete catalog and marks it stale", async (t) => {
  const api = await withApi(t)
  await importFull(api.baseUrl, api.token)
  api.setFailure(2)
  const state = await importFull(api.baseUrl, api.token)
  assert.equal(state.state, "stale")
  assert.equal(state.stale, true)
  const result = await fetch(`${api.baseUrl}/api/catalog?type=game&limit=10`).then((response) => response.json())
  assert.deepEqual(result.items.map((game) => game.appid), [102, 100])
})

test("first catalog request starts a cache fill and returns 202 until ready", async (t) => {
  const api = await withApi(t, { autoRefresh: true })
  const initial = await fetch(`${api.baseUrl}/api/catalog`)
  assert.equal(initial.status, 202)
  const status = await waitForIdle(api.baseUrl)
  assert.equal(status.state, "complete")
  const catalog = await fetch(`${api.baseUrl}/api/catalog?limit=10`).then((response) => response.json())
  assert.equal(catalog.total, 3)
})

test("Match Score can filter and globally order results before pagination", async (t) => {
  const api = await withApi(t)
  await importFull(api.baseUrl, api.token)
  const profile = encodeURIComponent(JSON.stringify({ strongGenres: ["turn_based_tactics"] }))
  const response = await fetch(`${api.baseUrl}/api/catalog?type=game&minMatch=40&sort=match&profile=${profile}&limit=1`)
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.total, 2)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].appid, 100)
  assert.equal(result.items[0].matchScore, 55)
})

test("wishlist filtering is applied to the whole catalog before pagination", async (t) => {
  const api = await withApi(t)
  await importFull(api.baseUrl, api.token)
  const result = await fetch(`${api.baseUrl}/api/catalog?type=game&onlyWatchlist=true&watchlist=100,102&limit=1&page=1`).then((response) => response.json())
  assert.equal(result.total, 2)
  assert.equal(result.items.length, 1)
  assert.ok([100, 102].includes(result.items[0].appid))
})

test("browser API CORS allows the configured local UI origin and rejects others", async (t) => {
  const api = await withApi(t)
  const allowed = await fetch(`${api.baseUrl}/api/import/status`, { headers: { origin: "http://localhost:3000" } })
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:3000")
  const preflight = await fetch(`${api.baseUrl}/api/catalog`, {
    method: "OPTIONS",
    headers: { origin: "http://127.0.0.1:3000", "access-control-request-method": "GET" },
  })
  assert.equal(preflight.status, 204)
  const rejected = await fetch(`${api.baseUrl}/api/import/status`, { headers: { origin: "https://untrusted.example" } })
  assert.equal(rejected.headers.get("access-control-allow-origin"), null)
})

test("simultaneous imports are rejected and API calls are rate limited", async (t) => {
  const api = await withApi(t, { saleDelayMs: 30, rateLimit: { limit: 100, windowMs: 1000 } })
  const first = await fetch(`${api.baseUrl}/api/import/full`, { method: "POST", headers: { "x-import-token": api.token } })
  assert.equal(first.status, 202)
  const second = await fetch(`${api.baseUrl}/api/import/full`, { method: "POST", headers: { "x-import-token": api.token } })
  assert.equal(second.status, 409)
  await waitForIdle(api.baseUrl)

  const limited = await withApi(t, { rateLimit: { limit: 1, windowMs: 1000 } })
  assert.equal((await fetch(`${limited.baseUrl}/health`)).status, 200)
  assert.equal((await fetch(`${limited.baseUrl}/health`)).status, 429)
})

test("import endpoints reject weak server tokens even when the caller knows the value", async (t) => {
  const api = await withApi(t, { importToken: "weak-token" })
  const response = await fetch(`${api.baseUrl}/api/import/full`, {
    method: "POST", headers: { "x-import-token": "weak-token" },
  })
  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /alespoň 32 znaků/)
})

test("full import paginates past 50000 items, deduplicates, classifies products, and publishes complete catalog", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "steamradar-large-"))
  const token = "large-catalog-test-token-with-at-least-thirty-two-chars"
  const totalAvailable = 50_250
  const pageSize = 2_500
  const visitedOffsets = []
  // 50,250 Steam rows:
  // - index 0..50_099: unique apps (50,100 apps: every 10th is DLC, rest are games -> 45,090 games, 5,010 DLC)
  // - index 50_100..50_149: 50 duplicate rows of app:1..app:50 (deduplication across pages)
  // - index 50_150..50_199: 50 packages (sub:1..sub:50)
  // - index 50_200..50_249: 50 bundles (bundle:1..bundle:50)
  function buildRow(index) {
    if (index < 50_100) {
      const appid = index + 1
      return {
        productKey: `app:${appid}`,
        appid,
        packageId: null,
        productType: "unknown",
        name: `App ${appid}`,
        headerImage: null,
        steamUrl: `https://store.steampowered.com/app/${appid}/`,
        currency: "EUR",
        priceInitialCents: 2000,
        priceFinalCents: 1000,
        discountPercent: 50,
        reviewPercent: 90,
        reviewCount: 100,
        releaseYear: 2024,
        platforms: ["win"],
      }
    }
    if (index < 50_150) {
      const appid = (index - 50_100) + 1
      return {
        productKey: `app:${appid}`,
        appid,
        packageId: null,
        productType: "unknown",
        name: `App ${appid}`,
        headerImage: null,
        steamUrl: `https://store.steampowered.com/app/${appid}/`,
        currency: "EUR",
        priceInitialCents: 2000,
        priceFinalCents: 1000,
        discountPercent: 50,
        reviewPercent: 90,
        reviewCount: 100,
        releaseYear: 2024,
        platforms: ["win"],
      }
    }
    if (index < 50_200) {
      const packageId = (index - 50_150) + 1
      return {
        productKey: `sub:${packageId}`,
        appid: null,
        packageId,
        productType: "package",
        name: `Package ${packageId}`,
        headerImage: null,
        steamUrl: `https://store.steampowered.com/sub/${packageId}/`,
        currency: "EUR",
        priceInitialCents: 4000,
        priceFinalCents: 2000,
        discountPercent: 50,
        reviewPercent: null,
        reviewCount: null,
        releaseYear: 2024,
        platforms: ["win"],
      }
    }
    const bundleId = (index - 50_200) + 1
    return {
      productKey: `bundle:${bundleId}`,
      appid: null,
      packageId: bundleId,
      productType: "bundle",
      name: `Bundle ${bundleId}`,
      headerImage: null,
      steamUrl: `https://store.steampowered.com/bundle/${bundleId}/`,
      currency: "EUR",
      priceInitialCents: 6000,
      priceFinalCents: 3000,
      discountPercent: 50,
      reviewPercent: null,
      reviewCount: null,
      releaseYear: 2024,
      platforms: ["win"],
    }
  }

  const steam = {
    async fetchSalePage(start, count) {
      visitedOffsets.push(start)
      const end = Math.min(totalAvailable, start + count)
      const rows = []
      for (let i = start; i < end; i += 1) rows.push(buildRow(i))
      return { totalCount: totalAvailable, rows }
    },
    async fetchMetadata(appids) {
      return appids.map((appid) => ({
        appid,
        appType: appid % 10 === 0 ? "dlc" : "game",
        tags: ["Strategy"],
        steamTagWeights: [{ id: 1, name: "Strategy", weight: 10, rank: 1 }],
        genres: ["strategy"],
        reviewPercent: 90,
        reviewCount: 100,
      }))
    },
    async fetchTagDictionary() {
      return [{ tagid: 1, english_name: "Strategy" }]
    },
  }

  const server = createApiServer({
    dbPath: join(directory, "catalog.sqlite"),
    steam,
    importToken: token,
    pageSize,
    requestGapMs: 0,
    autoRefresh: false,
    rateLimit: { limit: 100, windowMs: 10_000 },
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })

  const status = await importFull(baseUrl, token)
  assert.equal(status.state, "complete")
  assert.equal(status.stale, false)
  assert.equal(status.totalAvailable, 50_250)
  assert.equal(status.steamItems, 50_250)
  assert.equal(status.products, 50_200) // 50,100 unique apps + 50 packages + 50 bundles (50 duplicates collapsed)
  assert.equal(status.games, 45_090)
  assert.equal(status.dlc, 5_010)
  assert.equal(status.packages, 100) // packages + bundles
  assert.equal(status.stats.bundles, 50)
  assert.equal(status.unknown, 0)
  assert.ok(visitedOffsets.includes(50_000), "pagination must advance past offset 50,000")
  assert.equal(visitedOffsets.at(-1), 50_000)

  // Verify complete published catalog can be read across API pages without truncation
  const page1 = await fetch(`${baseUrl}/api/catalog?limit=50000&page=1&sort=discount`).then((r) => r.json())
  assert.equal(page1.total, 50_200)
  assert.equal(page1.items.length, 50_000)
  const page2 = await fetch(`${baseUrl}/api/catalog?limit=50000&page=2&sort=discount`).then((r) => r.json())
  assert.equal(page2.total, 50_200)
  assert.equal(page2.items.length, 200)
  assert.equal(page1.items.length + page2.items.length, 50_200)
})

test("full import aborts on stuck repeating pages and preserves the previous complete catalog", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "steamradar-stuck-"))
  const token = "stuck-pagination-test-token-with-at-least-thirty-two-chars"
  let stuckMode = false
  const steam = {
    async fetchSalePage(start, count) {
      if (stuckMode) {
        return { totalCount: 100_000, rows: [sampleGames[0], sampleGames[2]] }
      }
      return { totalCount: 2, rows: [sampleGames[0], sampleGames[2]].slice(start, start + count) }
    },
    async fetchMetadata(appids) {
      return appids.map((appid) => ({ appid, appType: "game", tags: ["Strategy"], steamTagWeights: [], genres: ["strategy"] }))
    },
    async fetchTagDictionary() { return [{ tagid: 1, english_name: "Strategy" }] },
  }
  const server = createApiServer({
    dbPath: join(directory, "catalog.sqlite"),
    steam,
    importToken: token,
    pageSize: 2,
    requestGapMs: 0,
    autoRefresh: false,
    rateLimit: { limit: 100, windowMs: 10_000 },
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })

  const first = await importFull(baseUrl, token)
  assert.equal(first.state, "complete")
  assert.equal(first.games, 2)

  stuckMode = true
  const failed = await importFull(baseUrl, token)
  assert.equal(failed.state, "stale")
  assert.equal(failed.stale, true)
  assert.match(failed.error, /opakující se stránky/)

  // Previous complete catalog must still be returned intact
  const preserved = await fetch(`${baseUrl}/api/catalog?limit=50000&page=1`).then((r) => r.json())
  assert.equal(preserved.total, 2)
  assert.deepEqual(preserved.items.map((g) => g.appid).sort((a, b) => a - b), [100, 102])
})
