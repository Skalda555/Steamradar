import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { DEFAULT_FILTERS, DEFAULT_PROFILE } from "./preferences"
import { DEFAULT_RADAR } from "./personal-radar"
import type { FilterPreset, Filters, Profile, Settings, UserState, WatchlistItem } from "./types"

const STORAGE_KEY = "gameradar:v1:state"

const DEFAULT_SETTINGS: Settings = {
  region: "CZ",
  preferredCurrency: "EUR",
  aiEnrichment: false,
  syncFrequency: "3x denně",
}

export const DEFAULT_STATE: UserState = {
  dislikedAppids: [],
  ownedGames: [],
  radar: DEFAULT_RADAR,
  profile: DEFAULT_PROFILE,
  filters: DEFAULT_FILTERS,
  presets: [],
  watchlist: [],
  settings: DEFAULT_SETTINGS,
}

function mergeState(value: unknown): UserState {
  if (!value || typeof value !== "object") return DEFAULT_STATE
  const partial = value as Partial<UserState>
  return {
    dislikedAppids: Array.isArray(partial.dislikedAppids)
      ? [...new Set(partial.dislikedAppids.filter((x): x is number => Number.isSafeInteger(x) && x > 0))].slice(0,5000) : [],
    ownedGames: Array.isArray(partial.ownedGames)
      ? [...new Map(partial.ownedGames.filter(x=>x && Number.isSafeInteger(x.appid) && x.appid>0)
          .slice(0,15000).map(x=>[x.appid,{appid:x.appid,playtimeMinutes:Number.isFinite(x.playtimeMinutes)?Math.max(0,Math.round(x.playtimeMinutes)):0}])).values()]
      : [],
    radar: {...DEFAULT_RADAR, ...(partial.radar??{}),
      enabled:partial.radar?.enabled===true,
      minMatch:Math.min(100,Math.max(0,Number(partial.radar?.minMatch??80))),
      minReviewPercent:Math.min(100,Math.max(0,Number(partial.radar?.minReviewPercent??80))),
      minDiscount:Math.min(100,Math.max(0,Number(partial.radar?.minDiscount??50))),
      releaseYearFrom:Number.isInteger(partial.radar?.releaseYearFrom)&&partial.radar!.releaseYearFrom!>=1900&&partial.radar!.releaseYearFrom!<=2100?partial.radar!.releaseYearFrom:null,
      releaseYearTo:Number.isInteger(partial.radar?.releaseYearTo)&&partial.radar!.releaseYearTo!>=1900&&partial.radar!.releaseYearTo!<=2100?partial.radar!.releaseYearTo:null,
      lastCheckedAt:Number.isFinite(partial.radar?.lastCheckedAt)?Math.max(0,Number(partial.radar!.lastCheckedAt)):0},
    profile: {
      ...DEFAULT_PROFILE,
      ...(partial.profile ?? {}),
      // The user requested Classic as a strong negative preference. Add it to
      // already-saved browser profiles as well as to the default profile.
      strongNegatives: [...new Set([...(partial.profile?.strongNegatives ?? DEFAULT_PROFILE.strongNegatives), "classic", "racing", "sports"])],
    },
    filters: {
      ...DEFAULT_FILTERS,
      ...(partial.filters ?? {}),
      // The maximum-price control was replaced by review count; never retain an invisible price filter.
      maxPrice: null,
      // Migrate the former automatic 1,000-review baseline to disabled.
      // Explicitly higher custom thresholds remain available.
      minReviewCount: Number(partial.filters?.minReviewCount ?? 0) === 1000
        ? 0
        : Math.max(0, Number(partial.filters?.minReviewCount ?? 0) || 0),
    },
    presets: Array.isArray(partial.presets)
      ? partial.presets.map(preset => ({
          ...preset,
          filters: {
            ...DEFAULT_FILTERS,
            ...preset.filters,
            maxPrice: null,
            // Previously saved defaults should not silently restore 1,000.
            minReviewCount: Number(preset.filters?.minReviewCount ?? 0) === 1000
              ? 0 : Math.max(0, Number(preset.filters?.minReviewCount ?? 0) || 0),
          },
        }))
      : [],
    watchlist: Array.isArray(partial.watchlist) ? partial.watchlist : [],
    settings: { ...DEFAULT_SETTINGS, ...(partial.settings ?? {}) },
  }
}

type UserStore = {
  state: UserState
  ready: boolean
  setProfile: (updater: (profile: Profile) => Profile) => void
  setFilters: (updater: (filters: Filters) => Filters) => void
  resetFilters: () => void
  savePreset: (name: string) => void
  applyPreset: (id: string) => void
  deletePreset: (id: string) => void
  toggleWatchlist: (item: WatchlistItem) => void
  updateWatchlistItem: (appid: number, patch: Partial<WatchlistItem>) => void
  removeWatchlistItem: (appid: number) => void
  toggleDisliked: (appid: number) => void
  setOwnedGames: (games: {appid:number;playtimeMinutes:number}[]) => void
  clearOwnedGames: () => void
  updateRadar: (patch: Partial<UserState["radar"]>) => void
  updateSettings: (patch: Partial<Settings>) => void
  importState: (raw: unknown) => { ok: boolean; message: string }
  resetAll: () => void
}

const UserStoreContext = createContext<UserStore | null>(null)

