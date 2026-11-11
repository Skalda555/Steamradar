/** Parsing of GG.deals Prices API responses.
 * GG.deals quotes lowest retail/keyshop prices but does NOT confirm a Steam key,
 * Czech activation, edition, seller or checkout fees.
 * Values are kept as cents in the currency explicitly provided by GG.deals.
 */
export type GGDealsPrice = {
  appid: number
  title: string
  url: string
  currency: string
  currentRetailCents: number|null
  currentKeyshopsCents: number|null
  historicalRetailCents: number|null
  historicalKeyshopsCents: number|null
}
function amountToCents(raw:unknown):number|null {
  if(typeof raw!=="string"||!/^(0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(raw))return null
  const [whole,fraction=""]=raw.split(".")
  const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"))
  return Number.isSafeInteger(cents)&&cents>=0?cents:null
}
export function parseGGDealsPrices(payload:unknown,appid:number):GGDealsPrice|null {
  if(!payload||typeof payload!=="object")throw new Error("GG.deals nevrátil platná data.")
  const envelope=payload as Record<string,unknown>
  if(envelope.success!==true||!envelope.data||typeof envelope.data!=="object")
    throw new Error("GG.deals nevrátil cenová data.")
  const raw=(envelope.data as Record<string,unknown>)[String(appid)]
  if(raw===null||raw===undefined)return null
  if(typeof raw!=="object")throw new Error("GG.deals: nesprávný formát položky.")
  const record=raw as Record<string,unknown>
  const prices=record.prices
  if(!prices||typeof prices!=="object")throw new Error("GG.deals: chybějící ceny.")
  const p=prices as Record<string,unknown>
  const currency=typeof p.currency==="string" && /^[A-Z]{3}$/.test(p.currency)?p.currency:""
  if(!currency)throw new Error("GG.deals: neznámá měna.")
  const url=typeof record.url==="string" && /^https:\/\/gg\.deals\/(?:game|pack)\/[a-z0-9-]+\/?(?:\?.*)?$/i.test(record.url)
    ?record.url:"https://gg.deals/steam/app/"+appid+"/"
  return {
    appid,
    title:typeof record.title==="string"?record.title.slice(0,200):"",
    url,currency,
    currentRetailCents:amountToCents(p.currentRetail),
    currentKeyshopsCents:amountToCents(p.currentKeyshops),
    historicalRetailCents:amountToCents(p.historicalRetail),
    historicalKeyshopsCents:amountToCents(p.historicalKeyshops),
  }
}
