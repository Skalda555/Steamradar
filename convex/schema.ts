import { defineSchema, defineTable } from "convex/server"
import { v } from "convex/values"
import { authTables } from "@convex-dev/auth/server"

const nullableString = v.union(v.string(), v.null())
const nullableNumber = v.union(v.number(), v.null())

export default defineSchema({
  ...authTables,

  // Normalized Steam store records. Prices are stored in the smallest currency
  // unit (cents) exactly as returned by the Steam store for the configured
  // region. Missing values stay null and are never fabricated.
  games: defineTable({
    appid: v.number(),
    name: v.string(),
    headerImage: nullableString,
    steamUrl: v.string(),
    currency: nullableString,
    priceInitial: nullableNumber,
    priceFinal: nullableNumber,
    priceInitialText: nullableString,
    priceFinalText: nullableString,
    discountPercent: v.number(),
    reviewPercent: nullableNumber,
    metacriticScore: v.optional(nullableNumber),
    metacriticCheckedAt: v.optional(nullableNumber),
    reviewCount: nullableNumber,
    reviewVerifiedAt: v.optional(nullableNumber),
    reviewSource: v.optional(nullableString),
    reviewLabel: nullableString,
    releaseDateText: nullableString,
    releaseYear: nullableNumber,
    platforms: v.array(v.string()),
    genres: v.array(v.string()),
    genreLabels: v.array(v.string()),
    tags: v.array(v.string()),
    steamTagWeights: v.optional(v.array(v.object({ id: v.number(), name: v.string(), weight: v.number(), rank: v.number() }))),
    tagVerifiedAt: v.optional(v.number()),
    tagSource: v.optional(v.string()),
    appTypeVerifiedAt: v.optional(v.number()),
    appTypeCheckedAt: v.optional(v.number()),
    discountFirstObservedAt: v.optional(v.number()),
    shortDescription: nullableString,
    developers: v.array(v.string()),
    publishers: v.array(v.string()),
    appType: nullableString,
    isFree: v.boolean(),
    categories: v.array(v.string()),
    enrichedAt: nullableNumber,
    enrichedSource: nullableString,
    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    source: v.string(),
  })
    .index("by_appid", ["appid"])
    .index("by_discount", ["discountPercent"])
    .index("by_review_count", ["reviewCount"])
    .searchIndex("search_name", { searchField: "name" }),

  // Verified partner-feed offers only; intentionally empty before partnership approval.
  officialStoreOffers: defineTable({
    appid:v.number(),
    provider:v.union(v.literal("fanatical"),v.literal("gmg"),v.literal("humble")),
    title:v.string(),
    priceCents:v.number(),
    currency:v.literal("EUR"),
    region:v.union(v.literal("CZ"),v.literal("EU"),v.literal("GLOBAL")),
    activation:v.literal("Steam"),
    edition:v.literal("base"),
    productUrl:v.string(),
    observedAt:v.number(),
    partnerSource:v.string(),
  }).index("by_provider_appid",["provider","appid"]),

  // Observations start only when SteamRadar actually sees a CZ store price.
  // This is NOT historical SteamDB data and must not be presented as all-time lows.
  priceObservations: defineTable({
    appid:v.number(),
    observedAt:v.number(),
    priceCents:v.number(),
    currency:v.string(),
    discountPercent:v.number(),
    source:v.literal("steam-store-search"),
  }).index("by_appid_observed",["appid","observedAt"])
    .index("by_observed_at",["observedAt"]),

  // Isolated read-only tag enrichment pilot. No edits to games/prices or UI.
  tagPilotResults: defineTable({
    appid: v.number(),
    name: v.string(),
    status: v.union(v.literal("ok"), v.literal("missing"), v.literal("error")),
    tags: v.array(v.object({ id: v.number(), name: v.string(), weight: v.number(), rank: v.number() })),
    unmappedTagIds: v.array(v.number()),
    checkedAt: v.number(),
    source: v.string(),
    error: v.optional(v.string()),
  }).index("by_appid", ["appid"]),

  // Isolated external keyshop pilot, no mutations to official Steam price fields.
  marketplacePilotQuotes: defineTable({
    appid: v.number(),
    provider: v.union(v.literal("hrk"),v.literal("g2a"),v.literal("kinguin")),
    title: v.string(),
    priceCents: v.number(),
    currency: v.literal("EUR"),
    region: v.union(v.literal("GLOBAL"),v.literal("EU"),v.literal("CZ")),
    activation: v.literal("Steam"),
    edition: v.literal("base"),
    productUrl: nullableString,
    checkedAt: v.number(),
    note: v.string(),
  }).index("by_provider_appid",["provider","appid"]),
  marketplacePilotStatus: defineTable({
    provider: v.union(v.literal("hrk"),v.literal("g2a"),v.literal("kinguin")),
    status: v.union(v.literal("needs_access"),v.literal("needs_mapping"),v.literal("ready"),v.literal("failed")),
    message: v.string(),
    checkedAt: v.number(),
    checkedProducts: v.number(),
    validOffers: v.number(),
  }).index("by_provider",["provider"]),

  // Precomputed public catalogue counters: refreshed after an existing sync (not on every page view).
  catalogStatistics: defineTable({
    key:v.literal("global"),
    computedAt:v.number(),
    storedGames:v.number(),
    enrichedGames:v.number(),
    metacriticGames:v.number(),
    metacriticChecked:v.number(),
    eligibleGames:v.number(),
    maxGames:v.number(),
  }).index("by_key",["key"]),

  syncState: defineTable({
    key: v.string(),
    status: v.string(),
    lastSuccessAt: nullableNumber,
    lastAttemptAt: nullableNumber,
    runningSince: nullableNumber,
    pageCursor: v.number(),
    pagesFetched: v.number(),
    totalAvailable: nullableNumber,
    gamesSeen: v.number(),
    gamesUpserted: v.number(),
    newDiscounts: v.number(),
    enrichedCount: v.number(),
    lastError: nullableString,
    lastDurationMs: nullableNumber,
  }).index("by_key", ["key"]),
})
