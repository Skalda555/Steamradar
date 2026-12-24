import { createServer } from "node:http"
import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import { gzipSync } from "node:zlib"
import { createCatalogStore, normalizeSearch, openCatalogDatabase } from "./db.mjs"
import { createSteamClient, decodeMetadata } from "./steam.mjs"
import { scoreGame as scoreMatch } from "./match-score.mjs"
import { configuredGGDealsApiKey, lookupGGDeals } from "./ggdeals.mjs"
import { fetchFeaturedGames, fetchSteamAppDetails, fetchSteamSpy, searchSteamGames } from "./steam-live.mjs"
import { handleSteamAuth } from "./steam-auth.mjs"
import { getExchangeRates } from "./exchange-rates.mjs"
import { createRadarCache } from "./radar-cache.mjs"

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000
export const STEAM_PAGE_SIZE = 100
export const CATALOG_PAGE_LIMIT = 50_000
const MAX_REPEATED_PAGES = 3
const METACRITIC_MAX_PER_BATCH = 24
const METACRITIC_RECHECK_MS = 30 * 24 * 60 * 60 * 1000

export function createApiServer(options = {}) {
  const dbPath = options.dbPath ?? process.env.STEAMRADAR_DB_PATH ?? "./data/catalog.sqlite"
  const importToken = options.importToken ?? process.env.STEAMRADAR_IMPORT_TOKEN ?? ""
  const pageSize = options.pageSize ?? STEAM_PAGE_SIZE
  const configuredGapMs = options.requestGapMs ?? Number(process.env.STEAM_REQUEST_GAP_MS ?? 1000)
  const requestGapMs = Math.max(1000, Math.min(10_000, Number.isFinite(configuredGapMs) ? configuredGapMs : 1000))
  const autoRefresh = options.autoRefresh ?? true
  const logger = options.logger ?? console
  const configuredOrigins = options.corsOrigins ?? process.env.STEAMRADAR_CORS_ORIGINS
    ?? `http://localhost:3000,http://127.0.0.1:3000${process.env.STEAMRADAR_PUBLIC_URL ? `,${process.env.STEAMRADAR_PUBLIC_URL}` : ""}`
  const corsOrigins = new Set((Array.isArray(configuredOrigins) ? configuredOrigins : configuredOrigins.split(","))
    .map((origin) => String(origin).trim()).filter(Boolean))
  const databasePromise = openCatalogDatabase(dbPath)
  let storePromise = databasePromise.then(createCatalogStore)
  const radarCachePromise = databasePromise.then(createRadarCache)
  let radarStepPromise = null
  let radarScanPromise = null
  let radarScanError = null
  let radarLatestPage = null
  let radarRecentPages = []
  let activeImport = null
  let activeStats = null
  let activeMetacritic = null
  let shuttingDown = false
  const windows = new Map()
  const ggDealsWindows = new Map()
  const rateLimit = options.rateLimit ?? { limit: 60, windowMs: 60_000 }
  const requestCounter = { count: 0 }
  let radarDictionaryPromise = null
  const steam = options.steam ?? createSteamClient({
    gapMs: requestGapMs,
    fetchImpl: options.fetchImpl ?? fetch,
    onRequest() { requestCounter.count += 1 },
  })

  const server = createServer((request, response) => {
    void handleRequest(request, response).catch((error) => {
      logger.error?.(JSON.stringify({ event: "api_error", message: safeMessage(error) }))
      sendJson(response, 500, { error: "Internal server error" })
    })
  })
  server.on("close", () => {
    shuttingDown = true
    void Promise.allSettled([radarScanPromise,radarStepPromise].filter(Boolean))
      .then(() => databasePromise).then((db) => db.close()).catch(() => {})
  })

  async function scanRadarPage() {
    const cache=await radarCachePromise
    const state=cache.status()
    if(state.complete)return {scan:state,items:[],removedIds:[]}
    const start=state.nextStart
    const page=await steam.fetchRadarPage(start,STEAM_PAGE_SIZE)
    if(!Number.isSafeInteger(page.totalCount)||page.totalCount<0)throw new Error("Steam nevrátil celkový počet položek.")
    if(start<page.totalCount&&page.rows.length===0)throw new Error("Steam vrátil předčasně prázdnou stránku.")
    const rows=page.rows.filter(row=>row.appid&&row.discountPercent===0)
    const known=new Map(rows.map(row=>[row.appid,cache.known(row.appid)]))
    const missing=[...new Set(rows.filter(row=>!known.get(row.appid)&&!cache.knownNonGame(row.appid)).map(row=>row.appid))]
    let metadata=new Map()
    if(missing.length){
      if(!radarDictionaryPromise)radarDictionaryPromise=steam.fetchTagDictionary().then(tags=>{
        if(!Array.isArray(tags)||!tags.length)throw new Error("Steam nevrátil seznam tagů.")
        return tags
      }).catch(error=>{radarDictionaryPromise=null;throw error})
      const dictionary=await radarDictionaryPromise
      const raw=await steam.fetchMetadata(missing)
      metadata=options.steam?.fetchMetadata?metadataMap(raw,dictionary):decodeMetadata(raw,dictionary)
    }
    let unverified=0
    const excludedIds=[]
    const items=rows.flatMap(row=>{
      const old=known.get(row.appid)
      if(!old&&cache.knownNonGame(row.appid))return []
      const details=metadata.get(row.appid)
      if(!old&&(!details||details.appType==="unknown")){unverified++;return []}
      if(!old&&details.appType!=="game"){excludedIds.push(row.appid);return []}
      const item={...(old??{}),appid:row.appid,name:row.name,headerImage:row.headerImage,steamUrl:row.steamUrl,
        currency:row.currency,priceInitial:row.priceInitialCents??row.priceInitial??null,priceFinal:row.priceFinalCents??row.priceFinal??null,
        discountPercent:0,releaseYear:row.releaseYear??old?.releaseYear??null,reviewPercent:details?.reviewPercent??row.reviewPercent??old?.reviewPercent??null,
        reviewCount:details?.reviewCount??row.reviewCount??old?.reviewCount??null,
        genres:details?.genres??old?.genres??[],tags:details?.tags??old?.tags??[],
        steamTagWeights:details?.steamTagWeights??old?.steamTagWeights??[],
        tagSource:details?.steamTagWeights?.length?"steam-store-browse":old?.tagSource??null,
        platforms:row.platforms??old?.platforms??[],categories:details?.categories??old?.categories??[],
        appType:"game",isFree:details?.isFree??old?.isFree??false,lastVerifiedAt:Date.now()}
      return [item]
    })
    const removedIds=[...new Set(page.rows.filter(row=>row.appid&&row.discountPercent>0).map(row=>row.appid))]
    const scan=cache.savePage(start,page.totalCount,items,removedIds,unverified,excludedIds)
    return {start,scan,items,removedIds}
  }

  function startRadarScan() {
    if (radarScanPromise || radarStepPromise) return
    radarScanError = null
    radarLatestPage = null
    radarRecentPages = []
    radarScanPromise = Promise.resolve().then(async () => {
      const cache = await radarCachePromise
      while (!shuttingDown) {
        if (cache.status().complete) return
        radarLatestPage = await scanRadarPage()
        radarRecentPages.push(radarLatestPage)
        if (radarRecentPages.length > 20) radarRecentPages.shift()
      }
    }).catch((error) => {
      radarScanError = safeMessage(error)
      logger.error?.(JSON.stringify({ event: "radar_scan_error", message: radarScanError }))
    }).finally(() => { radarScanPromise = null })
  }

  async function getRadarScanState(afterStart = -100) {
    const cache = await radarCachePromise
    return {
      scan: cache.status(),
      running: Boolean(radarScanPromise),
      error: radarScanError,
      latestPage: radarLatestPage,
      latestPages: radarRecentPages.filter((page) => page.start > afterStart),
    }
  }

  async function handleRequest(request, response) {
    const origin = request.headers.origin
    if (origin && corsOrigins.has(origin)) {
      response.setHeader("Access-Control-Allow-Origin", origin)
      response.setHeader("Vary", "Origin")
    }
    if (request.method === "OPTIONS") {
      if (!origin || !corsOrigins.has(origin)) {
        sendJson(response, 403, { error: "Origin is not allowed." }, request)
        return
      }
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
      response.setHeader("Access-Control-Allow-Headers", "authorization, content-type, x-import-token")
      response.setHeader("Access-Control-Max-Age", "600")
      response.writeHead(204)
      response.end()
      return
    }
    const ip = request.socket.remoteAddress ?? "unknown"
    if (!takeRateLimit(windows, ip, rateLimit, Date.now())) {
      response.setHeader("Retry-After", String(Math.ceil(rateLimit.windowMs / 1000)))
      sendJson(response, 429, { error: "Příliš mnoho požadavků." })
      return
    }
    const url = new URL(request.url ?? "/", "http://localhost")
    const store = await storePromise
    const radarOriginAllowed = !origin || corsOrigins.has(origin) || (() => {
      try { const parsed = new URL(origin); return ["http:", "https:"].includes(parsed.protocol) && parsed.host === request.headers.host }
      catch { return false }
    })()

    if (url.pathname.startsWith("/steam/")) {
      const authResponse = await handleSteamAuth(toWebRequest(request, url), { fetchImpl: options.fetchImpl ?? fetch })
      await sendWebResponse(response, authResponse)
      return
    }

    if (request.method === "GET" && url.pathname === "/api/exchange-rates") {
      try {
        sendJsonNoStore(response, 200, await getExchangeRates({ fetchImpl: options.fetchImpl ?? fetch }))
      } catch {
        sendJsonNoStore(response, 503, { error: "Kurz ČNB pro přepočet cen není dostupný." })
      }
      return
    }

    if (request.method === "GET" && url.pathname === "/api/radar/cache") {
      const afterRaw=url.searchParams.get("after")
      if(afterRaw!==null){
        const limitRaw=url.searchParams.get("limit")??"5000"
        if(!/^\d{1,10}$/.test(afterRaw)||!/^\d{1,5}$/.test(limitRaw)||Number(limitRaw)<1||Number(limitRaw)>5000){
          sendJsonNoStore(response,400,{error:"Neplatná stránka uloženého radaru."});return
        }
        const cache=await radarCachePromise
        sendJsonNoStore(response,200,cache.listAfter(Number(afterRaw),Number(limitRaw)))
        return
      }
      const raw=url.searchParams.get("offset")??"0"
      if(!/^\d{1,7}$/.test(raw)){sendJsonNoStore(response,400,{error:"Neplatná stránka uloženého radaru."});return}
      const cache=await radarCachePromise
      sendJsonNoStore(response,200,cache.list(Number(raw),1000))
      return
    }

    if (request.method === "GET" && url.pathname === "/api/radar/scan/status") {
      const raw=url.searchParams.get("afterStart")??"-100"
      if(!/^-?\d{1,10}$/.test(raw)){sendJsonNoStore(response,400,{error:"Neplatný průběh hledání."});return}
      sendJsonNoStore(response,200,await getRadarScanState(Number(raw)))
      return
    }

    if (request.method === "POST" && url.pathname === "/api/radar/scan/start") {
      if(!radarOriginAllowed){sendJsonNoStore(response,403,{error:"Nepovolený původ."});return}
      if(radarStepPromise){sendJsonNoStore(response,409,{error:"Počkejte na dokončení aktuální stránky."});return}
      const cache=await radarCachePromise
      if(!cache.status().complete)startRadarScan()
      sendJsonNoStore(response,200,await getRadarScanState(cache.status().nextStart-100))
      return
    }

    if (request.method === "POST" && url.pathname === "/api/radar/scan/restart") {
      if(!radarOriginAllowed){sendJsonNoStore(response,403,{error:"Nepovolený původ."});return}
      if(radarStepPromise||radarScanPromise){sendJsonNoStore(response,409,{error:"Počkejte na dokončení aktuální stránky."});return}
      const cache=await radarCachePromise
      if(!cache.status().complete){sendJsonNoStore(response,409,{error:"Nejdříve dokončete nebo obnovte rozečtené hledání."});return}
      sendJsonNoStore(response,200,{scan:cache.restart()})
      return
    }

    if (request.method === "POST" && url.pathname === "/api/radar/scan/step") {
      if(!radarOriginAllowed){sendJsonNoStore(response,403,{error:"Nepovolený původ."});return}
      if(radarScanPromise){sendJsonNoStore(response,409,{error:"Hledání už pokračuje na serveru."});return}
      if(!radarStepPromise){
        radarStepPromise=scanRadarPage().finally(()=>{radarStepPromise=null})
      }
      try {sendJsonNoStore(response,200,await radarStepPromise)}
      catch(error){
        logger.error?.(JSON.stringify({event:"radar_scan_error",message:safeMessage(error)}))
        sendJsonNoStore(response,502,{error:"Hledání se přerušilo. Uložený průběh zůstává zachován; zkuste pokračovat."})
      }
      return
    }

    if (request.method === "GET" && url.pathname === "/api/radar/steam-page") {
      const raw = url.searchParams.get("start") ?? "0"
      if (!/^\d{1,7}$/.test(raw) || Number(raw) % STEAM_PAGE_SIZE !== 0) {
        sendJsonNoStore(response, 400, { error: "Neplatná stránka radaru." })
        return
      }
      try {
        if (!radarDictionaryPromise) radarDictionaryPromise = steam.fetchTagDictionary().then(tags => {
          if (!Array.isArray(tags) || !tags.length) throw new Error("Steam nevrátil seznam tagů.")
          return tags
        }).catch(error => { radarDictionaryPromise = null; throw error })
        const dictionary = await radarDictionaryPromise
        const start = Number(raw)
        const page = await steam.fetchRadarPage(start, STEAM_PAGE_SIZE)
        if (!Number.isSafeInteger(page.totalCount) || page.totalCount < 0) throw new Error("Steam nevrátil celkový počet položek.")
        if (start < page.totalCount && page.rows.length === 0) throw new Error("Steam vrátil prázdnou stránku před koncem seznamu.")
        const rows = page.rows.filter(row => row.appid && row.discountPercent === 0)
        const ids = [...new Set(rows.map(row => row.appid))]
        const metadataRows = ids.length ? await steam.fetchMetadata(ids) : []
        const metadata = options.steam?.fetchMetadata ? metadataMap(metadataRows, dictionary) : decodeMetadata(metadataRows, dictionary)
        const items = rows.flatMap(row => {
          const details = metadata.get(row.appid)
          if (details?.appType !== "game") return []
          return [{ appid: row.appid, name: row.name, headerImage: row.headerImage, steamUrl: row.steamUrl,
            currency: row.currency, priceInitial: row.priceInitialCents, priceFinal: row.priceFinalCents,
            discountPercent: 0, reviewPercent: details.reviewPercent ?? row.reviewPercent,
            reviewCount: details.reviewCount ?? row.reviewCount, genres: details.genres ?? [],
            tags: details.tags ?? [], steamTagWeights: details.steamTagWeights ?? [],
            tagSource: details.steamTagWeights?.length ? "steam-store-browse" : null,
            platforms: row.platforms ?? [], categories: details.categories ?? [], appType: "game",
            isFree: details.isFree ?? false, lastVerifiedAt: Date.now() }]
        })
        const unverified = rows.filter(row => !metadata.has(row.appid) || metadata.get(row.appid)?.appType === "unknown").length
        sendJsonNoStore(response, 200, { start, total: page.totalCount, items, unverified })
      } catch (error) {
        logger.error?.(JSON.stringify({ event: "radar_steam_page_error", message: safeMessage(error) }))
        sendJsonNoStore(response, 502, { error: "Hry ze Steamu se nepodařilo načíst. Zkuste hledání znovu." })
      }
      return
    }

    if (request.method === "POST" && url.pathname === "/api/ggdeals/lookup") {
      const ggLimit = options.ggDealsRateLimit ?? { limit: 1000, windowMs: 60 * 60 * 1000 }
      if (!takeRateLimit(ggDealsWindows, ip, ggLimit, Date.now())) {
        response.setHeader("Retry-After", String(Math.ceil(ggLimit.windowMs / 1000)))
        sendJson(response, 429, { error: "GG.deals: dosažen hodinový limit. Zkuste to později." }, request)
        return
      }
      const body = await readJsonBody(request)
      if (!body.ok) { sendJson(response, body.status, { error: body.error }, request); return }
      try {
        const result = await (options.ggDealsLookup ?? lookupGGDeals)(body.value.appid, {
          apiKey: options.ggDealsApiKey ?? configuredGGDealsApiKey(),
          fetchImpl: options.fetchImpl ?? fetch,
        })
        sendJsonNoStore(response, 200, result)
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : 502
        sendJsonNoStore(response, status, { error: safeMessage(error) })
      }
      return
    }

    if (request.method === "POST" && url.pathname === "/api/steam/search") {
      const body = await readJsonBody(request)
      if (!body.ok) { sendJson(response, body.status, { error: body.error }, request); return }
      try {
        sendJsonNoStore(response, 200, await searchSteamGames(body.value.term, options.fetchImpl ?? fetch))
      } catch (error) {
        sendJsonNoStore(response, Number.isInteger(error?.status) ? error.status : 502, { error: safeMessage(error) })
      }
      return
    }

    if (request.method === "POST" && url.pathname === "/api/steam/featured") {
      try {
        sendJsonNoStore(response, 200, await fetchFeaturedGames(options.fetchImpl ?? fetch))
      } catch (error) {
        sendJsonNoStore(response, Number.isInteger(error?.status) ? error.status : 502, { error: safeMessage(error) })
      }
      return
    }

    if (request.method === "POST" && url.pathname === "/api/steam/detail") {
      const body = await readJsonBody(request)
      if (!body.ok) { sendJson(response, body.status, { error: body.error }, request); return }
      const appid = validAppId(body.value.appid)
      if (!appid) { sendJson(response, 400, { error: "Neplatné Steam App ID." }, request); return }
      const fetchedAt = Date.now()
      const [details, spy] = await Promise.all([
        fetchSteamAppDetails(appid, options.fetchImpl ?? fetch).catch(() => null),
        fetchSteamSpy(appid, options.fetchImpl ?? fetch).catch(() => null),
      ])
      sendJsonNoStore(response, 200, { appid, details, spy, fetchedAt })
      return
    }

    if (request.method === "POST" && url.pathname === "/api/steam/wishlist-prices") {
      const body = await readJsonBody(request)
      if (!body.ok) { sendJson(response, body.status, { error: body.error }, request); return }
      if (!Array.isArray(body.value.items) || body.value.items.length > 20) {
        sendJson(response, 400, { error: "Najednou lze ověřit nejvýše 20 her." }, request)
        return
      }
      const seen = new Set()
      const items = body.value.items.filter(item => validAppId(item?.appid) && typeof item.name === "string"
        && item.name.trim().length > 0 && item.name.length <= 180 && !seen.has(item.appid) && seen.add(item.appid))
      const fetchedAt = Date.now()
      const enriched = await mapBatches(items, 4, async item => ({
        appid: item.appid,
        name: item.name.trim(),
        details: await fetchSteamAppDetails(item.appid, options.fetchImpl ?? fetch).catch(() => null),
      }))
      sendJsonNoStore(response, 200, { items: enriched.filter(item => item.details), fetchedAt })
      return
    }

    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { ok: true, apiVersion: 4 })
      return
    }
    if (request.method === "GET" && url.pathname === "/api/import/status") {
      sendJson(response, 200, { ...store.status(), running: Boolean(activeImport || activeMetacritic) || store.lockIsHeld(),
        active: activeStats, metacriticRunning: Boolean(activeMetacritic), metacritic: activeMetacritic?.stats ?? null })
      return
    }
    if (request.method === "GET" && url.pathname === "/api/catalog") {
      let filters
      try { filters = parseFilters(url.searchParams) } catch (error) {
        sendJson(response, 400, { error: safeMessage(error) })
        return
      }
      let status = store.status()
      if (autoRefresh && status.stale && !activeImport && !store.lockIsHeld() && !shuttingDown) startImport("full")
      status = store.status()
      if (!status.stale && !activeImport && !store.lockIsHeld() && !shuttingDown) maybeStartMetacriticRefresh(store)
      const { where, params } = buildWhere(filters)
      let count
      try { count = store.queryCatalog({ where, params, orderBy: sortExpression(filters.sort), limit: 1, offset: 0 }).total }
      catch (error) { sendJson(response, 400, { error: safeMessage(error) }); return }
      if (count === 0 && !status.lastSuccessAt) {
        sendJson(response, 202, { items: [], total: 0, page: filters.page, limit: filters.limit,
          catalog: { ...status, running: Boolean(activeImport || activeMetacritic) || store.lockIsHeld(), active: activeStats } })
        return
      }
      const result = store.queryCatalog({
        where, params, orderBy: sortExpression(filters.sort), limit: filters.limit,
        offset: (filters.page - 1) * filters.limit,
      })
      const catalog = { ...status, running: Boolean(activeImport || activeMetacritic) || store.lockIsHeld(), active: activeStats,
        metacriticRunning: Boolean(activeMetacritic), metacritic: activeMetacritic?.stats ?? null }
      if (filters.minMatch > 0 || filters.sort === "match") {
        const profile = parseProfile(url.searchParams.get("profile"))
        if (!profile) {
          sendJson(response, 400, { error: "Řazení nebo filtr Match Score vyžaduje parametr profile." })
          return
        }
        const all = store.queryCatalog({ where, params, orderBy: sortExpression("name"), limit: null, offset: 0 }).rows
        const scored = all.map((game) => ({ game, score: scoreMatch(game, profile) }))
          .filter((entry) => entry.score !== null && entry.score >= filters.minMatch)
          .sort((a, b) => b.score - a.score || b.game.discount_percent - a.game.discount_percent)
        const page = scored.slice((filters.page - 1) * filters.limit, filters.page * filters.limit)
        sendJson(response, 200, { items: page.map((entry) => ({ ...entry.game, matchScore: entry.score })),
          total: scored.length, page: filters.page, limit: filters.limit, catalog }, request)
        return
      }
      sendJson(response, 200, { items: result.rows, total: result.total, page: filters.page, limit: filters.limit, catalog }, request)
      return
    }
    if (request.method === "POST" && (url.pathname === "/api/import/sample" || url.pathname === "/api/import/full")) {
      if (importToken.length < 32) {
        sendJson(response, 503, { error: "Importní endpoint vyžaduje serverový token dlouhý alespoň 32 znaků." })
        return
      }
      if (!authorized(request.headers["x-import-token"], importToken)) {
        sendJson(response, importToken ? 401 : 503, { error: importToken ? "Neplatný import token." : "Import vyžaduje nakonfigurovaný token." })
        return
      }
      if (activeImport) {
        sendJson(response, 409, { error: "Import již probíhá.", active: activeStats })
        return
      }
      if (activeMetacritic) {
        sendJson(response, 409, { error: "Obohacení Metacritic právě probíhá." })
        return
      }
      if (store.lockIsHeld()) {
        sendJson(response, 409, { error: "Import již probíhá v jiné instanci API." })
        return
      }
      const kind = url.pathname.endsWith("/sample") ? "sample" : "full"
      const job = startImport(kind)
      sendJson(response, 202, { accepted: true, kind, startedAt: activeStats.startedAt })
      void job
      return
    }
    sendJson(response, 404, { error: "Not found" })
  }

  function maybeStartMetacriticRefresh(store) {
    if (options.metacriticAutoRefresh === false || activeMetacritic || shuttingDown) return
    const now = Date.now()
    const intervalMs = options.metacriticRefreshIntervalMs ?? 24 * 60 * 60 * 1000
    const lastBatchAt = Number(store.getMeta("metacriticBatchAt") ?? 0)
    if (now - lastBatchAt < intervalMs) return
    const appids = store.metacriticCandidates(now, METACRITIC_RECHECK_MS, METACRITIC_MAX_PER_BATCH)
    if (!appids.length) return
    store.setMeta("metacriticBatchAt", now)
    const stats = { attempted: appids.length, checked: 0, scored: 0, failed: 0, startedAt: now }
    const job = runMetacriticRefresh(store, appids, stats)
    activeMetacritic = { job, stats }
    void job.finally(() => {
      if (activeMetacritic?.job === job) activeMetacritic = null
    }).catch(() => {})
  }

  async function runMetacriticRefresh(store, appids, stats) {
    const startedAt = Date.now()
    const gapMs = options.metacriticGapMs ?? 900
    const fetchDetails = options.fetchSteamAppDetails
      ?? ((appid) => fetchSteamAppDetails(appid, options.fetchImpl ?? fetch))
    for (const appid of appids) {
      try {
        const details = await fetchDetails(appid)
        if (details) {
          const saved = store.storeMetacriticScore(appid, details.metacriticScore ?? null, Date.now())
          if (saved) {
            stats.checked += 1
            if (details.metacriticScore !== null && details.metacriticScore !== undefined) stats.scored += 1
          } else stats.failed += 1
        } else stats.failed += 1
      } catch { stats.failed += 1 }
      if (gapMs > 0) await new Promise((resolve) => setTimeout(resolve, gapMs))
    }
    stats.durationMs = Date.now() - startedAt
    logger.info?.(JSON.stringify({ event: "metacritic_refresh_complete", ...stats }))
    return stats
  }

  function startImport(kind) {
    if (activeImport || activeMetacritic || shuttingDown) return activeImport
    activeStats = { pages: 0, steamItems: 0, totalAvailable: null, products: 0, games: 0,
      discountedItems: 0, nonDiscountedItems: 0, dlc: 0, packages: 0, bundles: 0,
      hardware: 0, unknown: 0, apiRequests: 0, startedAt: Date.now() }
    const job = runImport(kind, activeStats)
    activeImport = job
    void job.finally(() => {
      if (activeImport === job) activeImport = null
      activeStats = null
    }).catch(() => {})
    return job
  }

  async function runImport(kind, stats) {
    const store = await storePromise
    const lockToken = randomUUID()
    if (!store.acquireImportLock(lockToken)) {
      stats.error = "Import již běží v jiné instanci API."
      return { failed: true, error: stats.error }
    }
    const startedAt = Date.now()
    const requestCountAtStart = steam.getRequestCount?.() ?? 0
    stats.startedAt = startedAt
    store.setMeta("lastAttemptAt", startedAt)
    if (kind === "full") {
      store.setMeta("state", "importing")
      store.setMeta("error", "")
    } else {
      store.setMeta("state", "sample-running")
    }
    store.clearStaging()
    const now = Date.now()
    try {
      const dictionary = await callSteam("fetchTagDictionary")
      const tagsAvailable = Array.isArray(dictionary) && dictionary.length > 0
      if (!tagsAvailable) throw new Error("Steam nevrátil slovník tagů; import nebyl publikován.")
      const maxPages = kind === "sample"
        ? 1
        : (Number.isSafeInteger(options.maxImportPages) && options.maxImportPages > 0 ? options.maxImportPages : null)
      let start = 0
      let finished = false
      let previousPageSignature = null
      let repeatedPages = 0
      while (!finished && (maxPages === null || stats.pages < maxPages)) {
        const page = await callSteam("fetchSalePage", start, pageSize)
        store.heartbeatImportLock(lockToken)
        stats.pages += 1
        stats.totalAvailable = page.totalCount ?? stats.totalAvailable
        stats.steamItems += page.rows.length
        stats.discountedItems += page.rows.filter((row) => row.discountPercent > 0).length
        stats.nonDiscountedItems += page.rows.filter((row) => row.discountPercent <= 0).length
        stats.apiRequests = steam.getRequestCount ? steam.getRequestCount() - requestCountAtStart : stats.apiRequests
        logProgress(logger, kind, stats)
        if (page.rows.length === 0) {
          if (page.totalCount !== null && start < page.totalCount) throw new Error(`Steam page ${start} neobsahuje parsovatelné položky.`)
          finished = true
          break
        }
        const pageSignature = page.rows.map((row) => row.productKey ?? `${row.appid ?? ""}:${row.packageId ?? ""}`).join(",")
        if (pageSignature && pageSignature === previousPageSignature) {
          repeatedPages += 1
          if (repeatedPages >= MAX_REPEATED_PAGES) {
            throw new Error("Steam vrací opakující se stránky; stránkování se neposouvá.")
          }
        } else {
          repeatedPages = 0
          previousPageSignature = pageSignature
        }
        const saleRows = page.rows.filter((row) => row.discountPercent > 0)
        const appids = [...new Set(saleRows.filter((row) => row.appid).map((row) => row.appid))]
        const metadataRows = appids.length ? await callSteam("fetchMetadata", appids) : []
        const metadata = options.steam?.fetchMetadata ? metadataMap(metadataRows, dictionary) : decodeMetadata(metadataRows, dictionary)
        const prepared = saleRows.map((row) => {
          const details = row.appid ? metadata.get(row.appid) : null
          const productType = row.productType === "unknown" ? details?.appType ?? "unknown" : row.productType
          return {
            ...row,
            productKey: row.productKey ?? `${row.productType === "package" ? "sub" : row.productType === "bundle" ? "bundle" : "app"}:${row.appid ?? row.packageId}`,
            productType,
            priceInitialCents: row.priceInitialCents ?? row.priceInitial ?? null,
            priceFinalCents: row.priceFinalCents ?? row.priceFinal ?? null,
            tags: details?.tags?.length ? details.tags : row.tags ?? [],
            steamTagWeights: details?.steamTagWeights?.length ? details.steamTagWeights : row.steamTagWeights ?? [],
            genres: details?.genres?.length ? details.genres : row.genres ?? [],
            reviewPercent: details?.reviewPercent ?? row.reviewPercent,
            reviewCount: details?.reviewCount ?? row.reviewCount,
            categories: details?.categories?.length ? details.categories : row.categories ?? [],
            isFree: details?.isFree ?? false,
            metacriticScore: details?.metacriticScore ?? null,
            lastVerifiedAt: now,
          }
        })
        store.insertPage(prepared)
        if (kind === "sample") {
          finished = true
        } else {
          start += pageSize
          if (page.totalCount !== null && start >= page.totalCount) finished = true
          else if (page.totalCount === null && page.rows.length < pageSize) finished = true
        }
        await new Promise((resolve) => setImmediate(resolve))
      }
      if (!finished && kind === "full") throw new Error("Import narazil na limit stránek; neúplný katalog zůstal nezveřejněný.")
      stats.products = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging").get().n)
      stats.games = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging WHERE product_type='game'").get().n)
      stats.dlc = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging WHERE product_type='dlc'").get().n)
      stats.packages = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging WHERE product_type IN ('package','bundle')").get().n)
      stats.bundles = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging WHERE product_type='bundle'").get().n)
      stats.hardware = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging WHERE product_type='hardware'").get().n)
      stats.unknown = Number((await databasePromise).prepare("SELECT COUNT(*) AS n FROM catalog_staging WHERE product_type='unknown'").get().n)
      stats.unclassified = store.stagingUnknowns()
      if (stats.products === 0 || stats.discountedItems === 0) throw new Error("Steam výpis neobsahoval parsovatelné zlevněné položky.")
      stats.durationMs = Date.now() - startedAt
      stats.apiRequests = steam.getRequestCount ? steam.getRequestCount() - requestCountAtStart : stats.apiRequests
      if (kind === "sample") {
        ;(await databasePromise).exec("DELETE FROM catalog_staging")
        store.setMeta("state", "sample-complete")
        store.setMeta("sampleStats", JSON.stringify(stats))
      } else {
        if (stats.unknown > 0) throw new Error(`${stats.unknown} položek nemá ověřený typ ze Steamu.`)
        store.publish({ completedAt: Date.now(), stats, requests: stats.apiRequests, durationMs: stats.durationMs })
      }
      logger.info?.(JSON.stringify({ event: `${kind}_import_complete`, ...stats }))
      return stats
    } catch (error) {
      const durationMs = Date.now() - startedAt
      stats.durationMs = durationMs
      stats.apiRequests = steam.getRequestCount ? steam.getRequestCount() - requestCountAtStart : stats.apiRequests
      if (kind === "full") store.failImport(error, Date.now(), stats.apiRequests, durationMs)
      else {
        ;(await databasePromise).exec("DELETE FROM catalog_staging")
        store.setMeta("state", "sample-failed")
        store.setMeta("sampleError", safeMessage(error))
      }
      logger.error?.(JSON.stringify({ event: `${kind}_import_failed`, error: safeMessage(error), ...stats }))
      return { failed: true, error: safeMessage(error), stats }
    } finally {
      store.releaseImportLock(lockToken)
    }

    async function callSteam(method, ...args) {
      if (!steam.getRequestCount) stats.apiRequests += 1
      return steam[method](...args)
    }
  }

  return server
}

