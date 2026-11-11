import { internalAction, internalMutation, internalQuery, query } from "./_generated/server"
import { internal } from "./_generated/api"
import { v } from "convex/values"
import { PILOT_APPIDS, PROVIDERS, usableQuote, type Provider, type MarketplaceQuote } from "../src/lib/marketplace-pilot"
import { quoteFromG2A, quoteFromHrk, quoteFromKinguin } from "./marketplace_adapters"

const sourceStatus = v.union(v.literal("needs_access"),v.literal("needs_mapping"),v.literal("ready"),v.literal("failed"))
const sourceId = v.union(v.literal("hrk"),v.literal("g2a"),v.literal("kinguin"))
const quoteSchema = v.object({
  appid:v.number(),provider:sourceId,title:v.string(),priceCents:v.number(),
  currency:v.literal("EUR"),region:v.union(v.literal("GLOBAL"),v.literal("EU"),v.literal("CZ")),
  activation:v.literal("Steam"),edition:v.literal("base"),checkedAt:v.number(),
  productUrl:v.union(v.string(),v.null()),note:v.string(),
})

export const pilot = query({
  args:{},
  handler: async ctx => {
    const games = await Promise.all(PILOT_APPIDS.map(appid=>
      ctx.db.query("games").withIndex("by_appid",q=>q.eq("appid",appid)).unique()))
    const status = await Promise.all(PROVIDERS.map(async provider => {
      const found=await ctx.db.query("marketplacePilotStatus")
        .withIndex("by_provider",q=>q.eq("provider",provider)).unique()
      return found
        ? { provider, status:found.status, message:found.message, checkedAt:found.checkedAt,
            checkedProducts:found.checkedProducts,validOffers:found.validOffers }
        : {provider,status:"needs_access" as const,message:"Přístup k produktovým datům nebyl nastaven.",checkedAt:null,checkedProducts:0,validOffers:0}
    }))
    const quotes = (await Promise.all(PROVIDERS.flatMap(provider=>
      PILOT_APPIDS.map(appid=>ctx.db.query("marketplacePilotQuotes")
        .withIndex("by_provider_appid",q=>q.eq("provider",provider).eq("appid",appid)).unique()))))
      .filter((q):q is NonNullable<typeof q>=>q!==null)
      .filter(q=>usableQuote(q))
      .map(({_id,_creationTime,...q})=>q)
    return {
      games:games.filter((g):g is NonNullable<typeof g>=>g!==null).map(g=>({
        appid:g.appid,name:g.name,headerImage:g.headerImage,
        priceFinal:g.priceFinal,currency:g.currency,
        discountPercent:g.discountPercent,steamUrl:g.steamUrl,
        appType:g.appType,
      })),
      status,quotes,limit:PILOT_APPIDS.length,
    }
  },
})

export const pilotGames = internalQuery({
  args:{},
  handler: async ctx => (await Promise.all(PILOT_APPIDS.map(appid=>
    ctx.db.query("games").withIndex("by_appid",q=>q.eq("appid",appid)).unique())))
    .filter((g):g is NonNullable<typeof g>=>g!==null)
    .filter(g=>g.appType==="game")
    .map(g=>({appid:g.appid,name:g.name})),
})

export const saveSource = internalMutation({
  args:{
    provider:sourceId,status:sourceStatus,message:v.string(),
    checkedAt:v.number(),checkedProducts:v.number(),quotes:v.array(quoteSchema),
  },
  handler: async (ctx,args) => {
    if (args.quotes.length>PILOT_APPIDS.length)throw new Error("Pilot limited to 20 offers per provider")
    const uniq=new Set<number>()
    for (const quote of args.quotes) {
      if (quote.provider!==args.provider || !usableQuote(quote,args.checkedAt) || uniq.has(quote.appid))
        throw new Error("Invalid or duplicate pilot quote")
      uniq.add(quote.appid)
    }
    // Stale quotes are never exposed as live when a provider fails a later request.
    for (const quote of args.quotes) {
      const prior=await ctx.db.query("marketplacePilotQuotes")
        .withIndex("by_provider_appid",q=>q.eq("provider",quote.provider).eq("appid",quote.appid)).unique()
      if(prior)await ctx.db.patch(prior._id,quote)
      else await ctx.db.insert("marketplacePilotQuotes",quote)
    }
    const prior=await ctx.db.query("marketplacePilotStatus")
      .withIndex("by_provider",q=>q.eq("provider",args.provider)).unique()
    const status={provider:args.provider,status:args.status,message:args.message,
      checkedAt:args.checkedAt,checkedProducts:args.checkedProducts,validOffers:args.quotes.length}
    if(prior)await ctx.db.patch(prior._id,status)
    else await ctx.db.insert("marketplacePilotStatus",status)
    return status
  },
})

