import {euroCents,normaliseRegion,verifyMarketplaceVariant,type MarketplaceQuote,type Provider} from "../src/lib/marketplace-pilot"

/** All marketplace prices are provisional until checkout fees and Czech activation are confirmed. */
const NOTE = "Cena nabídky bez nezávisle ověřených poplatků při platbě."
type Item = Record<string, unknown>
function asRecord(x: unknown):Item | null { return x!==null && typeof x==="object" && !Array.isArray(x) ? x as Item : null }
function text(x:unknown):string {return typeof x==="string" ? x.trim() : ""}
function safeUrl(value:unknown,provider:Provider):string|null {
  if (typeof value!=="string") return null
  try {
    const u = new URL(value)
    const root = provider==="hrk"?"hrkgame.com":provider==="g2a"?"g2a.com":"kinguin.net"
    return u.protocol==="https:" && (u.hostname===root || u.hostname.endsWith("."+root)) ? u.href : null
  } catch {return null}
}
function acceptableTitle(gameName:string, productName:string):boolean {
  const clean=(v:string)=>v.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()
  const target=clean(gameName)
  const candidate=clean(productName.replace(/\b(?:pc steam|steam cd key|steam key|steam|cd key|digital key|global|europe|eu|cz|pc)\b/ig," "))
  if (!target || !candidate) return false
  // Never substitute a DLC, edition upgrade, account, or different version.
  if (/\b(?:dlc|expansion|season pass|upgrade|account|offline activation|random|gift|trial)\b/i.test(productName)) return false
  return candidate===target
}
function makeQuote(input:{
  provider:Provider;appid:number;gameName:string;productName:string;
  price:unknown;region:string;activation:string;edition:string;delivery:string;
  productUrl?:unknown;checkedAt:number;
}): MarketplaceQuote | null {
  if (!acceptableTitle(input.gameName,input.productName)) return null
  const p=euroCents(input.price)
  if (p===null)return null
  const valid=verifyMarketplaceVariant({
    expectedAppid:input.appid,mappedAppid:input.appid,
    title:input.productName,region:input.region,activation:input.activation,
    edition:input.edition,delivery:input.delivery,
  })
  if (!valid.valid)return null
  return {appid:input.appid,provider:input.provider,title:input.productName,
    priceCents:p,currency:"EUR",region:normaliseRegion(input.region),
    activation:"Steam",edition:"base",checkedAt:input.checkedAt,
    productUrl:safeUrl(input.productUrl,input.provider),note:NOTE}
}
function regionFromTitle(title:string):string|null {
  if (/\b(global|worldwide|region free)\b/i.test(title))return "GLOBAL"
  if (/\b(eu|europe)\b/i.test(title))return "EU"
  if (/\b(cz|czech republic)\b/i.test(title))return "CZ"
  return null
}
export function quoteFromG2A(appid:number,gameName:string,payload:unknown,checkedAt:number):MarketplaceQuote|null {
  const data=asRecord(asRecord(payload)?.data)
  if (!data || data.currency!=="EUR")return null
  const title=text(data.name)
  const region=regionFromTitle(title)
  if (!/\bsteam\b/i.test(title) || !/\bkey\b/i.test(title) || !region) return null
  const offers=Array.isArray(data.offers)?data.offers.map(asRecord).filter((x):x is Item=>x!==null):[]
  const prices=offers.filter(o=>typeof o.quantity==="number" && o.quantity>0)
    .map(o=>euroCents(o.price)).filter((n):n is number=>n!==null)
  const best=prices.length?Math.min(...prices):null
  return best===null?null:makeQuote({appid,gameName,provider:"g2a",productName:title,
    price:(best/100).toFixed(2),region,activation:"Steam",edition:"base",delivery:"key",
    checkedAt})
}
export function quoteFromKinguin(appid:number,gameName:string,payload:unknown,checkedAt:number):MarketplaceQuote|null {
  const data=asRecord(payload)
  if (!data || String(data.steam??"")!==String(appid) || data.isPreorder===true)return null
  const title=text(data.name)
  if (!/steam/i.test(text(data.platform)) || !/\bkey\b/i.test(title))return null
  if (Array.isArray(data.countryLimitation) && data.countryLimitation.some(x=>text(x).toUpperCase()==="CZ"))return null
  let region=text(data.regionalLimitations)
  if (/region free|worldwide|global/i.test(region))region="GLOBAL"
  else if (/europe|\beu\b/i.test(region))region="EU"
  else if (/czech/i.test(region))region="CZ"
  else return null
  if (typeof data.qty!=="number" || data.qty<1)return null
  return makeQuote({appid,gameName,provider:"kinguin",productName:title,
    price:data.price,region,activation:"Steam",edition:"base",delivery:"key",
    productUrl:data.productUrl,checkedAt})
}
/** HRK feed layout is contractual: never silently assume arbitrary CSV/XML fields. */
export function quoteFromHrk(appid:number,gameName:string,payload:unknown,checkedAt:number):MarketplaceQuote|null {
  const data=asRecord(payload)
  if (!data || data.currency!=="EUR" || data.appid!==appid)return null
  if (data.available !== true && !(typeof data.stock==="number" && data.stock>0))return null
  return makeQuote({appid,gameName,provider:"hrk",productName:text(data.name),
    price:data.price,region:text(data.region),activation:text(data.activation),
    edition:text(data.edition),delivery:text(data.delivery),
    productUrl:data.url,checkedAt})
}
