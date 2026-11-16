import { describe, expect, it } from "vitest"
import { activeFilterCount, filterGames } from "./filtering"
import { scoreGame } from "./match"
import { DEFAULT_FILTERS, DEFAULT_PROFILE } from "./preferences"
import type { Game } from "./types"

function makeGame(patch: Partial<Game> = {}): Game {
  return {
    _id: "1",
    appid: 1,
    name: "Testovací hra",
    headerImage: null,
    steamUrl: "https://store.steampowered.com/app/1/",
    currency: "EUR",
    priceInitial: 4000,
    priceFinal: 2000,
    priceInitialText: "40,00€",
    priceFinalText: "20,00€",
    discountPercent: 50,
    reviewPercent: 90,
    metacriticScore: null,
    reviewCount: 5000,
    reviewLabel: null,
    releaseDateText: "2020",
    releaseYear: 2020,
    platforms: ["win"],
    genres: [],
    genreLabels: [],
    tags: [],
    shortDescription: "Popis",
    developers: [],
    publishers: [],
    appType: "game",
    isFree: false,
    categories: ["single_player"],
    enrichedAt: Date.now(),
    enrichedSource: "steam-appdetails+steamspy-tags",
    firstSeenAt: Date.now(),
    lastSeenAt: Date.now(),
    source: "steam-store-search",
    ...patch,
  }
}

describe("scoreGame", () => {
  it("is deterministic for the same input", () => {
    const game = makeGame({ tags: ["Tactical RPG", "Turn-Based Combat", "RPG"] })
    expect(scoreGame(game, DEFAULT_PROFILE).score).toBe(scoreGame(game, DEFAULT_PROFILE).score)
  })

  it("prefers a tactical RPG over an unrelated action game", () => {
    const tactical = makeGame({
      appid: 10,
      tags: ["Tactical RPG", "Turn-Based Combat", "RPG", "Choices Matter", "Singleplayer"],
      genres: ["tactical_rpg", "rpg"],
    })
    const action = makeGame({
      appid: 11,
      tags: ["Action", "Shooter", "PvP", "Multiplayer"],
      genres: ["action"],
    })
    const tacticalScore = scoreGame(tactical, DEFAULT_PROFILE).score!
    const actionScore = scoreGame(action, DEFAULT_PROFILE).score!
    expect(tacticalScore).toBeGreaterThan(actionScore)
  })

  it("penalizes strong negative preferences", () => {
    const base = makeGame({ tags: ["Tactical RPG", "Turn-Based Combat"] })
    const soulslike = makeGame({ tags: ["Tactical RPG", "Turn-Based Combat", "Souls-like"] })
    expect(scoreGame(soulslike, DEFAULT_PROFILE).score!).toBeLessThan(
      scoreGame(base, DEFAULT_PROFILE).score!,
    )
  })

  it.each([
    ["card_games", "Card Game"], ["card_games", "Deckbuilding"], ["pixel_graphics", "Pixel Graphics"],
    ["board_games", "Board Game"], ["board_games", "Tabletop"], ["roguelite", "Roguelite"], ["roguelike", "Roguelike"],
    ["casual", "Casual"], ["two_dimensional", "2D"], ["anime", "Anime"],
    ["family_friendly", "Family Friendly"], ["relaxing", "Relaxing"], ["relaxing", "Cozy"],
    ["dialogue_focused", "Dialogue"], ["dialogue_focused", "Conversation"], ["psychological_horror", "Psychological Horror"], ["walking_simulator", "Walking Simulator"],
    ["puzzle_games", "Puzzle"], ["puzzle_games", "Logic"],
    ["retro", "Retro"],
  ])("reduces the match score for %s when the game has tag %s", (preference, tag) => {
    const game = makeGame({ tags: ["Tactical RPG", tag] })
    const profile = { ...DEFAULT_PROFILE, strongNegatives: [], moderateNegatives: [] }
    const result = scoreGame(game, { ...profile, strongNegatives: [preference] })
    expect(result.score!).toBeLessThan(scoreGame(game, profile).score!)
    expect(result.drawbacks.length).toBeGreaterThan(0)
  })

  it("marks missing metadata as low confidence instead of a negative", () => {
    const bare = makeGame({ tags: [], genres: [], reviewPercent: null, shortDescription: null })
    const result = scoreGame(bare, DEFAULT_PROFILE)
    expect(result.score).toBeNull()
    expect(result.confidence).toBe("Nízká")
    expect(result.summary).toContain("Nelze spolehlivě určit")
    expect(filterGames([bare], { ...DEFAULT_FILTERS, minMatch: 1 }, DEFAULT_PROFILE, [])).toHaveLength(0)
  })
})

