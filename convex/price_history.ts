import {query} from "./_generated/server"
import {v} from "convex/values"
/** Only observations captured by SteamRadar, never 'Steam historical low'. */
export const forGame=query({
  args:{appid:v.number()},
  handler:async (ctx,{appid})=>{
    if(!Number.isSafeInteger(appid)||appid<=0)return []
    const rows=await ctx.db.query("priceObservations")
      .withIndex("by_appid_observed",q=>q.eq("appid",appid)).order("desc").take(90)
    return rows.reverse().map(r=>({
      priceCents:r.priceCents,observedAt:r.observedAt,currency:r.currency,discountPercent:r.discountPercent,
    }))
  },
})
