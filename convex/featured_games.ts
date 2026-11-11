import {action} from "./_generated/server"
import {PILOT_APPIDS} from "../src/lib/marketplace-pilot"
import {decodeBrowseType} from "./store_browse_metadata"
import {fetchAppDetails} from "./steam"

/** Original curated 20-game showcase, sourced directly from Steam instead of
 * Convex games documents. Single bounded Steam request on page visit.
 * No writes, caches, scheduled scans or non-public credentials.
 */
export const featured=action({
  args:{},
  handler:async()=>{
    const input={
      ids:PILOT_APPIDS.map(appid=>({appid})),
      context:{language:"english",country_code:"CZ",steam_realm:1},
      data_request:{include_basic_info:true},
    }
    const url="https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json="
      +encodeURIComponent(JSON.stringify(input))
    let response:Response
    try{response=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(9000)})}
    catch{throw new Error("Steam dočasně neodpovídá. Zkuste načtení seznamu opakovat.")}
    if(!response.ok)throw new Error("Steam dočasně nevrací seznam her.")
    const payload=await response.json() as {response?:{store_items?:unknown}}
    const list=payload.response?.store_items
    if(!Array.isArray(list))throw new Error("Steam vrátil neplatný seznam her.")

    const byId=new Map<number,Record<string,unknown>>()
    for(const raw of list){
      if(!raw||typeof raw!=="object")continue
      const item=raw as Record<string,unknown>
      if(typeof item.appid!=="number" || !PILOT_APPIDS.includes(item.appid as typeof PILOT_APPIDS[number])
        ||decodeBrowseType(item.type)!=="game"||typeof item.name!=="string"||!item.name.trim())continue
      byId.set(item.appid,item)
    }
    const games=PILOT_APPIDS.flatMap(appid=>{
      const item=byId.get(appid)
      if(!item)return []
      const offer=item.best_purchase_option as Record<string,unknown>|undefined
      // Bundle prices may include multiple products, so are not comparable to a base game.
      const bundle=Boolean(offer?.bundleid) || typeof offer?.included_game_count==="number"
        && offer.included_game_count>1
      const value=offer?.final_price_in_cents
      const formatted=offer?.formatted_final_price
      const validPrice=!bundle && typeof value==="string" && /^\d{1,8}$/.test(value)
        && Number.isSafeInteger(Number(value)) && typeof formatted==="string" && formatted.includes("€")
      const priceFinal=validPrice?Number(value):null
      return [{appid,name:String(item.name).slice(0,180),appType:"game" as const,
        steamUrl:"https://store.steampowered.com/app/"+appid+"/",
        priceFinal,currency:validPrice?"EUR" as const:null,
        discountPercent:validPrice&&typeof offer?.discount_pct==="number"?
          Math.max(0,Math.min(100,offer.discount_pct)):0}]
    })
    // Some Steam Browse offers are multi-game bundles. For those few entries,
    // obtain the base-game price directly; never present a bundle as a single-game deal.
    await Promise.all(games.filter(g=>g.priceFinal===null).slice(0,3).map(async game=>{
      const detail=await fetchAppDetails(game.appid).catch(()=>null)
      if(detail?.currency==="EUR" && typeof detail.priceFinal==="number"
        && Number.isSafeInteger(detail.priceFinal) && detail.priceFinal>=0){
        game.priceFinal=detail.priceFinal
        game.currency="EUR"
        game.discountPercent=detail.discountPercent??0
      }
    }))
    return {games,fetchedAt:Date.now(),totalRequested:PILOT_APPIDS.length}
  },
})
