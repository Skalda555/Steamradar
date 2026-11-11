import { internalAction, internalMutation, internalQuery } from "./_generated/server"
import { internal } from "./_generated/api"
import { v } from "convex/values"

/** Official Steam Browse review totals. Avoid using partial search-preview counts
 * as total review counts for the 1000-review quality gate. */
const BATCH_SIZE = 50
const MAX_PER_RUN = 150
const RECHECK_MS = 7 * 24 * 60 * 60 * 1000

export const candidates = internalQuery({
  args: {},
  handler: async ctx => {
    const now = Date.now()
    const bands = [
      { min: 0, max: 30, take: 450 },
      { min: 30, max: 60, take: 500 },
      { min: 60, max: 80, take: 500 },
      { min: 80, max: 101, take: 550 },
    ]
    const batches = await Promise.all(bands.map(band =>
      ctx.db.query("games")
        .withIndex("by_discount", q => q.gte("discountPercent", band.min).lt("discountPercent", band.max))
        .order("desc").take(band.take),
    ))
    const popular = await ctx.db.query("games")
      .withIndex("by_review_count").order("desc").take(1400)
    const unique = new Map<number, (typeof popular)[number]>()
    for (const g of [...popular,...batches.flat()]) unique.set(g.appid,g)
    const candidates = [...unique.values()].filter(g =>
      g.discountPercent > 0 && (g.reviewVerifiedAt == null || now - g.reviewVerifiedAt > RECHECK_MS))
    // Verify plausible recommendations first. Unknown counts follow, instead
    // of spending all three Steam batch calls on obscure zero-review DLC.
    candidates.sort((a,b)=>
      Number((b.reviewCount ?? 0) >= 1000) - Number((a.reviewCount ?? 0) >= 1000)
      || (b.reviewCount ?? 0) - (a.reviewCount ?? 0))
    return candidates.slice(0, MAX_PER_RUN).map(g => g.appid)
  },
})

export const apply = internalMutation({
  args: {
    items: v.array(v.object({
      appid: v.number(),
      count: v.number(),
      percent: v.number(),
    })),
    verifiedAt: v.number(),
  },
  handler: async (ctx, args) => {
    let updated = 0
    for (const x of args.items) {
      const game = await ctx.db.query("games")
        .withIndex("by_appid", q => q.eq("appid",x.appid)).unique()
      if (!game) continue
      await ctx.db.patch(game._id, {
        reviewCount: x.count,
        reviewPercent: x.percent,
        reviewVerifiedAt: args.verifiedAt,
        reviewSource: "steam-store-browse",
      })
      updated++
    }
    return updated
  },
})

/** One explicitly requested Steam App ID; never changes price or discovery history. */
export const refreshOne = internalAction({
  args: { appid: v.number() },
  handler: async (ctx, { appid }) => {
    if (!Number.isSafeInteger(appid) || appid <= 0) throw new Error("Invalid Steam App ID")
    const payload = {
      ids: [{ appid }],
      context: { language:"english", country_code:"CZ", steam_realm:1 },
      data_request: { include_reviews:true },
    }
    const url = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json="
      + encodeURIComponent(JSON.stringify(payload))
    const response = await fetch(url, {signal: AbortSignal.timeout(12000)})
    if (!response.ok) throw new Error("Steam review metadata unavailable")
    const body = await response.json() as {response?: {store_items?: Array<{
      appid?: number; id?: number; reviews?: {summary_filtered?: {
        review_count?: number; percent_positive?: number
      }}
    }>}}
    const match = body.response?.store_items?.find(x => (x.appid ?? x.id) === appid)
    const count = match?.reviews?.summary_filtered?.review_count
    const percent = match?.reviews?.summary_filtered?.percent_positive
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 ||
      typeof percent !== "number" || percent < 0 || percent > 100)
      return { updated:false, reason:"reviews unavailable" }
    const updated = await ctx.runMutation(internal.reviews.apply, {
      items: [{appid, count, percent}], verifiedAt: Date.now(),
    })
    return { updated:updated === 1, count, percent }
  },
})

export const refreshBatch = internalAction({
  args: {},
  handler: async ctx => {
    const appids = await ctx.runQuery(internal.reviews.candidates, {})
    let updated = 0
    let failed = 0
    for (let i = 0; i < appids.length; i += BATCH_SIZE) {
      const ids = appids.slice(i, i + BATCH_SIZE)
      const payload = {
        ids: ids.map(appid=>({appid})),
        context: {language:"english",country_code:"CZ",steam_realm:1},
        data_request: {include_reviews:true},
      }
      const url = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json="
        + encodeURIComponent(JSON.stringify(payload))
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
        if (!response.ok) { failed += ids.length; continue }
        const body = await response.json() as { response?: { store_items?: Array<{
          appid?: number; id?: number; reviews?: {
            summary_filtered?: { review_count?: number; percent_positive?: number }
          }
        }> }}
        const valid = new Set(ids)
        const entries = (body.response?.store_items || []).flatMap(x => {
          const appid = x.appid ?? x.id ?? 0
          const count = x.reviews?.summary_filtered?.review_count
          const percent = x.reviews?.summary_filtered?.percent_positive
          if (!valid.has(appid) || typeof count !== "number" || count < 0 ||
              !Number.isSafeInteger(count) || typeof percent !== "number" ||
              percent < 0 || percent > 100) return []
          return [{ appid, count, percent }]
        })
        if (entries.length) updated += await ctx.runMutation(internal.reviews.apply, {
          items: entries, verifiedAt: Date.now(),
        })
        failed += ids.length - entries.length
      } catch { failed += ids.length }
      if (i + BATCH_SIZE < appids.length)
        await new Promise(resolve => setTimeout(resolve, 750))
    }
    return { attempted: appids.length, updated, failed }
  },
})