function parseFilters(search) {
  const integer = (key, fallback, min, max) => {
    const raw = search.get(key)
    if (raw === null) return fallback
    if (!/^\d+$/.test(raw)) throw new Error(`Neplatný filtr ${key}.`)
    return Math.max(min, Math.min(max, Number(raw)))
  }
  const type = search.get("type") ?? "all"
  if (!new Set(["all", "game", "dlc", "package", "bundle", "software", "demo", "mod", "video", "guide", "music", "hardware", "unknown"]).has(type)) throw new Error("Neplatný typ položky.")
  return {
    page: integer("page", 1, 1, 1_000_000),
    // Each API page returns up to CATALOG_PAGE_LIMIT rows; clients paginate
    // across pages when the full catalog exceeds one page.
    limit: integer("limit", 30, 1, CATALOG_PAGE_LIMIT),
    type,
    q: normalizeSearch(search.get("q") ?? "").slice(0, 100),
    minDiscount: integer("minDiscount", 0, 0, 100),
    maxDiscount: integer("maxDiscount", 100, 0, 100),
    minPriceCents: integer("minPriceCents", 0, 0, 100_000_000),
    maxPriceCents: integer("maxPriceCents", 100_000_000, 0, 100_000_000),
    minReviewPercent: integer("minReviewPercent", 0, 0, 100),
    minReviewCount: integer("minReviewCount", 0, 0, 100_000_000),
    minMetacritic: integer("minMetacritic", 0, 0, 100),
    yearFrom: integer("yearFrom", 0, 0, 3000),
    yearTo: integer("yearTo", 3000, 0, 3000),
    genres: listParam(search, "genre"),
    excludedGenres: listParam(search, "excludeGenre"),
    platforms: listParam(search, "platform"),
    categories: listParam(search, "category"),
    exclusions: listParam(search, "exclude"),
    isFree: search.has("isFree") ? search.get("isFree") === "true" : null,
    onlyNew: search.get("onlyNew") === "true",
    onlyWatchlist: search.get("onlyWatchlist") === "true",
    watchlist: listIds(search.get("watchlist")),
    minMatch: integer("minMatch", 0, 0, 100),
    sort: search.get("sort") ?? "discount",
  }
}

