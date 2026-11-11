import { v } from "convex/values"
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "./_generated/server"
import { internal } from "./_generated/api"
import {shouldRecordPrice} from "./price_retention"
import {
  fetchAppDetails,
  fetchSearchPage,
  fetchSteamSpy,
  normalizeGenres,
} from "./steam"

const PAGE_SIZE = 100
const PAGES_PER_RUN = 10
const MAX_PAGE = 174
const ENRICH_PER_RUN = 40
const RUN_LOCK_MS = 4 * 60 * 1000
const MANUAL_COOLDOWN_MS = 90 * 1000
const ENRICH_DELAY_MS = 1000

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* ------------------------------------------------------------------ */
/* Internal state helpers                                              */
/* ------------------------------------------------------------------ */

export const startRun = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now()
    const state = await ctx.db
      .query("syncState")
      .withIndex("by_key", (q) => q.eq("key", "global"))
      .unique()

    if (!state) {
      await ctx.db.insert("syncState", {
        key: "global",
        status: "running",
        lastSuccessAt: null,
        lastAttemptAt: now,
        runningSince: now,
        pageCursor: 0,
        pagesFetched: 0,
        totalAvailable: null,
        gamesSeen: 0,
        gamesUpserted: 0,
        newDiscounts: 0,
        enrichedCount: 0,
        lastError: null,
        lastDurationMs: null,
      })
      return { started: true, pageCursor: 0 }
    }

    const locked =
      state.status === "running" &&
      state.runningSince !== null &&
      now - state.runningSince < RUN_LOCK_MS
    if (locked) return { started: false, pageCursor: state.pageCursor }

    // Protect Steam's rate limits from rapid repeated manual refreshes.
    if (
      state.lastAttemptAt !== null &&
      now - state.lastAttemptAt < MANUAL_COOLDOWN_MS &&
      state.status !== "running"
    ) {
      return { started: false, pageCursor: state.pageCursor }
    }

    await ctx.db.patch(state._id, {
      status: "running",
      lastAttemptAt: now,
      runningSince: now,
      lastError: null,
    })
    return { started: true, pageCursor: state.pageCursor }
  },
})

export const upsertGames = internalMutation({
  args: {
    rows: v.array(
      v.object({
        appid: v.number(),
        name: v.string(),
        headerImage: v.union(v.string(), v.null()),
        steamUrl: v.string(),
        currency: v.union(v.string(), v.null()),
        priceInitial: v.union(v.number(), v.null()),
        priceFinal: v.union(v.number(), v.null()),
        priceInitialText: v.union(v.string(), v.null()),
        priceFinalText: v.union(v.string(), v.null()),
        discountPercent: v.number(),
        reviewPercent: v.union(v.number(), v.null()),
        reviewCount: v.union(v.number(), v.null()),
        reviewLabel: v.union(v.string(), v.null()),
        releaseDateText: v.union(v.string(), v.null()),
        releaseYear: v.union(v.number(), v.null()),
        platforms: v.array(v.string()),
      }),
    ),
    seenAt: v.number(),
  },
  handler: async (ctx, args) => {
    let inserted = 0
    let updated = 0
    // Real observations only: retain all observed price changes and a monthly unchanged-price heartbeat.
    // Never fabricate earlier prices or seed observations from priceInitial.
    let priceWrites = 0
    const observe = async (row: (typeof args.rows)[number]) => {
      if (priceWrites >= 80 || row.currency !== "EUR"
          || row.priceFinal === null || row.priceFinal < 0
          || !Number.isSafeInteger(row.priceFinal)) return
      const previous = await ctx.db.query("priceObservations")
        .withIndex("by_appid_observed", q=>q.eq("appid",row.appid)).order("desc").first()
      if(!shouldRecordPrice(previous,{priceCents:row.priceFinal,currency:"EUR",observedAt:args.seenAt}))return
      await ctx.db.insert("priceObservations",{
        appid:row.appid,observedAt:args.seenAt,priceCents:row.priceFinal,
        currency:"EUR",discountPercent:row.discountPercent,source:"steam-store-search",
      })
      priceWrites++
    }

    for (const row of args.rows) {
      const existing = await ctx.db
        .query("games")
        .withIndex("by_appid", (q) => q.eq("appid", row.appid))
        .unique()

      if (!existing) {
        await ctx.db.insert("games", {
          ...row,
          genres: [],
          genreLabels: [],
          tags: [],
          shortDescription: null,
          developers: [],
          publishers: [],
          appType: null,
          isFree: false,
          categories: [],
          enrichedAt: null,
          enrichedSource: null,
          firstSeenAt: args.seenAt,
          discountFirstObservedAt: row.discountPercent > 0 ? args.seenAt : undefined,
          lastSeenAt: args.seenAt,
          source: "steam-store-search",
        })
        await observe(row)
        inserted += 1
        continue
      }

      await ctx.db.patch(existing._id, {
        name: row.name,
        headerImage: row.headerImage ?? existing.headerImage,
        steamUrl: row.steamUrl,
        currency: row.currency ?? existing.currency,
        priceInitial: row.priceInitial ?? existing.priceInitial,
        priceFinal: row.priceFinal ?? existing.priceFinal,
        priceInitialText: row.priceInitialText ?? existing.priceInitialText,
        priceFinalText: row.priceFinalText ?? existing.priceFinalText,
        discountPercent: row.discountPercent,
        discountFirstObservedAt: existing.discountPercent <= 0 && row.discountPercent > 0 ? args.seenAt : existing.discountFirstObservedAt,
        // Search snippets can contain a tiny language-specific sample. Never
        // overwrite verified all-language Steam Store totals with this sample.
        reviewPercent: existing.reviewVerifiedAt ? existing.reviewPercent : row.reviewPercent ?? existing.reviewPercent,
        reviewCount: existing.reviewVerifiedAt ? existing.reviewCount : row.reviewCount ?? existing.reviewCount,
        reviewLabel: row.reviewLabel ?? existing.reviewLabel,
        releaseDateText: row.releaseDateText ?? existing.releaseDateText,
        releaseYear: row.releaseYear ?? existing.releaseYear,
        platforms: row.platforms.length > 0 ? row.platforms : existing.platforms,
        lastSeenAt: args.seenAt,
      })
      await observe(row)
      updated += 1
    }

    return { inserted, updated }
  },
})

