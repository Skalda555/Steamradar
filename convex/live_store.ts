import {action} from "./_generated/server"
import {v} from "convex/values"
import {api} from "./_generated/api"
import {fetchAppDetails,fetchSearchPage,fetchSteamSpy} from "./steam"
import {fromSaleRow,fromStoreResult,withLiveMetadata} from "./live_game_mapping"
import type {Game} from "../src/lib/types"
import {DEALS_PAGE_SIZE,DEALS_BATCH_PAGES,nextSteamDealsStart} from "../src/lib/steam-deals-pagination"

/** No ctx.db, no mutations, no cron, no persistent game cache.
 * Search only when the user explicitly asks (Steam verified games, at most 10).
 */
const MAX_DETAIL_ENRICH=4
async function enrichFirst(games:Game[],now:number):Promise<Game[]>{
  const enriched=await Promise.all(games.slice(0,MAX_DETAIL_ENRICH).map(async game=>{
    const [details,spy]=await Promise.all([
      fetchAppDetails(game.appid).catch(()=>null),
      fetchSteamSpy(game.appid).catch(()=>null),
    ])
    return withLiveMetadata(game,details,spy,now)
  }))
  return [...enriched,...games.slice(MAX_DETAIL_ENRICH)]
}
export const search=action({
  args:{term:v.string()},
  handler:async(ctx,{term})=>{
    const clean=term.trim().replace(/\s+/g," ")
    if(clean.length<2||clean.length>60)throw new Error("Zadejte 2 až 60 znaků.")
    const result=await ctx.runAction(api.steam_lookup.search,{term:clean})
    const games=result.items.map(item=>fromStoreResult(item,result.searchedAt))
    return {games:await enrichFirst(games,result.searchedAt),fetchedAt:result.searchedAt,mode:"search" as const}
  },
})

/** Steam reports many thousands of discounted listings. Each user click reads at
 * most five 100-item Steam pages, never a background scan or full crawl.
 * Offsets are raw Steam listings, before filtering DLC or duplicates.
 * No Convex database reads/writes, caching or scheduled jobs.
 */
export const deals=action({
  args:{start:v.optional(v.number())},
  handler:async(_ctx,{start=0})=>{
    if(!Number.isSafeInteger(start)||start<0||start>50000||start%DEALS_PAGE_SIZE!==0)
      throw new Error("Neplatná stránka nabídky Steamu.")
    const fetchedAt=Date.now()
    const games:Game[]=[]
    let totalCount:number|null=null
    let nextStart:number|null=start
    let pagesFetched=0
    for(let i=0;i<DEALS_BATCH_PAGES&&nextStart!==null;i++){
      const cursor=nextStart
      try{
        const page=await fetchSearchPage(cursor,DEALS_PAGE_SIZE)
        pagesFetched++
        totalCount=page.totalCount??totalCount
        games.push(...page.rows.map(row=>fromSaleRow(row,fetchedAt)))
        nextStart=nextSteamDealsStart(cursor,page.rows.length,totalCount)
      }catch(error){
        if(pagesFetched===0)throw error
        // Return successfully fetched pages; the next click retries failed cursor.
        break
      }
    }
    const enriched=start===0?await enrichFirst(games,fetchedAt):games
    return {
      games:enriched,fetchedAt,mode:"deals" as const,
      totalCount:totalCount!==null&&Number.isSafeInteger(totalCount)&&totalCount>=0?totalCount:null,
      nextStart,pagesFetched,pageSize:DEALS_PAGE_SIZE,
    }
  },
})

/** Explicit price refresh for locally saved games. One live Steam AppDetails
 * request per ID, up to 20 games and only four requests concurrently.
 * No database documents, cron or background polling.
 */
export const wishlist=action({
  args:{items:v.array(v.object({appid:v.number(),name:v.string()}))},
  handler:async(_ctx,{items})=>{
    if(items.length>20)throw new Error("Najednou lze ověřit nejvýše 20 her.")
    const seen=new Set<number>()
    const clean=items.filter(item=>{
      if(!Number.isSafeInteger(item.appid)||item.appid<=0||item.appid>100_000_000
        ||!item.name.trim()||item.name.length>180||seen.has(item.appid))return false
      seen.add(item.appid)
      return true
    })
    const fetchedAt=Date.now()
    const games:Game[]=[]
    for(let i=0;i<clean.length;i+=4){
      const batch=await Promise.all(clean.slice(i,i+4).map(async item=>{
        const details=await fetchAppDetails(item.appid).catch(()=>null)
        if(!details)return null
        const base=fromStoreResult({
          appid:item.appid,name:item.name.trim(),
          steamUrl:"https://store.steampowered.com/app/"+item.appid+"/",
          image:null,priceInitial:null,priceFinal:null,currency:null,discountPercent:0,
        },fetchedAt)
        return withLiveMetadata(base,details,null,fetchedAt)
      }))
      for(const game of batch)if(game)games.push(game)
    }
    return {games,fetchedAt}
  },
})

/** One game's current full metadata when user opens detail; never stored in DB. */
export const detail=action({
  args:{appid:v.number()},
  handler:async(_ctx,{appid})=>{
    if(!Number.isSafeInteger(appid)||appid<=0||appid>100_000_000)throw new Error("Neplatné Steam App ID.")
    const [details,spy]=await Promise.all([
      fetchAppDetails(appid).catch(()=>null),
      fetchSteamSpy(appid).catch(()=>null),
    ])
    return {details,spy,fetchedAt:Date.now()}
  },
})