function buildWhere(filters) {
  const clauses = ["discount_percent > 0"]
  const params = []
  const add = (clause, ...values) => { clauses.push(clause); params.push(...values) }
  if (filters.type !== "all") {
    if (filters.type === "package") add("product_type IN ('package','bundle')")
    else add("product_type = ?", filters.type)
  }
  if (filters.q) add("instr(name_folded, ?) > 0", filters.q)
  add("discount_percent >= ? AND discount_percent <= ?", filters.minDiscount, filters.maxDiscount)
  add("price_final_cents >= ? AND price_final_cents <= ?", filters.minPriceCents, filters.maxPriceCents)
  if (filters.minReviewPercent > 0) add("review_percent IS NOT NULL AND review_percent >= ?", filters.minReviewPercent)
  if (filters.minReviewCount > 0) add("review_count IS NOT NULL AND review_count >= ?", filters.minReviewCount)
  if (filters.minMetacritic > 0) add("metacritic_score IS NOT NULL AND metacritic_score >= ?", filters.minMetacritic)
  if (filters.yearFrom > 0) add("release_year IS NOT NULL AND release_year >= ?", filters.yearFrom)
  if (filters.yearTo < 3000) add("(release_year IS NULL OR release_year <= ?)", filters.yearTo)
  if (filters.isFree !== null) add("is_free = ?", filters.isFree ? 1 : 0)
  if (filters.genres.length) {
    const predicates = filters.genres.map(() => "EXISTS (SELECT 1 FROM json_each(catalog.genres) WHERE value = ?)")
    clauses.push(`(${predicates.join(" OR ")})`)
    params.push(...filters.genres)
  }
  for (const genre of filters.excludedGenres) add("NOT EXISTS (SELECT 1 FROM json_each(catalog.genres) WHERE value = ?)", genre)
  if (filters.platforms.length) {
    const predicates = filters.platforms.map(() => "EXISTS (SELECT 1 FROM json_each(catalog.platforms) WHERE value = ?)")
    clauses.push(`(${predicates.join(" OR ")})`)
    params.push(...filters.platforms)
  }
  for (const category of filters.categories) add("EXISTS (SELECT 1 FROM json_each(catalog.categories) WHERE value = ?)", category)
  if (filters.onlyNew) add("first_seen_at >= ?", Date.now() - 72 * 60 * 60 * 1000)
  if (filters.onlyWatchlist) {
    if (!filters.watchlist.length) add("0=1")
    else {
      clauses.push(`appid IN (${filters.watchlist.map(() => "?").join(",")})`)
      params.push(...filters.watchlist)
    }
  }
  for (const exclusion of filters.exclusions) {
    const conditions = {
      soulslike: "NOT EXISTS (SELECT 1 FROM json_each(catalog.genres) WHERE value='soulslike') AND NOT EXISTS (SELECT 1 FROM json_each(catalog.tags) WHERE lower(value)='souls-like')",
      hard: "NOT EXISTS (SELECT 1 FROM json_each(catalog.tags) WHERE lower(value) IN ('difficult','permadeath'))",
      time_pressure: "NOT EXISTS (SELECT 1 FROM json_each(catalog.tags) WHERE lower(value) IN ('time attack','time management'))",
      competitive: "NOT EXISTS (SELECT 1 FROM json_each(catalog.categories) WHERE value='pvp') AND NOT EXISTS (SELECT 1 FROM json_each(catalog.tags) WHERE lower(value) IN ('pvp','competitive'))",
      early_access: "NOT EXISTS (SELECT 1 FROM json_each(catalog.genres) WHERE value='early_access') AND NOT EXISTS (SELECT 1 FROM json_each(catalog.tags) WHERE lower(value)='early access')",
      free_to_play: "is_free=0 AND NOT EXISTS (SELECT 1 FROM json_each(catalog.genres) WHERE value='free_to_play')",
      vr_only: "NOT EXISTS (SELECT 1 FROM json_each(catalog.tags) WHERE lower(value) IN ('vr','vr only'))",
      dlc: "product_type!='dlc'",
      soundtrack: "product_type!='music' AND product_type!='soundtrack' AND name_folded NOT LIKE '%soundtrack%' AND name_folded NOT LIKE '%sound track%' AND name_folded NOT LIKE '%original score%'",
      software: "product_type IN ('game','dlc','package','bundle','unknown')",
    }[exclusion]
    if (conditions) clauses.push(`(${conditions})`)
  }
  return { where: clauses.join(" AND "), params }
}

