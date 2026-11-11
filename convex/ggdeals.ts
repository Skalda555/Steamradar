import {v} from "convex/values"
import {action} from "./_generated/server"
import {parseGGDealsPrices} from "./ggdeals_parse"

/** GG.deals free Prices API: explicit one-game lookup only.
 * No cron, no database reads/writes and no GG.deals API key in client responses.
 * Free plan counts each looked-up appid towards 100/min and 1000/hour quota.
 */
export const lookup = action({
  args:{appid:v.number()},
  handler:async(_ctx,{appid})=>{
    if(!Number.isSafeInteger(appid)||appid<=0||appid>100_000_000)
      throw new Error("Neplatné Steam App ID.")
    const key=process.env.GGDEALS_API_KEY
    if(!key)throw new Error("GG.deals API klíč není dostupný na serveru.")
    // Region EU is NOT a verification of activation eligibility in Czechia.
    const url=new URL("https://api.gg.deals/v1/prices/by-steam-app-id/")
    url.searchParams.set("key",key)
    url.searchParams.set("ids",String(appid))
    url.searchParams.set("region","eu")

    let response:Response
    try{
      response=await fetch(url.toString(),{
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(7000),
      })
    }catch(error){
      // Fetch exceptions can contain the request URL with an API key: never log the URL or full error.
      const code=(error as {cause?:{code?:unknown}})?.cause?.code
      const safeCode=typeof code==="string" && /^[A-Z_]+$/.test(code)?code:"unknown"
      const cause=(error as {cause?:{name?:unknown;code?:unknown}})?.cause
      const safeName=error instanceof Error?error.name:"unknown"
      const safeCauseName=typeof cause?.name==="string"?cause.name:"unknown"
      console.error("GG.deals connection failure", {name:safeName,causeName:safeCauseName,code:safeCode})
      throw new Error("GG.deals momentálně neodpovídá. Zkuste to později.")
    }
    if(response.status===400){
      const body=await response.json().catch(()=>null) as {data?:{message?:unknown}}|null
      if(typeof body?.data?.message==="string" && /confirm your email/i.test(body.data.message))
        throw new Error("GG.deals: nejprve potvrďte e-mailovou adresu ve svém účtu.")
      throw new Error("GG.deals odmítl požadavek. Zkontrolujte stav API klíče.")
    }
    if(response.status===429)throw new Error("GG.deals: překročen limit API. Zkuste to později.")
    if(response.status===401||response.status===403)
      throw new Error("GG.deals odmítl API klíč nebo přístup. Ověřte oprávnění klíče.")
    if(!response.ok)throw new Error("GG.deals je nyní nedostupný (HTTP "+response.status+").")
    let payload:unknown
    try{payload=await response.json()}catch{
      throw new Error("GG.deals vrátil nečitelná data.")
    }
    return {
      appid,
      region:"eu" as const,
      checkedAt:Date.now(),
      price:parseGGDealsPrices(payload,appid),
      source:"GG.deals" as const,
    }
  },
})
