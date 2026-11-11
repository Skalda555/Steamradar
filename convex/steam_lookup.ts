import {action} from "./_generated/server"
import {v} from "convex/values"
import {decodeBrowseType} from "./store_browse_metadata"
import {parseVerifiedSearch} from "../src/lib/steam-lookup"

/** Manual, on-submit lookup of Steam Store titles regardless of sale status.
 * No cron, DB writes, secret keys, keyshop scraping or automatic search-as-you-type.
 * At most two official Steam requests per explicit submit, 12 results confirmed.
 */
export const search = action({
  args:{term:v.string()},
  handler:async (_ctx,{term})=>{
    const name=term.trim().replace(/\s+/g," ")
    if(name.length<2 || name.length>60 || /[\x00-\x1F]/.test(name))
      throw new Error("Zadejte název hry o délce 2 až 60 znaků.")
    const url="https://store.steampowered.com/api/storesearch/?term="
      +encodeURIComponent(name)+"&l=english&cc=cz"
    const response=await fetch(url,{
      headers:{Accept:"application/json"},
      signal:AbortSignal.timeout(9000),
    })
    if(!response.ok)throw new Error("Vyhledávání ve Steamu je dočasně nedostupné.")
    const data=await response.json() as {items?:unknown}
    if(!Array.isArray(data.items))throw new Error("Steam nevrátil seznam her.")
    const potential=(data.items as Array<{type?:unknown;id?:unknown}>)
      .filter(i=>i.type==="app" && typeof i.id==="number" && Number.isSafeInteger(i.id) && i.id>0)
      .slice(0,12)
    if(!potential.length)return {term:name,items:[],searchedAt:Date.now()}
    const input={
      ids:potential.map(item=>({appid:item.id as number})),
      context:{language:"english",country_code:"CZ",steam_realm:1},
      data_request:{include_basic_info:true},
    }
    const verify=await fetch("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json="
      +encodeURIComponent(JSON.stringify(input)),{
      headers:{Accept:"application/json"},
      signal:AbortSignal.timeout(9000),
    })
    if(!verify.ok)throw new Error("Steam nyní nedokázal ověřit typ nalezené hry.")
    const detail=await verify.json() as {response?:{store_items?:Array<{appid?:number;type?:unknown}>}}
    if(!Array.isArray(detail.response?.store_items))throw new Error("Steam nevrátil ověřené typy her.")
    const confirmed=new Set<number>(detail.response.store_items
      .filter(i=>decodeBrowseType(i.type)==="game" && typeof i.appid==="number")
      .map(i=>i.appid as number))
    return {term:name,items:parseVerifiedSearch(data.items,confirmed,10),searchedAt:Date.now()}
  },
})