function sortExpression(sort) {
  const options = {
    discount: "discount_percent DESC, price_final_cents ASC, name_folded ASC",
    price: "price_final_cents ASC, discount_percent DESC, name_folded ASC",
    review: "review_percent DESC, review_count DESC, name_folded ASC",
    year: "release_year DESC, name_folded ASC",
    name: "name_folded ASC",
  }
  if (sort === "match") return options.name
  if (!options[sort]) throw new Error("Neplatné řazení.")
  return options[sort]
}

function listParam(search, key) {
  return [...new Set(search.getAll(key).flatMap((value) => value.split(","))
    .map((value) => value.trim()).filter((value) => /^[a-z0-9_-]{1,50}$/i.test(value)))].slice(0, 30)
}

function listIds(raw) {
  if (!raw) return []
  return [...new Set(raw.split(",").map((value) => Number(value.trim()))
    .filter((value) => Number.isSafeInteger(value) && value > 0))].slice(0, 500)
}

function metadataMap(items, dictionary) {
  const names = new Map((Array.isArray(dictionary) ? dictionary : []).map((tag) => [tag.tagid, tag.english_name ?? tag.name]))
  return new Map(items.map((item) => [item.appid, {
    appType: item.appType ?? "unknown",
    tags: item.tags ?? [],
    steamTagWeights: item.steamTagWeights ?? [],
    genres: item.genres ?? [],
    reviewPercent: item.reviewPercent ?? null,
    reviewCount: item.reviewCount ?? null,
    categories: item.categories ?? [],
    isFree: item.isFree ?? false,
    metacriticScore: item.metacriticScore ?? null,
  }]))
}

