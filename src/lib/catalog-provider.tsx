import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import type { Game, SyncStatus } from "./types"
import { excludeDlc } from "./dlc"
import { eligibleDeals } from "./quality"
import { localApiUrl, mapCatalogRows, mapCatalogStatus, type CatalogApiStatus } from "./local-catalog"
import { fromStoreResult, withLiveMetadata } from "./live-game-mapping"
import { localApiPost } from "./local-api"

type LiveMode = "idle" | "search" | "deals"
type CatalogPayload = {
  items: Parameters<typeof mapCatalogRows>[0]
  total: number
  page?: number
  limit?: number
  catalog: CatalogApiStatus
}
type CatalogContextValue = {
  baseGames: Game[]
  discoveryGames: Game[]
  gamesLoading: boolean
  loadingMore: boolean
  status: SyncStatus
  statusLoading: boolean
  syncNow: () => Promise<void>
  loadMoreDeals: () => Promise<void>
  nextDealsStart: number | null
  steamTotalCount: number | null
  searchNow: (term: string) => Promise<void>
  searchGames: Game[]
  searchedTerm: string | null
  enrichGame: (appid: number) => Promise<void>
  refreshWatchlist: (items: { appid: number; name: string }[]) => Promise<number>
  watchlistGames: Game[]
  watchlistLoading: boolean
  mode: LiveMode
  fetchedAt: number | null
  syncing: boolean
  syncError: string | null
}

const CatalogContext = createContext<CatalogContextValue | null>(null)
const CATALOG_PAGE_LIMIT = 50_000
const REFRESH_POLL_MS = 3000

function catalogPageUrl(page: number, limit = CATALOG_PAGE_LIMIT): string {
  return `/api/catalog?limit=${limit}&page=${page}&sort=discount`
}

/** The whole discounted catalog is held in browser memory after one compressed API snapshot.
 * The browser loads the SQLite snapshot and calls the local API for on-demand Steam details.
 * User state stays in localStorage; GG.deals prices are requested only by an explicit user action.
 */