export const enrichmentCandidates = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    // Enrich the games that are actually visible in the catalog (highest
    // discounts first) instead of spending Steam's rate budget elsewhere.
    const games = await ctx.db
      .query("games")
      .withIndex("by_review_count")
      .order("desc")
      .take(1400)
    return games
      .filter((game) => game.enrichedAt === null)
      .slice(0, args.limit)
      .map((game) => ({ appid: game.appid }))
  },
})

export const applyEnrichment = internalMutation({
  args: {
    appid: v.number(),
    genreIds: v.array(v.string()),
    tags: v.array(v.string()),
    shortDescription: v.union(v.string(), v.null()),
    developers: v.array(v.string()),
    publishers: v.array(v.string()),
    appType: v.union(v.string(), v.null()),
    isFree: v.boolean(),
    categories: v.array(v.string()),
    releaseDateText: v.union(v.string(), v.null()),
    releaseYear: v.union(v.number(), v.null()),
    platforms: v.array(v.string()),
    currency: v.union(v.string(), v.null()),
    priceInitial: v.union(v.number(), v.null()),
    priceFinal: v.union(v.number(), v.null()),
    priceInitialText: v.union(v.string(), v.null()),
    priceFinalText: v.union(v.string(), v.null()),
    discountPercent: v.union(v.number(), v.null()),
    reviewPercent: v.union(v.number(), v.null()),
    metacriticScore: v.optional(v.union(v.number(), v.null())),
    reviewCount: v.union(v.number(), v.null()),
    enrichedAt: v.number(),
    enrichedSource: v.string(),
  },
  handler: async (ctx, args) => {
    const game = await ctx.db
      .query("games")
      .withIndex("by_appid", (q) => q.eq("appid", args.appid))
      .unique()
    if (!game) return false

    const verifiedTags = game.tagVerifiedAt && game.tags.length ? game.tags : args.tags
    const { genres, genreLabels } = normalizeGenres(args.genreIds, verifiedTags)

    await ctx.db.patch(game._id, {
      genres,
      genreLabels,
      tags: verifiedTags,
      shortDescription: args.shortDescription ?? game.shortDescription,
      developers: args.developers.length > 0 ? args.developers : game.developers,
      publishers: args.publishers.length > 0 ? args.publishers : game.publishers,
      appType: game.appTypeVerifiedAt ? game.appType : args.appType ?? game.appType,
      isFree: args.isFree,
      categories: args.categories,
      releaseDateText: args.releaseDateText ?? game.releaseDateText,
      releaseYear: args.releaseYear ?? game.releaseYear,
      platforms: args.platforms.length > 0 ? args.platforms : game.platforms,
      // Store search is the price source of truth. App-details may report a
      // different promotion snapshot (e.g. regular price for a free weekend).
      // Never overwrite a known listing price during metadata enrichment.
      currency: game.currency ?? args.currency,
      priceInitial: game.priceInitial ?? args.priceInitial,
      priceFinal: game.priceFinal ?? args.priceFinal,
      priceInitialText: game.priceInitialText ?? args.priceInitialText,
      priceFinalText: game.priceFinalText ?? args.priceFinalText,
      discountPercent: game.discountPercent,
      reviewPercent: game.reviewVerifiedAt ? game.reviewPercent : args.reviewPercent ?? game.reviewPercent,
      metacriticScore: args.metacriticScore ?? game.metacriticScore ?? null,
      reviewCount: game.reviewVerifiedAt ? game.reviewCount : args.reviewCount ?? game.reviewCount,
      enrichedAt: args.enrichedAt,
      enrichedSource: args.enrichedSource,
    })
    return true
  },
})