function takeRateLimit(windows, key, config, now) {
  let window = windows.get(key)
  if (!window || now - window.start >= config.windowMs) window = { start: now, count: 0 }
  window.count += 1
  windows.set(key, window)
  if (windows.size > 500) {
    for (const [ip, entry] of windows) if (now - entry.start >= config.windowMs) windows.delete(ip)
  }
  return window.count <= config.limit
}

function authorized(header, expected) {
  if (!expected || typeof header !== "string") return false
  const actual = Buffer.from(header)
  const target = Buffer.from(expected)
  return actual.length === target.length && timingSafeEqual(actual, target)
}

function sendJson(response, status, value, request = null) {
  if (response.headersSent) return
  const body = Buffer.from(JSON.stringify(value))
  const etag = `W/"${createHash("sha256").update(body).digest("hex")}"`
  if (request?.headers["if-none-match"] === etag) {
    response.writeHead(304, { etag, vary: "Origin, Accept-Encoding", "cache-control": "private, max-age=0, must-revalidate" })
    response.end()
    return
  }
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": request ? "private, max-age=0, must-revalidate" : "no-store",
    "x-content-type-options": "nosniff",
    etag,
    vary: "Origin, Accept-Encoding",
  }
  if (request?.headers["accept-encoding"]?.includes("gzip")) {
    headers["content-encoding"] = "gzip"
    response.writeHead(status, headers)
    response.end(gzipSync(body))
  } else {
    response.writeHead(status, headers)
    response.end(body)
  }
}

