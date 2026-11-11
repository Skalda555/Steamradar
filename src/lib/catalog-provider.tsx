import { useAction } from "convex/react"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { api } from "../../convex/_generated/api"
import type { Game, SyncStatus } from "./types"
import { excludeDlc } from "./dlc"
import { eligibleDeals } from "./quality"
import { withLiveMetadata } from "../../convex/live_game_mapping"
import { appendUniqueGames } from "./steam-deals-pagination"
import { localApiUrl, mapCatalogRows, mapCatalogStatus, type CatalogApiStatus } from "./local-catalog"

type LiveMode = "idle" | "search" | "deals"
type CatalogPayload = { items: Parameters<typeof mapCatalogRows>[0]; total: number; catalog: CatalogApiStatus }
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
const CATALOG_URL = "/api/catalog?limit=50000&page=1&sort=discount"
const REFRESH_POLL_MS = 3000

/** The whole discounted catalog is held in browser memory after one compressed API snapshot.
 * Only catalog data comes from SQLite; user state stays in localStorage and optional GG.deals
 * and Steam detail actions remain on Convex until their later migration phase.
 */
export function CatalogProvider({ children }: { children: ReactNode }) {
  const detailLive = useAction(api.live_store.detail)
  const wishlistLive = useAction(api.live_store.wishlist)
  const [watchlistGames, setWatchlistGames] = useState<Game[]>([])
  const [watchlistLoading, setWatchlistLoading] = useState(false)
  const [games, setGames] = useState<Game[]>([])
  const [mode, setMode] = useState<LiveMode>("idle")
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [status, setStatus] = useState<SyncStatus>(() => mapCatalogStatus({ state: "empty", stale: true }))
  const [statusLoading, setStatusLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const loaded = useRef(false)
  const loadRequest = useRef<Promise<CatalogApiStatus> | null>(null)
  const refreshMonitor = useRef(false)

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

  const fetchSnapshot = useCallback(async (): Promise<CatalogApiStatus> => {
    const response = await fetch(localApiUrl(CATALOG_URL), { cache: "no-store", headers: { Accept: "application/json" } })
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
          throw new Error(current.error ?? pending.error ?? "Naplnění katalogu se nezdařilo.")
        }
        return await fetchSnapshot()
      }
    }
    if (!response.ok) throw new Error((payload as { error?: string }).error ?? "Lokální katalog není dostupný.")
    const result = payload as CatalogPayload
    if (!Array.isArray(result.items) || result.items.length < result.total) {
      throw new Error("API nevrátilo úplný katalog; neúplný výběr nebyl zobrazen.")
    }
    setGames(mapCatalogRows(result.items))
    loaded.current = true
    updateStatus(result.catalog)
    return result.catalog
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
    void readStatus().then(raw => {
      if (active) {
        updateStatus(raw)
        if (raw.running) void watchRefresh()
      }
    }).catch(error => {
      if (active) setSyncError(error instanceof Error ? error.message : "Lokální API není dostupné.")
    }).finally(() => {
      if (active) setStatusLoading(false)
    })
    return () => { active = false }
  }, [readStatus, updateStatus, watchRefresh])

  const searchNow = useCallback(async (term: string) => {
    const clean = term.trim()
    if (clean.length < 2 || clean.length > 100) {
      setSyncError("Zadejte název hry o délce 2 až 100 znaků.")
      return
    }
    setMode("search")
    try { await loadCatalog() } catch { /* the existing snapshot remains visible if the refresh failed */ }
  }, [loadCatalog])

  const syncNow = useCallback(async () => {
    setMode("deals")
    try { await loadCatalog(true) } catch { /* syncError is shown by the shell */ }
  }, [loadCatalog])

  const loadMoreDeals = useCallback(async () => {
    // The UI holds a complete SQLite snapshot, not Steam's partial live pages.
  }, [])

  const enrichGame = useCallback(async (appid: number) => {
    const result = await detailLive({ appid })
    const apply = (list: Game[]) => list.map(game =>
      game.appid === appid ? withLiveMetadata(game, result.details, result.spy, result.fetchedAt) : game)
    setGames(apply)
    setWatchlistGames(apply)
  }, [detailLive])

  const refreshWatchlist = useCallback(async (items: { appid: number; name: string }[]) => {
    if (watchlistLoading) return 0
    setWatchlistLoading(true)
    try {
      const result = await wishlistLive({ items: items.slice(0, 20) })
      setWatchlistGames(result.games)
      return result.games.length
    } finally { setWatchlistLoading(false) }
  }, [wishlistLive, watchlistLoading])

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
    enrichGame,
    refreshWatchlist,
    watchlistGames,
    watchlistLoading,
    mode,
    fetchedAt,
    syncing: busy,
    syncError,
  }), [baseGames, discoveryGames, busy, status, statusLoading, syncNow, loadMoreDeals, searchNow,
    enrichGame, refreshWatchlist, watchlistGames, watchlistLoading, mode, fetchedAt, syncError])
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