export function UserDataProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<UserState>(DEFAULT_STATE)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) setState(mergeState(JSON.parse(raw)))
    } catch {
      // Corrupt storage must never break the app; fall back to defaults.
      console.warn("SteamRadar: uložená data se nepodařilo načíst, používám výchozí nastavení.")
    }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      console.warn("SteamRadar: nastavení se nepodařilo uložit do prohlížeče.")
    }
  }, [state, ready])

  const setProfile = useCallback((updater: (profile: Profile) => Profile) => {
    setState((current) => ({ ...current, profile: updater(current.profile) }))
  }, [])

  const setFilters = useCallback((updater: (filters: Filters) => Filters) => {
    setState((current) => ({ ...current, filters: updater(current.filters) }))
  }, [])

  const resetFilters = useCallback(() => {
    setState((current) => ({ ...current, filters: { ...DEFAULT_FILTERS } }))
  }, [])

  const savePreset = useCallback((name: string) => {
    setState((current) => {
      const preset: FilterPreset = {
        id: `preset-${Date.now()}`,
        name: name.trim() || `Preset ${current.presets.length + 1}`,
        filters: current.filters,
        createdAt: Date.now(),
      }
      return { ...current, presets: [...current.presets, preset] }
    })
  }, [])

  const applyPreset = useCallback((id: string) => {
    setState((current) => {
      const preset = current.presets.find((entry) => entry.id === id)
      if (!preset) return current
      return { ...current, filters: { ...DEFAULT_FILTERS, ...preset.filters } }
    })
  }, [])

  const deletePreset = useCallback((id: string) => {
    setState((current) => ({
      ...current,
      presets: current.presets.filter((entry) => entry.id !== id),
    }))
  }, [])

  const toggleWatchlist = useCallback((item: WatchlistItem) => {
    setState((current) => {
      const exists = current.watchlist.some((entry) => entry.appid === item.appid)
      return {
        ...current,
        watchlist: exists
          ? current.watchlist.filter((entry) => entry.appid !== item.appid)
          : [...current.watchlist, item],
      }
    })
  }, [])

  const updateWatchlistItem = useCallback((appid: number, patch: Partial<WatchlistItem>) => {
    setState((current) => ({
      ...current,
      watchlist: current.watchlist.map((entry) =>
        entry.appid === appid ? { ...entry, ...patch } : entry,
      ),
    }))
  }, [])

  const removeWatchlistItem = useCallback((appid: number) => {
    setState((current) => ({
      ...current,
      watchlist: current.watchlist.filter((entry) => entry.appid !== appid),
    }))
  }, [])

  const toggleDisliked = useCallback((appid:number)=>{setState(current=>({ ...current,
    dislikedAppids:current.dislikedAppids.includes(appid)
      ? current.dislikedAppids.filter(id=>id!==appid) : [...current.dislikedAppids,appid].slice(-5000),
  }))},[])
  const setOwnedGames = useCallback((games:{appid:number;playtimeMinutes:number}[])=>{setState(current=>({...current,
    ownedGames:[...new Map(games.filter(g=>Number.isSafeInteger(g.appid)&&g.appid>0)
      .slice(0,15000).map(g=>[g.appid,{appid:g.appid,playtimeMinutes:Math.max(0,Math.round(g.playtimeMinutes||0))}])).values()],
  }))},[])
  const clearOwnedGames = useCallback(()=>setState(current=>({...current,ownedGames:[]})),[])
  const updateRadar = useCallback((patch:Partial<UserState["radar"]>)=>setState(current=>({
    ...current,radar:{...current.radar,...patch,
      lastCheckedAt:patch.enabled===true && !current.radar.enabled?Date.now():patch.lastCheckedAt??current.radar.lastCheckedAt},
  })),[])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setState((current) => ({ ...current, settings: { ...current.settings, ...patch } }))
  }, [])

  const importState = useCallback((raw: unknown) => {
    if (!raw || typeof raw !== "object") {
      return { ok: false, message: "Soubor neobsahuje platná data." }
    }
    const candidate = raw as Partial<UserState>
    const hasKnownField =
      candidate.profile || candidate.filters || candidate.presets || candidate.watchlist || candidate.settings || candidate.dislikedAppids || candidate.ownedGames || candidate.radar
    if (!hasKnownField) {
      return { ok: false, message: "Soubor neobsahuje žádné rozpoznatelné nastavení." }
    }
    if (candidate.watchlist && !Array.isArray(candidate.watchlist)) {
      return { ok: false, message: "Seznam přání má neplatný formát." }
    }
    if (candidate.presets && !Array.isArray(candidate.presets)) {
      return { ok: false, message: "Uložené filtry mají neplatný formát." }
    }
    setState((current) => mergeState({ ...current, ...candidate }))
    return { ok: true, message: "Nastavení bylo úspěšně importováno." }
  }, [])

  const resetAll = useCallback(() => {
    setState(DEFAULT_STATE)
  }, [])

  const value = useMemo<UserStore>(
    () => ({
      state,
      ready,
      setProfile,
      setFilters,
      resetFilters,
      savePreset,
      applyPreset,
      deletePreset,
      toggleWatchlist,
      updateWatchlistItem,
      removeWatchlistItem,
      toggleDisliked,
      setOwnedGames,
      clearOwnedGames,
      updateRadar,
      updateSettings,
      importState,
      resetAll,
    }),
    [
      state,
      ready,
      setProfile,
      setFilters,
      resetFilters,
      savePreset,
      applyPreset,
      deletePreset,
      toggleWatchlist,
      updateWatchlistItem,
      removeWatchlistItem,
      toggleDisliked,
      setOwnedGames,
      clearOwnedGames,
      updateRadar,
      updateSettings,
      importState,
      resetAll,
    ],
  )

  return <UserStoreContext.Provider value={value}>{children}</UserStoreContext.Provider>
}

export function useUserData(): UserStore {
  const context = useContext(UserStoreContext)
  if (!context) throw new Error("useUserData musí být použito uvnitř UserDataProvider")
  return context
}
