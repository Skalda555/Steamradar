import {internalMutation,query} from "./_generated/server"
import {v} from "convex/values"
import {OFFICIAL_SHOPS,validateAuthorizedOffer} from "../src/lib/official-shops"
const provider=v.union(v.literal("fanatical"),v.literal("gmg"),v.literal("humble"))
const quote=v.object({
  appid:v.number(),provider,title:v.string(),priceCents:v.number(),
  currency:v.literal("EUR"),region:v.union(v.literal("CZ"),v.literal("EU"),v.literal("GLOBAL")),
  activation:v.literal("Steam"),edition:v.literal("base"),productUrl:v.string(),
  observedAt:v.number(),partnerSource:v.string(),
})
/** Operator-only ingestion of a partner-approved normalized feed; no public price writes. */
export const importApproved=internalMutation({
  args:{offers:v.array(quote)},
  handler:async(ctx,{offers})=>{
    if(offers.length>20)throw new Error("Pilot limited to 20 approved products per import")
    const seen=new Set<string>()
    for(const offer of offers){
      const key=offer.provider+":"+offer.appid
      if(seen.has(key)||!validateAuthorizedOffer(offer))throw new Error("Unverified or duplicate affiliate offer")
      seen.add(key)
      const game=await ctx.db.query("games").withIndex("by_appid",q=>q.eq("appid",offer.appid)).unique()
      if(!game||game.appType!=="game")throw new Error("Unverified base-game App ID")
    }
    for(const offer of offers){
      const existing=await ctx.db.query("officialStoreOffers")
        .withIndex("by_provider_appid",q=>q.eq("provider",offer.provider).eq("appid",offer.appid)).unique()
      if(existing)await ctx.db.patch(existing._id,offer)
      else await ctx.db.insert("officialStoreOffers",offer)
    }
    return {accepted:offers.length,steamPricesModified:0}
  },
})
export const pilot=query({
  args:{},
  handler:async ctx=>{
    const counts=[] as Array<{provider:string;quotes:number;status:"ready"|"needs_access"}>
    const offers:Array<{appid:number;provider:"fanatical"|"gmg"|"humble";title:string;priceCents:number;currency:"EUR";region:"CZ"|"EU"|"GLOBAL";activation:"Steam";edition:"base";productUrl:string;observedAt:number;partnerSource:string}>=[]
    for(const shop of OFFICIAL_SHOPS){
      const entries=await ctx.db.query("officialStoreOffers")
        .withIndex("by_provider_appid",q=>q.eq("provider",shop.id)).take(30)
      const valid=entries.filter(x=>validateAuthorizedOffer(x))
      counts.push({provider:shop.id,quotes:valid.length,status:valid.length?"ready":"needs_access"})
      offers.push(...valid.map(({_id,_creationTime,...q})=>q))
    }
    return {providers:counts,quotes:offers}
  },
})