function logProgress(logger, kind, stats) {
  if (stats.pages === 1 || stats.pages % 10 === 0 || stats.totalAvailable !== null && stats.steamItems >= stats.totalAvailable) {
    logger.info?.(JSON.stringify({ event: `${kind}_import_progress`, pages: stats.pages, steamItems: stats.steamItems, totalAvailable: stats.totalAvailable }))
  }
}

function safeMessage(error) {
  return (error instanceof Error ? error.message : "Import se nezdařil.").replace(/[\r\n\t]/g, " ").slice(0, 240)
}

function validAppId(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 100_000_000 ? value : null
}

async function readJsonBody(request, maxBytes = 16_384) {
  const chunks = []
  let size = 0
  try {
    for await (const chunk of request) {
      size += chunk.length
      if (size > maxBytes) return { ok: false, status: 413, error: "Tělo požadavku je příliš velké." }
      chunks.push(chunk)
    }
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"))
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, status: 400, error: "Neplatné tělo požadavku." }
    return { ok: true, value }
  } catch {
    return { ok: false, status: 400, error: "Tělo požadavku musí být platný JSON." }
  }
}

async function mapBatches(items, size, mapItem) {
  const results = []
  for (let start = 0; start < items.length; start += size) {
    results.push(...await Promise.all(items.slice(start, start + size).map(mapItem)))
  }
  return results
}

