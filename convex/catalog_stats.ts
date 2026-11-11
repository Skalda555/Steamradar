import {internalAction,internalMutation,internalQuery} from "./_generated/server"
import {internal} from "./_generated/api"
import {selectCatalog,summarizeCatalog} from "./catalog_selection"
import {v} from "convex/values"

const counters=v.object({
  storedGames:v.number(),enrichedGames:v.number(),metacriticGames:v.number(),
  metacriticChecked:v.number(),eligibleGames:v.number(),maxGames:v.number(),
})
export const compute=internalQuery({
  args:{},
  handler:async ctx=>summarizeCatalog(await selectCatalog(ctx.db,Date.now())),
})
export const save=internalMutation({
  args:{counters,computedAt:v.number()},
  handler:async(ctx,{counters,computedAt})=>{
    const existing=await ctx.db.query("catalogStatistics")
      .withIndex("by_key",q=>q.eq("key","global")).unique()
    if(existing){
      if(existing.computedAt>computedAt)return false
      await ctx.db.patch(existing._id,{...counters,computedAt})
    }else await ctx.db.insert("catalogStatistics",{key:"global",...counters,computedAt})
    return true
  },
})
/** Explicit refresh once after a completed normal Steam sync, not on every client query. */
export const refresh=internalAction({
  args:{},
  handler:async ctx=>{
    const counters=await ctx.runQuery(internal.catalog_stats.compute,{})
    const computedAt=Date.now()
    await ctx.runMutation(internal.catalog_stats.save,{counters,computedAt})
    return {...counters,computedAt}
  },
})
