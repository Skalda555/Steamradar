import { internalAction, internalMutation, internalQuery } from "./_generated/server"
import { internal } from "./_generated/api"
import { v } from "convex/values"
import { normalizeGenres } from "./steam"
import { decodeBrowseMetadata } from "./store_browse_metadata"

/** One fixed-size batch per call, independent of price collection.
 * Official Steam Browse supplies type, review counts and weighted tag IDs.
 * Retry failure next time; never write metadata from failed requests.
 */
const BATCH_SIZE = 40
const MAX_PER_DAY = BATCH_SIZE
const CHECK_INTERVAL = 30 * 24 * 60 * 60 * 1000

export const candidates = internalQuery({
  args: {},
  handler: async ctx => {
    const popular = await ctx.db.query("games")
      .withIndex("by_review_count").order("desc").take(1400)
    const now = Date.now()
    const selected = popular.filter(g =>
      g.discountPercent > 0
      && (!g.tagVerifiedAt || now - g.tagVerifiedAt > CHECK_INTERVAL
        || (!g.appTypeVerifiedAt && !g.appTypeCheckedAt))
    )
    // Known production leaks must get a verified Steam type immediately,
    // even when their review rank lies outside the popular sample.
    const priorityIds = [325724, 2868390]
    const priority = [] as number[]
    for (const appid of priorityIds) {
      const item = await ctx.db.query("games")
        .withIndex("by_appid", q=>q.eq("appid",appid)).unique()
      if (item && (!item.appTypeVerifiedAt || now-item.appTypeVerifiedAt > CHECK_INTERVAL))
        priority.push(appid)
    }
    // Reserve half the same fixed 40-item budget for promising under-reviewed games.
    // Otherwise a popular-first catalogue never gathers evidence for Hidden Gems.
    const lesserKnown = selected.filter(g=>(g.reviewCount??0)>=25
      && (g.reviewCount??0)<1000 && (g.reviewPercent??0)>=85).slice(0,20)
    const mainstream = selected.filter(g=>(g.reviewCount??0)>=1000).slice(0,20)
    return [...new Set([...priority,...mainstream.map(g=>g.appid),
      ...lesserKnown.map(g=>g.appid),...selected.map(g=>g.appid)])].slice(0,BATCH_SIZE)
  },
})

const metadataEntry = v.object({
  appid: v.number(),
  appType: v.union(v.literal("game"), v.literal("dlc"), v.literal("software"), v.null()),
  steamTagWeights: v.array(v.object({
    id: v.number(), name: v.string(), weight: v.number(), rank: v.number(),
  })),
  tags: v.array(v.string()),
  unmappedTagIds: v.array(v.number()),
  reviewCount: v.union(v.number(), v.null()),
  reviewPercent: v.union(v.number(), v.null()),
})

export const applyBatch = internalMutation({
  args: { entries: v.array(metadataEntry), checkedAt: v.number() },
  handler: async (ctx, { entries, checkedAt }) => {
    if (entries.length > BATCH_SIZE) throw new Error("Metadata batch limit exceeded")
    let updated=0, dlc=0, tagged=0, reviews=0
    for (const e of entries) {
      const game = await ctx.db.query("games")
        .withIndex("by_appid", q=>q.eq("appid",e.appid)).unique()
      if (!game) continue
      const patch: Record<string,unknown> = { tagVerifiedAt: checkedAt, appTypeCheckedAt: checkedAt }
      if (e.appType) {
        patch.appType = e.appType
        patch.appTypeVerifiedAt = checkedAt
        if (e.appType === "dlc") dlc++
      }
      if (e.tags.length) {
        const weighted = e.steamTagWeights
        const derived = normalizeGenres([], e.tags)
        const genres = [...game.genres]
        const labels = [...game.genreLabels]
        for (let i=0;i<derived.genres.length;i++) {
          const genre=derived.genres[i]
          if (!genres.includes(genre)) {
            genres.push(genre)
            labels.push(derived.genreLabels[i] ?? genre)
          }
        }
        patch.genres = genres
        patch.genreLabels = labels
        patch.tags = e.tags
        patch.steamTagWeights = weighted
        patch.tagSource = "steam-store-browse"
        tagged++
      }
      if (e.reviewCount !== null && e.reviewPercent !== null) {
        patch.reviewCount = e.reviewCount
        patch.reviewPercent = e.reviewPercent
        patch.reviewSource = "steam-store-browse"
        patch.reviewVerifiedAt = checkedAt
        reviews++
      }
      await ctx.db.patch(game._id, patch)
      updated++
    }
    return { updated, dlc, tagged, reviews }
  },
})

export const refreshBatch = internalAction({
  args: {},
  handler: async ctx => {
    const appids = await ctx.runQuery(internal.catalog_metadata.candidates,{})
    if (!appids.length) return {attempted:0,updated:0,dlc:0,tagged:0,reviews:0,unmapped:0}
    if (appids.length > MAX_PER_DAY) throw new Error("Metadata budget exceeded")
    const request = {
      ids: appids.map(appid=>({appid})),
      context: {language:"english",country_code:"CZ",steam_realm:1},
      data_request: {include_tag_count:20,include_reviews:true},
    }
    const response = await fetch(
      "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" +
      encodeURIComponent(JSON.stringify(request)),
      {signal:AbortSignal.timeout(12000)},
    )
    if (!response.ok) throw new Error("Steam Browse HTTP " + response.status)
    const payload = await response.json() as {
      response?: {store_items?: unknown[]}
    }
    const dictionaryResponse = await fetch(
      "https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english",
      {signal:AbortSignal.timeout(12000)},
    )
    if (!dictionaryResponse.ok) throw new Error("Steam Tag List HTTP " + dictionaryResponse.status)
    const dictionary = await dictionaryResponse.json() as {response?:{tags?:unknown[]}}
    if (!Array.isArray(payload.response?.store_items) || !Array.isArray(dictionary.response?.tags))
      throw new Error("Steam metadata response missing required arrays")
    const validIds = new Set(appids)
    const entries = decodeBrowseMetadata(payload.response.store_items, dictionary.response.tags)
      .filter(e=>validIds.has(e.appid))
    // Refuse to downgrade full records if Steam only returned a partial batch.
    const result = await ctx.runMutation(internal.catalog_metadata.applyBatch,{
      entries,checkedAt:Date.now(),
    })
    return {
      attempted:appids.length, returned:entries.length,
      unmapped:entries.reduce((n,e)=>n+e.unmappedTagIds.length,0),
      ...result,
    }
  },
})