function toWebRequest(request, url) {
  const headers = new Headers()
  for (const [name, raw] of Object.entries(request.headers)) {
    if (Array.isArray(raw)) raw.forEach(value => headers.append(name, value))
    else if (typeof raw === "string") headers.set(name, raw)
  }
  const configuredUrl = process.env.STEAMRADAR_PUBLIC_API_URL
  const requestUrl = configuredUrl ? new URL(`${url.pathname}${url.search}`, configuredUrl).toString()
    : `http://${request.headers.host ?? "localhost"}${url.pathname}${url.search}`
  return new Request(requestUrl, { method: request.method, headers })
}

async function sendWebResponse(response, webResponse) {
  webResponse.headers.forEach((value, name) => {
    if (name !== "set-cookie") response.setHeader(name, value)
  })
  const cookies = webResponse.headers.getSetCookie?.() ?? []
  if (cookies.length) response.setHeader("set-cookie", cookies)
  response.writeHead(webResponse.status)
  response.end(Buffer.from(await webResponse.arrayBuffer()))
}

function sendJsonNoStore(response, status, value) {
  if (response.headersSent) return
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    vary: "Origin",
  })
  response.end(JSON.stringify(value))
}

function parseProfile(raw) {
  if (!raw || raw.length > 4000) return null
  try {
    const profile = JSON.parse(raw)
    const keys = ["strongGenres", "moderateGenres", "gameplayElements", "strongNegatives", "moderateNegatives"]
    if (keys.some((key) => profile[key] !== undefined && (!Array.isArray(profile[key]) || profile[key].length > 30 || profile[key].some((value) => typeof value !== "string")))) return null
    return Object.fromEntries(keys.map((key) => [key, profile[key] ?? []]))
  } catch { return null }
}

