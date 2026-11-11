import { genreLabel } from "./preferences"
import type { Game, SyncState, SyncStatus } from "./types"

const API_BASE = (import.meta as ImportMeta & { env: { VITE_STEAMRADAR_API_URL?: string } }).env.VITE_STEAMRADAR_API_URL?.replace(/\/$/, "") ?? ""

export function localApiUrl(path: string): string {
  return `${API_BASE}${path}`
}

type CatalogRow = {
  product_key?: string
  appid?: number | null
  appType?: string | null
  name: string
  headerImage?: string | null
  steamUrl?: string
  currency?: string | null
  priceInitial?: number | null
  priceFinal?: number | null
  discountPercent?: number
  reviewPercent?: number | null
  reviewCount?: number | null
  metacriticScore?: number | null
  releaseYear?: number | null
  platforms?: string[]
  genres?: string[]
  tags?: string[]
  steamTagWeights?: Game["steamTagWeights"]
  tagSource?: string | null
  categories?: string[]
  isFree?: boolean
  firstSeenAt?: number
  lastVerifiedAt?: number
}

export type CatalogCoverage = {
  games: number
  taggedGames: number
  genreGames: number
  matchMetadataGames: number
  reviewedGames: number
  metacriticGames: number
}

export type CatalogApiStatus = {
  state?: string
  stale?: boolean
  running?: boolean
  lastSuccessAt?: number | null
  lastAttemptAt?: number | null
  error?: string | null
  products?: number
  games?: number
  steamItems?: number
  totalAvailable?: number | null
  pages?: number
  apiRequests?: number
  durationMs?: number
  active?: {
    pages?: number
    steamItems?: number
    totalAvailable?: number | null
    startedAt?: number
  } | null
  coverage?: Partial<CatalogCoverage>
}

export function mapCatalogRow(row: CatalogRow): Game | null {
  if (!Number.isSafeInteger(row.appid) || !row.appid || row.appid <= 0) return null
  const genres = Array.isArray(row.genres) ? row.genres : []
  const tags = Array.isArray(row.tags) ? row.tags : []
  const weights = Array.isArray(row.steamTagWeights) ? row.steamTagWeights : []
  const firstSeenAt = row.firstSeenAt ?? 0
  const lastSeenAt = row.lastVerifiedAt ?? firstSeenAt
  return {
    _id: row.product_key ?? `app:${row.appid}`,
    appid: row.appid,
    name: row.name,
    headerImage: row.headerImage ?? null,
    steamUrl: row.steamUrl ?? `https://store.steampowered.com/app/${row.appid}/`,
    currency: row.currency ?? null,
    priceInitial: row.priceInitial ?? null,
    priceFinal: row.priceFinal ?? null,
    priceInitialText: null,
    priceFinalText: null,
    discountPercent: row.discountPercent ?? 0,
    reviewPercent: row.reviewPercent ?? null,
    metacriticScore: row.metacriticScore ?? null,
    reviewCount: row.reviewCount ?? null,
    reviewLabel: null,
    releaseDateText: row.releaseYear == null ? null : String(row.releaseYear),
    releaseYear: row.releaseYear ?? null,
    platforms: Array.isArray(row.platforms) ? row.platforms : [],
    genres,
    genreLabels: genres.map(genreLabel),
    tags,
    steamTagWeights: weights,
    tagVerifiedAt: row.tagSource ? lastSeenAt : undefined,
    tagSource: row.tagSource ?? undefined,
    appTypeVerifiedAt: lastSeenAt,
    discountFirstObservedAt: firstSeenAt,
    shortDescription: null,
    descriptionAvailable: false,
    developers: [],
    publishers: [],
    appType: row.appType ?? null,
    isFree: row.isFree ?? false,
    categories: Array.isArray(row.categories) ? row.categories : [],
    enrichedAt: null,
    enrichedSource: "local-sqlite-catalog",
    firstSeenAt,
    lastSeenAt,
    source: "local-sqlite-catalog",
  }
}

export function mapCatalogRows(rows: CatalogRow[]): Game[] {
  return rows.map(mapCatalogRow).filter((game): game is Game => game !== null)
}

export function mapCatalogStatus(raw: CatalogApiStatus): SyncStatus {
  const coverage: CatalogCoverage = {
    games: raw.coverage?.games ?? raw.games ?? 0,
    taggedGames: raw.coverage?.taggedGames ?? 0,
    genreGames: raw.coverage?.genreGames ?? 0,
    matchMetadataGames: raw.coverage?.matchMetadataGames ?? 0,
    reviewedGames: raw.coverage?.reviewedGames ?? 0,
    metacriticGames: raw.coverage?.metacriticGames ?? 0,
  }
  const state: SyncState = {
    _id: "local-catalog",
    key: "catalog",
    status: raw.running ? "running" : raw.stale ? raw.error ? "failed" : "stale" : raw.state === "complete" ? "success" : "unknown",
    lastSuccessAt: raw.lastSuccessAt ?? null,
    lastAttemptAt: raw.lastAttemptAt ?? null,
    runningSince: raw.active?.startedAt ?? null,
    pageCursor: raw.active?.pages ?? raw.pages ?? 0,
    pagesFetched: raw.active?.pages ?? raw.pages ?? 0,
    totalAvailable: raw.active?.totalAvailable ?? raw.totalAvailable ?? null,
    gamesSeen: raw.active?.steamItems ?? raw.steamItems ?? 0,
    gamesUpserted: raw.products ?? 0,
    newDiscounts: raw.active?.steamItems ?? raw.steamItems ?? 0,
    enrichedCount: coverage.matchMetadataGames,
    lastError: raw.error ?? null,
    lastDurationMs: raw.durationMs ?? null,
  }
  return {
    state,
    syncEnabled: true,
    storedGames: coverage.games,
    enrichedGames: coverage.matchMetadataGames,
    metacriticGames: coverage.metacriticGames,
    metacriticChecked: coverage.games,
    eligibleGames: coverage.games,
    maxGames: raw.totalAvailable ?? raw.steamItems ?? 0,
    stale: raw.stale ?? true,
    lastSuccessAt: raw.lastSuccessAt ?? null,
    lastAttemptAt: raw.lastAttemptAt ?? null,
    products: raw.products ?? 0,
    steamItems: raw.steamItems ?? raw.totalAvailable ?? 0,
    totalAvailable: raw.totalAvailable ?? null,
    pages: raw.pages ?? 0,
    apiRequests: raw.apiRequests ?? 0,
    durationMs: raw.durationMs ?? 0,
    active: raw.active ?? null,
    coverage,
  }
}