export const finishRun = internalMutation({
  args: {
    status: v.string(),
    pageCursor: v.number(),
    pagesFetched: v.number(),
    totalAvailable: v.union(v.number(), v.null()),
    gamesSeen: v.number(),
    gamesUpserted: v.number(),
    newDiscounts: v.number(),
    enrichedCount: v.number(),
    lastError: v.union(v.string(), v.null()),
    durationMs: v.number(),
    success: v.boolean(),
  },
  handler: async (ctx, args) => {
    const state = await ctx.db
      .query("syncState")
      .withIndex("by_key", (q) => q.eq("key", "global"))
      .unique()
    if (!state) return

    await ctx.db.patch(state._id, {
      status: args.status,
      runningSince: null,
      pageCursor: args.pageCursor,
      pagesFetched: args.pagesFetched,
      totalAvailable: args.totalAvailable ?? state.totalAvailable,
      gamesSeen: args.gamesSeen,
      gamesUpserted: args.gamesUpserted,
      newDiscounts: args.newDiscounts,
      enrichedCount: args.enrichedCount,
      lastError: args.lastError,
      lastDurationMs: args.durationMs,
      lastSuccessAt: args.success ? Date.now() : state.lastSuccessAt,
    })
  },
})

/* ------------------------------------------------------------------ */
/* Enrichment                                                          */
/* ------------------------------------------------------------------ */

async function enrichOne(ctx: ActionCtx, appid: number): Promise<boolean> {
  const [details, spy] = await Promise.all([
    fetchAppDetails(appid).catch(() => null),
    fetchSteamSpy(appid).catch(() => null),
  ])
  if (!details && !spy) return false

  const genreIds = details?.genreIds ?? []
  const tags = spy?.tags ?? []

  await ctx.runMutation(internal.sync.applyEnrichment, {
    appid,
    genreIds,
    tags,
    shortDescription: details?.shortDescription ?? null,
    developers: details?.developers ?? [],
    publishers: details?.publishers ?? [],
    appType: details?.appType ?? null,
    isFree: details?.isFree ?? false,
    categories: details?.categories ?? [],
    releaseDateText: details?.releaseDateText ?? null,
    releaseYear: details?.releaseYear ?? null,
    platforms: details?.platforms ?? [],
    currency: details?.currency ?? null,
    priceInitial: details?.priceInitial ?? null,
    priceFinal: details?.priceFinal ?? null,
    priceInitialText: details?.priceInitialText ?? null,
    priceFinalText: details?.priceFinalText ?? null,
    discountPercent: details?.discountPercent ?? null,
    reviewPercent: spy?.reviewPercent ?? null,
    metacriticScore: details?.metacriticScore ?? null,
    reviewCount: spy?.reviewCount ?? null,
    enrichedAt: Date.now(),
    enrichedSource: [
      details ? "steam-appdetails" : null,
      spy ? "steamspy-tags" : null,
    ]
      .filter(Boolean)
      .join("+"),
  })
  return true
}

export const enrichGame = action({
  args: { appid: v.number() },
  handler: async (ctx, args) => {
    if (!STEAM_SYNC_ENABLED) return { enriched: false }
    const ok = await enrichOne(ctx, args.appid)
    return { enriched: ok }
  },
})

/* ------------------------------------------------------------------ */
/* Sync run                                                            */
/* ------------------------------------------------------------------ */

// Explicit kill switch. Must be deliberately re-enabled to resume Steam scanning.
const STEAM_SYNC_ENABLED = false

type SyncSummary = {
  skipped: boolean
  status: string
  pagesFetched: number
  gamesSeen: number
  gamesUpserted: number
  newDiscounts: number
  enrichedCount: number
  error: string | null
}

