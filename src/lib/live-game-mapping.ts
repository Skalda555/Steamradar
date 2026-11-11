import type { Game } from "./types"
import type { VerifiedStoreResult } from "./steam-lookup"

export type AppDetails = {
  genreIds: string[]
  genres: string[]
  genreLabels: string[]
  categories: string[]
  shortDescription: string | null
  developers: string[]
  publishers: string[]
  appType: string | null
  isFree: boolean
  releaseDateText: string | null
  releaseYear: number | null
  platforms: string[]
  headerImage: string | null
  currency: string | null
  priceInitial: number | null
  priceFinal: number | null
  priceInitialText: string | null
  priceFinalText: string | null
  discountPercent: number | null
  metacriticScore: number | null
}
export type SteamSpyDetails = { tags: string[]; reviewPercent: number | null; reviewCount: number | null }

export function fromStoreResult(entry: VerifiedStoreResult, searchedAt: number): Game {
  return {
    _id: `steam-${entry.appid}`, appid: entry.appid, name: entry.name, headerImage: entry.image,
    steamUrl: entry.steamUrl, currency: entry.currency, priceInitial: entry.priceInitial, priceFinal: entry.priceFinal,
    priceInitialText: null, priceFinalText: null, discountPercent: entry.discountPercent,
    reviewPercent: null, reviewCount: null, reviewLabel: null, metacriticScore: null,
    releaseDateText: null, releaseYear: null, platforms: [], genres: [], genreLabels: [], tags: [],
    shortDescription: null, developers: [], publishers: [], appType: "game", isFree: false, categories: [],
    enrichedAt: null, enrichedSource: null, firstSeenAt: 0, lastSeenAt: searchedAt, source: "steam-store-live",
  }
}

export function withLiveMetadata(game: Game, details: AppDetails | null, spy: SteamSpyDetails | null, now: number): Game {
  const tags = spy?.tags ?? game.tags
  const normalized = normalizeGenres(details?.genreIds ?? [], tags)
  return {
    ...game,
    headerImage: details?.headerImage ?? game.headerImage,
    currency: details?.currency ?? game.currency,
    priceFinal: details?.currency && details.priceFinal !== null ? details.priceFinal : game.priceFinal,
    priceInitial: details?.currency && details.priceInitial !== null ? details.priceInitial : game.priceInitial,
    priceInitialText: details?.priceInitialText ?? game.priceInitialText,
    priceFinalText: details?.priceFinalText ?? game.priceFinalText,
    discountPercent: details?.discountPercent ?? game.discountPercent,
    reviewPercent: spy?.reviewPercent ?? game.reviewPercent,
    reviewCount: spy?.reviewCount ?? game.reviewCount,
    genres: normalized.genres.length ? normalized.genres : game.genres,
    genreLabels: normalized.labels.length ? normalized.labels : game.genreLabels,
    tags,
    shortDescription: details?.shortDescription ?? game.shortDescription,
    developers: details?.developers ?? game.developers,
    publishers: details?.publishers ?? game.publishers,
    appType: details?.appType ?? game.appType,
    isFree: details?.isFree ?? game.isFree,
    categories: details?.categories ?? game.categories,
    releaseDateText: details?.releaseDateText ?? game.releaseDateText,
    releaseYear: details?.releaseYear ?? game.releaseYear,
    platforms: details?.platforms?.length ? details.platforms : game.platforms,
    metacriticScore: details?.metacriticScore ?? game.metacriticScore,
    enrichedAt: details || spy ? now : game.enrichedAt,
    enrichedSource: details && spy ? "steam-appdetails+steamspy" : details ? "steam-appdetails" : spy ? "steamspy" : game.enrichedSource,
  }
}

function normalizeGenres(ids: string[], tags: string[]) {
  const idMap: Record<string, string> = {
    "1": "action", "2": "strategy", "3": "rpg", "4": "casual", "9": "racing", "18": "sports",
    "23": "indie", "25": "adventure", "28": "simulation", "37": "free_to_play", "70": "early_access", "74": "mmo",
  }
  const tagMap: Record<string, string> = {
    RPG: "rpg", "Tactical RPG": "tactical_rpg", "Turn-Based Tactics": "turn_based_tactics",
    "Turn-Based Strategy": "turn_based_strategy", "Turn-Based Combat": "turn_based_tactics", CRPG: "crpg",
    "Squad-Based Tactics": "squad_tactics", "Action RPG": "action_rpg", Strategy: "strategy",
    "Grand Strategy": "grand_strategy", "Real Time Strategy": "rts", Management: "management",
    Simulation: "simulation", Adventure: "adventure", "Open World": "open_world", Survival: "survival",
    "Souls-like": "soulslike", Roguelike: "roguelike", "Early Access": "early_access",
    "Free to Play": "free_to_play", "Massively Multiplayer": "mmo", "Story Rich": "story_rich",
    Exploration: "exploration", "Text-Based": "text_heavy",
  }
  const genres = [...new Set([...ids.map(id => idMap[id]), ...tags.map(tag => tagMap[tag])].filter((value): value is string => Boolean(value)))]
  const labels: Record<string, string> = {
    action: "Akční", strategy: "Strategie", rpg: "RPG", casual: "Casual", racing: "Závodní", sports: "Sportovní",
    indie: "Indie", adventure: "Adventury", simulation: "Simulátory", free_to_play: "Free to play", early_access: "Early Access",
    mmo: "MMO", tactical_rpg: "Taktické RPG", turn_based_tactics: "Tahové taktiky", turn_based_strategy: "Tahové strategie",
    crpg: "CRPG", squad_tactics: "Týmové taktiky", action_rpg: "Akční RPG", grand_strategy: "Grand strategie", rts: "RTS",
    management: "Strategický management", open_world: "Otevřený svět", survival: "Survival", soulslike: "Soulslike",
    roguelike: "Roguelike", story_rich: "Příběhové", exploration: "Průzkum", text_heavy: "Textově náročné",
  }
  return { genres, labels: genres.map(genre => labels[genre] ?? genre) }
}