function mappings(value:string|undefined):Map<number,string> {
  const result=new Map<number,string>()
  if(!value)return result
  let parsed:unknown
  try{parsed=JSON.parse(value)}catch{throw new Error("Mapování produktů musí být validní JSON")}
  if (!parsed || typeof parsed!=="object" || Array.isArray(parsed)) throw new Error("Neplatné mapování produktu")
  for(const [key,id] of Object.entries(parsed)) {
    const appid=Number(key)
    if (PILOT_APPIDS.includes(appid as typeof PILOT_APPIDS[number]) && (typeof id==="string" || typeof id==="number"))
      result.set(appid,String(id))
  }
  return result
}
async function fetchJson(url:string,init?:RequestInit):Promise<unknown> {
  const res=await fetch(url,{...init,signal:AbortSignal.timeout(11000)})
  if(!res.ok)throw new Error("Zdroj zamítl cenový požadavek (HTTP "+res.status+")")
  return res.json()
}
async function token(endpoint:string,clientId:string,secret:string):Promise<string> {
  const body=new URLSearchParams({grant_type:"client_credentials",client_id:clientId,client_secret:secret})
  const response=await fetchJson(endpoint,{
    method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body,
  }) as {access_token?:unknown}
  if (typeof response.access_token!=="string" || response.access_token.length<8)
    throw new Error("Nepodařilo se získat API token")
  return response.access_token
}
type GameRow={appid:number;name:string}
type Result={status:"needs_access"|"needs_mapping"|"ready"|"failed";message:string;checkedProducts:number;quotes:MarketplaceQuote[]}
async function checkProvider(provider:Provider,games:GameRow[],now:number):Promise<Result> {
  if(provider==="hrk") {
    const url=process.env.HRK_FEED_URL
    if(!url)return {status:"needs_access",message:"HRK produktový feed je dostupný na žádost. Zatím není připojen.",checkedProducts:0,quotes:[]}
    const mappingsHrk=mappings(process.env.HRK_PRODUCTS_JSON)
    if(!mappingsHrk.size)return {status:"needs_mapping",message:"Chybí potvrzené párování 20 Steam her na HRK SKU.",checkedProducts:0,quotes:[]}
    const u=new URL(url)
    if (u.protocol!=="https:" || u.username || u.password)throw new Error("Feed musí mít bezpečnou HTTPS adresu")
    const response=await fetch(url,{signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw new Error("Feed HRK není dostupný: HTTP "+response.status)
    if (Number(response.headers.get("content-length")??0)>2_000_000)throw new Error("Feed HRK je pro pilot příliš velký")
    const data=await response.text()
    if(data.length>2_000_000)throw new Error("Feed HRK přesahuje limit pilotu")
    let json:unknown
    try{json=JSON.parse(data)}catch{throw new Error("Formát HRK feedu vyžaduje domluvený JSON adaptér")}
    const root=json as {products?:unknown}
    const rows=Array.isArray(json)?json:Array.isArray(root?.products)?root.products:[]
    const quotes:MarketplaceQuote[]=[]
    for (const game of games) {
      const sku=mappingsHrk.get(game.appid)
      if (!sku)continue
      const source=rows.find(x=>x&&typeof x==="object"&&String((x as {id?:unknown}).id)===sku)
      if(!source)continue
      const quote=quoteFromHrk(game.appid,game.name,{...(source as object),appid:game.appid},now)
      if(quote)quotes.push(quote)
    }
    return {status:"ready",message:"Načten schválený HRK feed. Zobrazují se pouze bezpečně spárované klíče.",checkedProducts:games.length,quotes}
  }
  if (provider==="g2a") {
    const clientId=process.env.G2A_CLIENT_ID, secret=process.env.G2A_CLIENT_SECRET
    if(!clientId||!secret)return {status:"needs_access",message:"G2A Export API vyžaduje schválené OAuth2 přihlašovací údaje.",checkedProducts:0,quotes:[]}
    const map=mappings(process.env.G2A_PRODUCTS_JSON)
    if(!map.size)return {status:"needs_mapping",message:"Chybí ručně ověřená G2A Product ID pro hry z pilotu.",checkedProducts:0,quotes:[]}
    const access=await token("https://api.g2a.com/oauth/token",clientId,secret)
    const quotes:MarketplaceQuote[]=[]
    let checked=0
    for(const game of games) {
      const productId=map.get(game.appid)
      if(!productId || !/^\d{14}$/.test(productId))continue
      const data=await fetchJson("https://api.g2a.com/export/v1/product-offers/"+productId,{
        headers:{Authorization:"Bearer "+access,Accept:"application/json"},
      })
      checked++
      const quote=quoteFromG2A(game.appid,game.name,data,now)
      if(quote)quotes.push(quote)
    }
    return {status:"ready",message:"G2A Export API připojeno. Ceny jsou bez ověření případných poplatků při platbě.",checkedProducts:checked,quotes}
  }
  const apiKey=process.env.KINGUIN_API_KEY
  if(!apiKey)return {status:"needs_access",message:"Kinguin eCommerce API vyžaduje schválený API klíč.",checkedProducts:0,quotes:[]}
  const map=mappings(process.env.KINGUIN_PRODUCTS_JSON)
  if(!map.size)return {status:"needs_mapping",message:"Chybí ručně ověřená Kinguin ID pro hry z pilotu.",checkedProducts:0,quotes:[]}
  const quotes:MarketplaceQuote[]=[]
  let checked=0
  for(const game of games) {
    const productId=map.get(game.appid)
    if(!productId || !/^\d{1,12}$/.test(productId))continue
    const data=await fetchJson("https://gateway.kinguin.net/esa/api/v1/products/"+productId,{
      headers:{"X-Api-Key":apiKey,Accept:"application/json"},
    })
    checked++
    const quote=quoteFromKinguin(game.appid,game.name,data,now)
    if(quote)quotes.push(quote)
  }
  return {status:"ready",message:"Kinguin API připojeno. Ceny jsou bez ověření případných poplatků při platbě.",checkedProducts:checked,quotes}
}

/** Operator-only one-shot pilot: no public refresh and no scheduled keyshop scraping.
 * Only up to 20 explicitly approved products/provider. */
export const runPilot = internalAction({
  args:{},
  handler:async ctx=>{
    const games=await ctx.runQuery(internal.marketplace_pilot.pilotGames,{})
    const results:Array<{provider:Provider;status:"needs_access"|"needs_mapping"|"ready"|"failed";message:string;checkedAt:number;checkedProducts:number;validOffers:number}>=[]
    for (const provider of PROVIDERS) {
      const checkedAt=Date.now()
      let outcome:Result
      try{outcome=await checkProvider(provider,games,checkedAt)}
      catch{
        outcome={status:"failed",
          message:"Zdroj cen neodpověděl nebo nevrátil očekávaná data. Ověřte přístup a mapování.",
          checkedProducts:0,quotes:[]}
      }
      const state=await ctx.runMutation(internal.marketplace_pilot.saveSource,{
        provider,status:outcome.status,message:outcome.message,checkedAt,
        checkedProducts:outcome.checkedProducts,quotes:outcome.quotes,
      })
      results.push(state)
    }
    return {pilotGames:games.length,providers:results,steamPricesModified:0}
  },
})
