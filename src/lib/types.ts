export type Game = {
  _id: string
  appid: number
  name: string
  headerImage: string | null
  steamUrl: string
  currency: string | null
  priceInitial: number | null
  priceFinal: number | null
  priceInitialText: string | null
  priceFinalText: string | null
  discountPercent: number
  reviewPercent: number | null
  metacriticScore?: number | null
  reviewCount: number | null
  reviewLabel: string | null
  releaseDateText: string | null
  releaseYear: number | null
  platforms: string[]
  genres: string[]
  genreLabels: string[]
  tags: string[]
  /** Public compact list only needs tag rank/name. Full Steam weights and IDs stay in DB and full detail. */
  steamTagWeights?: { id?: number; name: string; weight?: number; rank: number }[]
  tagVerifiedAt?: number
  tagSource?: string
  appTypeVerifiedAt?: number
  discountFirstObservedAt?: number
  shortDescription: string | null
  /** List-only signal so Match Score confidence is unchanged when details are fetched lazily. */
  descriptionAvailable?: boolean
  developers: string[]
  publishers: string[]
  appType: string | null
  isFree: boolean
  categories: string[]
  enrichedAt: number | null
  enrichedSource: string | null
  firstSeenAt: number
  lastSeenAt: number
  source: string
}

export type SyncState = {
  _id: string
  key: string
  status: string
  lastSuccessAt: number | null
  lastAttemptAt: number | null
  runningSince: number | null
  pageCursor: number
  pagesFetched: number
  totalAvailable: number | null
  gamesSeen: number
  gamesUpserted: number
  newDiscounts: number
  enrichedCount: number
  lastError: string | null
  lastDurationMs: number | null
}

export type SyncStatus = {
  syncEnabled?: boolean
  state: SyncState | null
  storedGames: number
  enrichedGames: number
  metacriticGames?: number
  metacriticChecked?: number
  eligibleGames?: number
  maxGames: number
  stale?: boolean
  lastSuccessAt?: number | null
  lastAttemptAt?: number | null
  products?: number
  steamItems?: number
  totalAvailable?: number | null
  pages?: number
  apiRequests?: number
  durationMs?: number
  active?: { pages?: number; steamItems?: number; totalAvailable?: number | null; startedAt?: number } | null
  coverage?: {
    games: number
    taggedGames: number
    genreGames: number
    matchMetadataGames: number
    reviewedGames: number
    metacriticGames: number
  }
}

export type SortKey =
  | "match"
  | "discount"
  | "price"
  | "review"
  | "newest"
  | "newDeals"

export type Filters = {
  search: string
  minDiscount: number
  maxPrice: number | null
  minReviewPercent: number
  minMetacritic: number
  minReviewCount: number
  genres: string[]
  excludedGenres: string[]
  exclusions: string[]
  releaseYearFrom: number | null
  releaseYearTo: number | null
  platforms: string[]
  minMatch: number
  onlyWatchlist: boolean
  onlyNew: boolean
  sort: SortKey
}

export type Profile = {
  strongGenres: string[]
  moderateGenres: string[]
  gameplayElements: string[]
  strongNegatives: string[]
  moderateNegatives: string[]
  referenceGames: string[]
}

export type WatchlistItem = {
  appid: number
  name: string
  addedAt: number
  targetPrice: number | null
  minDiscount: number | null
  note: string | null
}

export type FilterPreset = {
  id: string
  name: string
  filters: Filters
  createdAt: number
}

export type Settings = {
  region: string
  preferredCurrency: string
  aiEnrichment: boolean
  syncFrequency: string
}

export type UserState = {
  dislikedAppids: number[]
  ownedGames: { appid: number; playtimeMinutes: number }[]
  radar: { enabled: boolean; minMatch: number; minReviewPercent: number; minDiscount: number; lastCheckedAt: number }
  profile: Profile
  filters: Filters
  presets: FilterPreset[]
  watchlist: WatchlistItem[]
  settings: Settings
}