function scoreGame(game, profile) {
  const tags = new Set(game.tags.map((tag) => tag.toLowerCase()))
  const genres = new Set(game.genres)
  const has = (option) => option.tags.some((tag) => tags.has(tag.toLowerCase())) || option.genres.some((genre) => genres.has(genre))
  const genreOptions = {
    tactical_rpg: { tags: ["Tactical RPG"], genres: ["tactical_rpg"] },
    turn_based_tactics: { tags: ["Turn-Based Tactics", "Turn-Based Combat"], genres: ["turn_based_tactics"] },
    turn_based_strategy: { tags: ["Turn-Based Strategy", "4X"], genres: ["turn_based_strategy"] },
    crpg: { tags: ["CRPG"], genres: ["crpg"] },
    squad_tactics: { tags: ["Squad-Based Tactics", "Tactical"], genres: ["squad_tactics"] },
    story_rpg: { tags: ["Story Rich", "RPG"], genres: ["rpg", "story_rich"] },
    open_world_rpg: { tags: ["Open World"], genres: ["open_world", "rpg"] },
    exploration: { tags: ["Exploration"], genres: ["exploration"] },
    management: { tags: ["Management", "Base Building"], genres: ["management"] },
    action_rpg: { tags: ["Action RPG"], genres: ["action_rpg"] },
    strategy: { tags: ["Strategy"], genres: ["strategy"] },
    adventure: { tags: ["Adventure"], genres: ["adventure"] },
    survival: { tags: ["Survival"], genres: ["survival"] },
    simulation: { tags: ["Simulation"], genres: ["simulation"] },
  }
  const gameplayOptions = {
    tactical_combat: ["Tactical", "Turn-Based Combat", "Tactical RPG"],
    character_progression: ["RPG", "Character Customization", "Party-Based RPG"],
    combat_depth: ["Turn-Based Combat", "Combat", "Tactical"], exploration: ["Exploration"],
    meaningful_choices: ["Choices Matter", "Multiple Endings"], single_player: ["Singleplayer"],
    production_quality: ["Great Soundtrack", "Atmospheric"],
  }
  let genreRaw = 0
  for (const key of profile.strongGenres) if (genreOptions[key] && has(genreOptions[key])) genreRaw += 1
  for (const key of profile.moderateGenres) if (genreOptions[key] && has(genreOptions[key])) genreRaw += 0.55
  const genreScore = Math.min(1, genreRaw / 2) * 30
  let gameplayMatches = 0
  for (const key of profile.gameplayElements) {
    const option = gameplayOptions[key]
    if (option && option.some((tag) => tags.has(tag.toLowerCase()))) gameplayMatches += 1
  }
  const gameplayScore = Math.min(1, gameplayMatches / 4) * 25
  const reviewEffective = game.reviewPercent == null ? null : game.reviewPercent * Math.min(1, (game.review_count ?? 0) / 400) + 65 * (1 - Math.min(1, (game.review_count ?? 0) / 400))
  const reviewScore = reviewEffective == null ? 8 : reviewEffective / 100 * 20
  const price = game.price_final_cents == null ? 0 : game.price_final_cents / 100
  const priceScore = Math.min(10, Math.min(1, game.discount_percent / 80) * 6 + (price <= 5 ? 4 : price <= 10 ? 3 : price <= 20 ? 2 : price <= 30 ? 1 : 0))
  let penalty = 0
  for (const key of profile.strongNegatives) {
    const option = {
      soulslike: { tags: ["Souls-like"], genres: ["soulslike"] },
      punishing_difficulty: { tags: ["Difficult", "Permadeath"], genres: [] },
      time_pressure: { tags: ["Time Attack", "Time Management"], genres: [] },
      forced_multiplayer: { tags: ["PvP", "Competitive", "Massively Multiplayer"], genres: ["mmo"] },
      extreme_grind: { tags: ["Grinding"], genres: [] },
    }[key]
    if (option && has(option)) penalty += 12
  }
  for (const key of profile.moderateNegatives) {
    const option = {
      dialogue_heavy: { tags: ["Visual Novel", "Text-Based", "Interactive Fiction"], genres: [] },
      text_heavy: { tags: ["Text-Based"], genres: [] },
      unpolished_early_access: { tags: ["Early Access"], genres: ["early_access"] },
    }[key]
    if (option && has(option)) penalty += 4
  }
  const weights = new Map(game.steamTagWeights.map((tag) => [tag.name.toLowerCase(), tag.rank]))
  const tacticalKeys = ["tactical_rpg", "turn_based_tactics", "turn_based_strategy", "crpg", "squad_tactics"]
  const rank = (name) => weights.get(name.toLowerCase()) ?? 99
  let bonus = 0
  let confirmedTactical = false
  for (const key of profile.strongGenres.filter((genre) => tacticalKeys.includes(genre))) {
    const best = Math.min(...(genreOptions[key]?.tags ?? []).map(rank), 99)
    if (best <= 15) confirmedTactical = true
    if (best <= 5) bonus += 5
    else if (best <= 10) bonus += 3
    else if (best <= 15) bonus += 1
  }
  const hasRankedSteamTags = game.tag_source === "steam-store-browse" && game.steam_tag_weights.length > 0
  const tagPenalty = hasRankedSteamTags && !confirmedTactical && profile.strongGenres.some((genre) => tacticalKeys.includes(genre)) ? 10 : 0
  const total = Math.min(30, genreScore + Math.min(16, bonus)) + gameplayScore + reviewScore
    + Math.max(0, 15 - penalty * 0.4) + priceScore - Math.min(15, penalty) - tagPenalty
  return Math.max(0, Math.min(100, Math.round(total)))
}
