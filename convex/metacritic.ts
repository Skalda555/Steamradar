import { internalAction, internalMutation, internalQuery } from "./_generated/server"
import { internal } from "./_generated/api"
import { v } from "convex/values"
import { fetchAppDetails } from "./steam"

/**
 * Bounded critic-score enrichment from Steam appdetails.
 * Intentionally separate from game-price scanning and never touches price fields.
 * Missing critic score is recorded as null and is not requested again for 30 days.
 */
const MAX_PER_BATCH = 24
const RECHECK_AFTER_MS = 30 * 24 * 60 * 60 * 1000

export const candidates = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now()
    // Prioritize popular eligible games, including modest discounts: the
    // former top-discount-only query skipped nearly every mainstream title.
    const games = await ctx.db.query("games")
      .withIndex("by_review_count").order("desc").take(1800)
    return games.filter(game =>
      game.discountPercent > 0
      && (game.reviewCount ?? 0) >= 1000
      && (game.metacriticCheckedAt == null || now - game.metacriticCheckedAt > RECHECK_AFTER_MS)
    ).slice(0, MAX_PER_BATCH).map(game => game.appid)
  },
})

export const storeScore = internalMutation({
  args: { appid: v.number(), score: v.union(v.number(), v.null()), checkedAt: v.number() },
  handler: async (ctx, args) => {
    const game = await ctx.db.query("games")
      .withIndex("by_appid", q => q.eq("appid", args.appid)).unique()
    if (!game) return false
    await ctx.db.patch(game._id, {
      metacriticScore: args.score,
      metacriticCheckedAt: args.checkedAt,
    })
    return true
  },
})

export const refreshBatch = internalAction({
  args: {},
  handler: async ctx => {
    const appids = await ctx.runQuery(internal.metacritic.candidates, {})
    let checked = 0
    let scored = 0
    let failed = 0
    for (const appid of appids) {
      try {
        const details = await fetchAppDetails(appid)
        if (details) {
          const score = details.metacriticScore
          await ctx.runMutation(internal.metacritic.storeScore, {
            appid, score, checkedAt: Date.now(),
          })
          checked += 1
          if (score !== null) scored += 1
        } else failed += 1
      } catch { failed += 1 }
      await new Promise(resolve => setTimeout(resolve, 900))
    }
    return { checked, scored, failed, attempted: appids.length }
  },
})