export function CatalogProvider({ children }: { children: ReactNode }) {
  const [watchlistGames, setWatchlistGames] = useState<Game[]>([])
  const [watchlistLoading, setWatchlistLoading] = useState(false)
  const [games, setGames] = useState<Game[]>([])
  const [mode, setMode] = useState<LiveMode>("idle")
  const [searchGames, setSearchGames] = useState<Game[]>([])
  const [searchedTerm, setSearchedTerm] = useState<string | null>(null)
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [status, setStatus] = useState<SyncStatus>(() => mapCatalogStatus({ state: "empty", stale: true }))
  const [statusLoading, setStatusLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const loaded = useRef(false)
  const loadRequest = useRef<Promise<CatalogApiStatus> | null>(null)
  const refreshMonitor = useRef(false)
  const searchRequest = useRef(0)

  const baseGames = useMemo(() => excludeDlc(games), [games])
  const discoveryGames = useMemo(() => eligibleDeals(baseGames), [baseGames])

  const updateStatus = useCallback((raw: CatalogApiStatus) => {
    const next = mapCatalogStatus(raw)
    setStatus(next)
    setFetchedAt(next.lastSuccessAt ?? null)
    return next
  }, [])

  const readStatus = useCallback(async () => {
    const response = await fetch(localApiUrl("/api/import/status"), { cache: "no-store" })
    if (!response.ok) throw new Error("Stav lokálního katalogu není dostupný.")
    return await response.json() as CatalogApiStatus
  }, [])

  const fetchSnapshot = useCallback(async (retryAttempt = 0): Promise<CatalogApiStatus> => {
    const response = await fetch(localApiUrl(catalogPageUrl(1)), { cache: "no-store", headers: { Accept: "application/json" } })
    const payload = await response.json() as CatalogPayload | { catalog?: CatalogApiStatus; error?: string }
    if (response.status === 202) {
      const pending = payload as { catalog?: CatalogApiStatus; error?: string }
      if (pending.catalog) updateStatus(pending.catalog)
      for (;;) {
        await new Promise(resolve => setTimeout(resolve, REFRESH_POLL_MS))
        const current = await readStatus()
        updateStatus(current)
        if (current.running) continue
        if (current.state !== "complete" || current.stale) {
          if ((current.products ?? 0) > 0) {
            const fallback = await fetchSnapshot(retryAttempt)
            setSyncError(`Obnova selhala; zobrazuji poslední kompletní katalog. ${current.error ?? pending.error ?? ""}`.trim())
            return fallback
          }
          throw new Error(current.error ?? pending.error ?? "Naplnění katalogu se nezdařilo.")
        }
        return await fetchSnapshot(retryAttempt)
      }
    }
    if (!response.ok) throw new Error((payload as { error?: string }).error ?? "Lokální katalog není dostupný.")
    const first = payload as CatalogPayload
    if (!Array.isArray(first.items)) {
      throw new Error("API nevrátilo úplný katalog; neúplný výběr nebyl zobrazen.")
    }
    const collected = [...first.items]
    let latestCatalog = first.catalog
    const pageLimit = first.limit && first.limit > 0 ? first.limit : CATALOG_PAGE_LIMIT
    let page = 1
    while (collected.length < first.total) {
      page += 1
      const pageResponse = await fetch(localApiUrl(catalogPageUrl(page, pageLimit)), {
        cache: "no-store",
        headers: { Accept: "application/json" },
      })
      const pagePayload = await pageResponse.json() as CatalogPayload | { error?: string }
      if (!pageResponse.ok) {
        throw new Error((pagePayload as { error?: string }).error ?? "Lokální katalog není dostupný.")
      }
      const pageResult = pagePayload as CatalogPayload
      if (
        first.catalog?.lastSuccessAt !== undefined
        && pageResult.catalog?.lastSuccessAt !== first.catalog.lastSuccessAt
      ) {
        if (retryAttempt < 1) return await fetchSnapshot(retryAttempt + 1)
        throw new Error("Katalog se během načítání změnil; zkuste obnovit zobrazení.")
      }
      if (!Array.isArray(pageResult.items) || pageResult.items.length === 0) {
        throw new Error("API nevrátilo úplný katalog; neúplný výběr nebyl zobrazen.")
      }
      collected.push(...pageResult.items)
      latestCatalog = pageResult.catalog
    }
    setGames(mapCatalogRows(collected))
    loaded.current = true
    updateStatus(latestCatalog)
    return latestCatalog
  }, [readStatus, updateStatus])

  const watchRefresh = useCallback(async () => {
    if (refreshMonitor.current) return
    refreshMonitor.current = true
    try {
      for (;;) {
        await new Promise(resolve => setTimeout(resolve, REFRESH_POLL_MS))
        const current = await readStatus()
        updateStatus(current)
        if (current.running) continue
        if (current.state === "complete" && !current.stale) {
          await fetchSnapshot()
        } else if (current.error) {
          setSyncError(`Obnova selhala; zobrazuji poslední kompletní katalog. ${current.error}`)
        }
        break
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Stav obnovy katalogu nelze načíst.")
    } finally {
      refreshMonitor.current = false
    }
  }, [fetchSnapshot, readStatus, updateStatus])

  const loadCatalog = useCallback(async (forceCheck = false) => {
    if (!forceCheck && loaded.current && !status.stale) return
    if (loadRequest.current) {
      await loadRequest.current
      return
    }
    const request = fetchSnapshot()
    loadRequest.current = request
    setBusy(true)
    setSyncError(null)
    try {
      const raw = await request
      if (raw.stale && raw.running) void watchRefresh()
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Lokální katalog není dostupný.")
      throw error
    } finally {
      setBusy(false)
      loadRequest.current = null
    }
  }, [fetchSnapshot, status.stale, watchRefresh])

  useEffect(() => {
    let active = true
    setBusy(true)
    void fetchSnapshot().then(raw => {
      if (active && raw.stale && raw.running) void watchRefresh()
    }).catch(error => {
      if (active) setSyncError(error instanceof Error ? error.message : "Lokální katalog není dostupný.")
    }).finally(() => {
      if (active) {
        setBusy(false)
        setStatusLoading(false)
      }
    })
    return () => { active = false }
  }, [fetchSnapshot, watchRefresh])

  const searchNow = useCallback(async (term: string) => {
    const clean = term.trim()
    if (clean.length < 2 || clean.length > 100) {
      setSyncError("Zadejte název hry o délce 2 až 100 znaků.")
      return
    }
    setMode("search")
    setBusy(true)
    setSyncError(null)
    const requestId = ++searchRequest.current
    try {
      const result = await localApiPost<{ items: Parameters<typeof fromStoreResult>[0][]; searchedAt: number }>(
        "/api/steam/search", { term: clean },
      )
      if (requestId === searchRequest.current) {
        setSearchGames(result.items.map(item => fromStoreResult(item, result.searchedAt)))
        setSearchedTerm(clean)
      }
    } catch (error) {
      if (requestId === searchRequest.current) {
        setSearchGames([])
        setSearchedTerm(clean)
        setSyncError(error instanceof Error ? error.message : "Vyhledávání ve Steamu není dostupné.")
      }
    } finally {
      if (requestId === searchRequest.current) setBusy(false)
    }
  }, [])

  const syncNow = useCallback(async () => {
    setMode("deals")
    try { await loadCatalog(true) } catch { /* syncError is shown by the shell */ }
  }, [loadCatalog])

  const loadMoreDeals = useCallback(async () => {
    // The UI holds a complete SQLite snapshot, not Steam's partial live pages.
  }, [])

  const enrichGame = useCallback(async (appid: number) => {
    try {
      const result = await localApiPost<{ details: Parameters<typeof withLiveMetadata>[1]; spy: Parameters<typeof withLiveMetadata>[2]; fetchedAt: number }>(
        "/api/steam/detail", { appid },
      )
      const apply = (list: Game[]) => list.map(game =>
        game.appid === appid ? withLiveMetadata(game, result.details, result.spy, result.fetchedAt) : game)
      setGames(apply)
      setWatchlistGames(apply)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Detaily ze Steamu nelze načíst.")
    }
  }, [])

  const refreshWatchlist = useCallback(async (items: { appid: number; name: string }[]) => {
    if (watchlistLoading) return 0
    setWatchlistLoading(true)
    try {
      const result = await localApiPost<{ items: { appid: number; name: string; details: Parameters<typeof withLiveMetadata>[1] }[]; fetchedAt: number }>(
        "/api/steam/wishlist-prices", { items: items.slice(0, 20) },
      )
      const games = result.items.map(item => {
        const base = fromStoreResult({
          appid: item.appid,
          name: item.name,
          steamUrl: `https://store.steampowered.com/app/${item.appid}/`,
          image: item.details?.headerImage ?? null,
          priceInitial: item.details?.priceInitial ?? null,
          priceFinal: item.details?.priceFinal ?? null,
          currency: item.details?.currency ?? null,
          discountPercent: item.details?.discountPercent ?? 0,
        }, result.fetchedAt)
        return withLiveMetadata(base, item.details, null, result.fetchedAt)
      })
      setWatchlistGames(games)
      return games.length
    } finally { setWatchlistLoading(false) }
  }, [watchlistLoading])

  const value = useMemo<CatalogContextValue>(() => ({
    baseGames,
    discoveryGames,
    gamesLoading: busy,
    loadingMore: false,
    status,
    statusLoading,
    syncNow,
    loadMoreDeals,
    nextDealsStart: null,
    steamTotalCount: status.totalAvailable ?? null,
    searchNow,
    searchGames,
    searchedTerm,
    enrichGame,
    refreshWatchlist,
    watchlistGames,
    watchlistLoading,
    mode,
    fetchedAt,
    syncing: busy,
    syncError,
  }), [baseGames, discoveryGames, busy, status, statusLoading, syncNow, loadMoreDeals, searchNow,
    enrichGame, refreshWatchlist, watchlistGames, watchlistLoading, mode, searchGames, searchedTerm, fetchedAt, syncError])
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

function useContextValue(): CatalogContextValue {
  const context = useContext(CatalogContext)
  if (!context) throw new Error("SteamRadar: CatalogProvider is required.")
  return context
}

export function useCatalog({ includeLowReview = false, includeWatchlist = false }: { includeLowReview?: boolean; includeWatchlist?: boolean } = {}) {
  const context = useContextValue()
  const selected = includeLowReview ? context.baseGames : context.discoveryGames
  return {
    games: includeWatchlist ? [...selected, ...context.watchlistGames.filter(game => !selected.some(item => item.appid === game.appid))] : selected,
    gamesLoading: context.gamesLoading,
    loadingMore: context.loadingMore,
    status: context.status,
    statusLoading: context.statusLoading,
    syncNow: context.syncNow,
    loadMoreDeals: context.loadMoreDeals,
    nextDealsStart: context.nextDealsStart,
    steamTotalCount: context.steamTotalCount,
    searchNow: context.searchNow,
    searchGames: context.searchGames,
    searchedTerm: context.searchedTerm,
    mode: context.mode,
    fetchedAt: context.fetchedAt,
    refreshWatchlist: context.refreshWatchlist,
    watchlistGames: context.watchlistGames,
    watchlistLoading: context.watchlistLoading,
    syncing: context.syncing,
    syncError: context.syncError,
  }
}

export function useEnrichGame() {
  return useContextValue().enrichGame
}
