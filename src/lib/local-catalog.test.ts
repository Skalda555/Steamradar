import { describe, expect, it } from "vitest"
import { mapCatalogRow, mapCatalogStatus } from "./local-catalog"

describe("local catalog adapter", () => {
  it("maps SQLite API rows into the existing UI game shape without inventing detail metadata", () => {
    const game = mapCatalogRow({
      product_key: "app:42",
      appid: 42,
      appType: "game",
      name: "Local game",
      steamUrl: "https://store.steampowered.com/app/42/",
      priceInitial: 2000,
      priceFinal: 500,
      discountPercent: 75,
      reviewPercent: 91,
      reviewCount: 1200,
      genres: ["strategy"],
      tags: ["Turn-Based Tactics"],
      steamTagWeights: [{ id: 1, name: "Turn-Based Tactics", weight: 42, rank: 1 }],
      tagSource: "steam-store-browse",
      firstSeenAt: 10,
      lastVerifiedAt: 20,
    })

    expect(game).toMatchObject({
      appid: 42,
      priceFinal: 500,
      genres: ["strategy"],
      genreLabels: ["Strategie"],
      tags: ["Turn-Based Tactics"],
      tagSource: "steam-store-browse",
      shortDescription: null,
      developers: [],
      publishers: [],
      lastSeenAt: 20,
    })
  })

  it("does not coerce package rows without Steam App IDs into games", () => {
    expect(mapCatalogRow({ product_key: "sub:21", name: "Bundle" })).toBeNull()
  })

  it("maps freshness, import progress, and tag coverage for the status UI", () => {
    const status = mapCatalogStatus({
      state: "importing",
      stale: true,
      running: true,
      lastSuccessAt: 100,
      lastAttemptAt: 200,
      active: { pages: 12, steamItems: 1200, totalAvailable: 1300, startedAt: 200 },
      coverage: { games: 600, taggedGames: 595, genreGames: 580, matchMetadataGames: 598, reviewedGames: 600, metacriticGames: 0 },
    })
    expect(status.stale).toBe(true)
    expect(status.state?.status).toBe("running")
    expect(status.active?.pages).toBe(12)
    expect(status.coverage?.matchMetadataGames).toBe(598)
    expect(status.storedGames).toBe(600)
  })
})