async function runSync(ctx: ActionCtx): Promise<SyncSummary> {
  if (!STEAM_SYNC_ENABLED) return {
    skipped: true,
    status: "disabled",
    pagesFetched: 0,
    gamesSeen: 0,
    gamesUpserted: 0,
    newDiscounts: 0,
    enrichedCount: 0,
    error: "Synchronizace SteamRadaru je vypnutá.",
  }
  const startedAt = Date.now()
  const start = await ctx.runMutation(internal.sync.startRun, {})
  if (!start.started) {
    return {
      skipped: true,
      status: "running",
      pagesFetched: 0,
      gamesSeen: 0,
      gamesUpserted: 0,
      newDiscounts: 0,
      enrichedCount: 0,
      error: null,
    }
  }

  let pageCursor = start.pageCursor
  let pagesFetched = 0
  let totalAvailable: number | null = null
  let gamesSeen = 0
  let gamesUpserted = 0
  let newDiscounts = 0
  let enrichedCount = 0
  const errors: string[] = []

  for (let i = 0; i < PAGES_PER_RUN; i += 1) {
    const currentMaxPage = totalAvailable !== null ? Math.max(0, Math.ceil(totalAvailable / PAGE_SIZE) - 1) : MAX_PAGE
    const page = pageCursor % (currentMaxPage + 1)
    try {
      const { rows, totalCount } = await fetchSearchPage(page * PAGE_SIZE, PAGE_SIZE)
      if (totalCount !== null) totalAvailable = totalCount
      if (rows.length === 0) {
        pageCursor = 0
        break
      }
      const result = await ctx.runMutation(internal.sync.upsertGames, {
        rows,
        seenAt: Date.now(),
      })
      gamesSeen += rows.length
      gamesUpserted += result.inserted + result.updated
      newDiscounts += result.inserted
      pagesFetched += 1
      pageCursor = page + 1
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Neznámá chyba Steamu")
      break
    }
    await sleep(400)
  }

  const candidates = await ctx.runQuery(internal.sync.enrichmentCandidates, {
    limit: ENRICH_PER_RUN,
  })
  let enrichFailures = 0
  for (const candidate of candidates) {
    try {
      const ok = await enrichOne(ctx, candidate.appid)
      if (ok) enrichedCount += 1
      else enrichFailures += 1
    } catch {
      enrichFailures += 1
    }
    await sleep(ENRICH_DELAY_MS)
  }
  // Official batched Steam metadata: product type, weighted tags, review totals.
  // A bounded request, independent of sale-price collection.
  try { await ctx.runAction(internal.catalog_metadata.refreshBatch,{}) }
  catch { /* Do not interrupt price sync when optional metadata is unavailable. */ }

  // Verify reviews using official Steam Store batch metadata. Bounded to
  // 150 games/3 requests; independent of price scanning and fail-open for sync.
  try {
    await ctx.runAction(internal.reviews.refreshBatch, {})
  } catch {
    // Keep prior review data; review lookup must not block price updates.
  }
  // Reuse existing scheduled sync, without adding a new cron or broad crawler.
  // Bounded to eight Steam AppDetails requests and independent of price updates.
  try {
    await ctx.runAction(internal.metacritic.refreshBatch, {})
  } catch {
    // Critic score availability is optional and must never fail price synchronization.
  }

  if (candidates.length > 0 && enrichFailures > candidates.length / 2) {
    errors.push(
      "Steam nevrátil metadata pro většinu her (pravděpodobně omezení počtu dotazů). Data zůstala zachována.",
    )
  }

  const failedHard = pagesFetched === 0
  const status = failedHard ? "failed" : errors.length > 0 ? "partial" : "success"

  await ctx.runMutation(internal.sync.finishRun, {
    status,
    pageCursor,
    pagesFetched,
    totalAvailable,
    gamesSeen,
    gamesUpserted,
    newDiscounts,
    enrichedCount,
    lastError: errors.length > 0 ? errors.slice(0, 3).join(" | ") : null,
    durationMs: Date.now() - startedAt,
    success: !failedHard,
  })

  // Once per completed sync, precompute counters from the same selected catalog.
  // Never let optional statistics block or fail the original price synchronization.
  try { await ctx.runAction(internal.catalog_stats.refresh,{}) }
  catch { /* Preserve last verified counters; next scheduled sync retries. */ }

  return {
    skipped: false,
    status,
    pagesFetched,
    gamesSeen,
    gamesUpserted,
    newDiscounts,
    enrichedCount,
    error: errors.length > 0 ? errors[0] : null,
  }
}

/** Manual synchronization triggered from the header refresh action. */
export const runNow = action({
  args: {},
  handler: async (ctx): Promise<SyncSummary> => runSync(ctx),
})

/**
 * Scheduled synchronization. Registered in convex/crons.ts (every 8 hours,
 * i.e. three times per day). Convex crons are active only after deployment of
 * crons.ts, and the run lock prevents overlapping jobs.
 */
export const autoRun = internalAction({
  args: {},
  handler: async (ctx): Promise<SyncSummary> => runSync(ctx),
})
