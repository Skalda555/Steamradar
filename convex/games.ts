import {v} from "convex/values"
import {query} from "./_generated/server"
import {reconcileSteamPrice} from "./price_integrity"
import {selectCatalog,compactCatalogGame,CATALOG_MAX,COVERAGE_NOTE} from "./catalog_selection"

/** One indexed selection. Client receives only fields needed to list/filter/score.
 * Full game description, developers and publishers are fetched on opening detail.
 */
export const list=query({
  args:{},
  handler:async ctx=>{
    const selected=await selectCatalog(ctx.db,Date.now())
    return selected.map(compactCatalogGame)
  },
})

/** Full-database title search stays independent of the current discounted sample. */
export const search=query({
  args:{term:v.string()},
  handler:async(ctx,{term})=>{
    const clean=term.trim().slice(0,80)
    if(clean.length<2)return []
    const games=await ctx.db.query("games")
      .withSearchIndex("search_name",q=>q.search("name",clean)).take(80)
    const freshSince=Date.now()-9*24*60*60*1000
    return games.filter(g=>g.lastSeenAt>=freshSince).map(reconcileSteamPrice)
  },
})

/** Constant-size public response and two indexed single-row reads.
 * Previously this query reread ~2950 full games on every reactive update.
 */
export const syncStatus=query({
  args:{},
  handler:async ctx=>{
    const [state,stats]=await Promise.all([
      ctx.db.query("syncState").withIndex("by_key",q=>q.eq("key","global")).unique(),
      ctx.db.query("catalogStatistics").withIndex("by_key",q=>q.eq("key","global")).unique(),
    ])
    return {
      state,
      syncEnabled:false,
      storedGames:stats?.storedGames??0,
      enrichedGames:stats?.enrichedGames??0,
      metacriticGames:stats?.metacriticGames??0,
      metacriticChecked:stats?.metacriticChecked??0,
      eligibleGames:stats?.eligibleGames??0,
      maxGames:stats?.maxGames??CATALOG_MAX,
      coverageNote:COVERAGE_NOTE,
      statisticsComputedAt:stats?.computedAt??null,
    }
  },
})

/** Full metadata on demand, 1 indexed document instead of duplicating it across all cards. */
export const byAppid=query({
  args:{appid:v.number()},
  handler:async(ctx,args)=>{
    const game=await ctx.db.query("games").withIndex("by_appid",q=>q.eq("appid",args.appid)).unique()
    return game?reconcileSteamPrice(game):null
  },
})
