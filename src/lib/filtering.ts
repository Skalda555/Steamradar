import { scoreGame, type MatchResult } from "./match"
import { isDlc } from "./dlc"
import type { Filters, Game, Profile, WatchlistItem } from "./types"

export type ScoredGame = {
  game: Game
  match: MatchResult
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

function hasTag(game: Game, tag: string): boolean {
  return game.tags.some((value) => value.toLowerCase() === tag.toLowerCase())
}

function matchesExclusion(game: Game, key: string): boolean {
  switch (key) {
    case "soulslike":
      return game.genres.includes("soulslike") || hasTag(game, "Souls-like")
    case "hard":
      return hasTag(game, "Difficult") || hasTag(game, "Permadeath")
    case "time_pressure":
      return hasTag(game, "Time Attack") || hasTag(game, "Time Management")
    case "competitive":
      return (
        game.categories.includes("pvp") ||
        hasTag(game, "PvP") ||
        hasTag(game, "Competitive") ||
        (game.categories.includes("multiplayer") && !game.categories.includes("single_player"))
      )
    case "early_access":
      return game.genres.includes("early_access") || hasTag(game, "Early Access")
    case "free_to_play":
      return game.isFree || game.genres.includes("free_to_play")
    case "vr_only":
      return hasTag(game, "VR Only") || hasTag(game, "VR")
    case "dlc":
      return game.appType === "dlc"
    case "soundtrack":
      return (
        game.appType === "music" ||
        game.appType === "soundtrack" ||
        /soundtrack|sound track|original score/i.test(game.name)
      )
    case "software":
      return (
        game.appType !== null &&
        game.appType !== "game" &&
        game.appType !== "dlc" &&
        game.appType !== "demo"
      )
    default:
      return false
  }
}

export function filterGames(
  games: Game[],
  filters: Filters,
  profile: Profile,
  watchlist: WatchlistItem[],
  now = Date.now(),
  hiddenAppids: readonly number[] = [],
  includeFullPrice = false,
): ScoredGame[] {
  const watched = new Set(watchlist.map((item) => item.appid))
  const hidden = new Set(hiddenAppids)
  const searchTerm = normalize(filters.search.trim())
  const newThreshold = now - 72 * 60 * 60 * 1000

  const scored: ScoredGame[] = []

  for (const game of games) {
    // Central quality gate also protects full-database title search (which bypasses useCatalog).
    if (isDlc(game) || hidden.has(game.appid)) continue
    if (!includeFullPrice && game.discountPercent <= 0) continue
    if (game.discountPercent < filters.minDiscount) continue
    if (searchTerm && !normalize(game.name).includes(searchTerm)) continue
    if (filters.genres.length > 0 && !filters.genres.some((genre) => game.genres.includes(genre))) continue
    if (filters.excludedGenres.some((genre) => game.genres.includes(genre))) continue
    if (filters.exclusions.some((key) => matchesExclusion(game, key))) continue

    if (filters.minMetacritic > 0 && (game.metacriticScore == null || game.metacriticScore < filters.minMetacritic)) continue

    if (filters.minReviewPercent > 0) {
      if (game.reviewPercent === null || game.reviewPercent < filters.minReviewPercent) continue
    }
    if (filters.minReviewCount > 0) {
      if (game.reviewCount === null || game.reviewCount < filters.minReviewCount) continue
    }
    if (filters.platforms.length > 0 && !filters.platforms.some((platform) => game.platforms.includes(platform))) continue
    if (filters.releaseYearFrom !== null && (game.releaseYear ?? 0) < filters.releaseYearFrom) continue
    if (filters.releaseYearTo !== null && (game.releaseYear ?? 0) > filters.releaseYearTo) continue
    if (filters.onlyWatchlist && !watched.has(game.appid)) continue
    if (filters.onlyNew && (game.discountFirstObservedAt ?? game.firstSeenAt) < newThreshold) continue

    const match = scoreGame(game, profile)
    if (match.score === null ? filters.minMatch > 0 : match.score < filters.minMatch) continue
    scored.push({ game, match })
  }

  scored.sort((a, b) => {
    switch (filters.sort) {
      case "discount":
        return b.game.discountPercent - a.game.discountPercent
      case "price":
        return (a.game.priceFinal ?? Number.MAX_SAFE_INTEGER) - (b.game.priceFinal ?? Number.MAX_SAFE_INTEGER)
      case "review":
        return (b.game.reviewPercent ?? -1) - (a.game.reviewPercent ?? -1)
      case "newest":
        return (b.game.releaseYear ?? 0) - (a.game.releaseYear ?? 0)
      case "newDeals":
        return (b.game.discountFirstObservedAt ?? b.game.firstSeenAt) - (a.game.discountFirstObservedAt ?? a.game.firstSeenAt)
      case "match":
      default:
        return (b.match.score ?? -1) - (a.match.score ?? -1) || b.game.discountPercent - a.game.discountPercent
    }
  })

  return scored
}

export function activeFilterCount(filters: Filters): number {
  let count = 0
  if (filters.search.trim()) count += 1
  if (filters.minDiscount > 0) count += 1
  if (filters.minReviewPercent > 0) count += 1
  if (filters.minMetacritic > 0) count += 1
  if (filters.minReviewCount > 0) count += 1
  if (filters.genres.length) count += 1
  if (filters.excludedGenres.length) count += 1
  if (filters.exclusions.length) count += 1
  if (filters.releaseYearFrom !== null || filters.releaseYearTo !== null) count += 1
  if (filters.platforms.length) count += 1
  if (filters.minMatch > 0) count += 1
  if (filters.onlyWatchlist) count += 1
  if (filters.onlyNew) count += 1
  if (filters.sort !== "match") count += 1
  return count
}