describe("filterGames", () => {
  it("Metacritic threshold only uses documented critic scores", () => {
    const high = makeGame({ appid: 501, metacriticScore: 89 })
    const low = makeGame({ appid: 502, metacriticScore: 65 })
    const unknown = makeGame({ appid: 503, metacriticScore: null })
    const disabled = filterGames([high, low, unknown], DEFAULT_FILTERS, DEFAULT_PROFILE, [])
    expect(disabled).toHaveLength(3)
    const filtered = filterGames([high, low, unknown], { ...DEFAULT_FILTERS, minMetacritic: 80 }, DEFAULT_PROFILE, [])
    expect(filtered.map(x => x.game.appid)).toEqual([501])
    expect(activeFilterCount({ ...DEFAULT_FILTERS, minMetacritic: 80 })).toBe(1)
  })
  it("treats nondefault sorting as active so curated rows do not hide the results", () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...DEFAULT_FILTERS, sort: "discount" })).toBe(1)
  })

  it("filters selected genres against all stored genre keys, not only first two displayed labels", () => {
    const game = makeGame({ genres: ["action", "adventure", "rpg"], genreLabels: ["Akční", "Adventury", "RPG"] })
    const result = filterGames([game], { ...DEFAULT_FILTERS, genres: ["rpg"] }, DEFAULT_PROFILE, [])
    expect(result).toHaveLength(1)
    expect(filterGames([game], { ...DEFAULT_FILTERS, genres: ["tactical_rpg"] }, DEFAULT_PROFILE, [])).toHaveLength(0)
  })
  const tactical = makeGame({
    appid: 20,
    name: "Taktická hra",
    tags: ["Tactical RPG"],
    genres: ["tactical_rpg"],
    reviewPercent: 92,
    reviewCount: 1200,
    discountPercent: 60,
  })
  const soulslike = makeGame({
    appid: 21,
    name: "Souls hra",
    tags: ["Souls-like"],
    genres: ["action"],
    discountPercent: 20,
    reviewPercent: 70,
    reviewCount: 100,
  })

  it("applies discount, genre and exclusion filters", () => {
    const result = filterGames(
      [tactical, soulslike],
      {
        ...DEFAULT_FILTERS,
        minDiscount: 50,
        genres: ["tactical_rpg"],
        exclusions: ["soulslike"],
      },
      DEFAULT_PROFILE,
      [],
    )
    expect(result.map((item) => item.game.appid)).toEqual([20])
  })

  it("filters by minimum review percentage and count", () => {
    const result = filterGames(
      [tactical, soulslike],
      { ...DEFAULT_FILTERS, minReviewPercent: 90, minReviewCount: 500 },
      DEFAULT_PROFILE,
      [],
    )
    expect(result.map((item) => item.game.appid)).toEqual([20])
  })

  it("returns nothing when only watchlist is requested and it is empty", () => {
    const result = filterGames(
      [tactical],
      { ...DEFAULT_FILTERS, onlyWatchlist: true },
      DEFAULT_PROFILE,
      [],
    )
    expect(result).toHaveLength(0)
  })
})
