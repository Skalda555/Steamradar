/** Steam Store's public search index: includes full-price games outside deal scans. */
export type StoreSearchEntry = {
  type?: unknown
  id?: unknown
  name?: unknown
  price?: { currency?: unknown; initial?: unknown; final?: unknown }
  tiny_image?: unknown
}
export type VerifiedStoreResult = {
  appid:number
  name:string
  steamUrl:string
  priceInitial:number|null
  priceFinal:number|null
  currency:string|null
  discountPercent:number
  image:string|null
}
function safeCents(value:unknown):number|null {
  return typeof value==="number" && Number.isSafeInteger(value) && value>=0 && value<=100000000 ? value : null
}
export function parseVerifiedSearch(
  items:unknown,
  confirmedGameIds:ReadonlySet<number>,
  maxResults=10,
):VerifiedStoreResult[] {
  if(!Array.isArray(items))return []
  const result:VerifiedStoreResult[]=[]
  const seen=new Set<number>()
  for(const raw of items as StoreSearchEntry[]){
    if(result.length>=maxResults)break
    if(raw?.type!=="app" || typeof raw.id!=="number" || !Number.isSafeInteger(raw.id)
      || raw.id<=0 || !confirmedGameIds.has(raw.id) || seen.has(raw.id))continue
    if(typeof raw.name!=="string" || !raw.name.trim() || raw.name.length>180)continue
    const price=raw.price
    const currency=price?.currency==="EUR"?"EUR":null
    const initial=currency?safeCents(price?.initial):null
    const final=currency?safeCents(price?.final):null
    const discountPercent=initial!==null && final!==null && initial>0
      ? Math.max(0,Math.min(100,Math.round((initial-final)/initial*100))):0
    const image=typeof raw.tiny_image==="string" && /^https:\/\/(?:[^/]+\.)?steamstatic\.com\//i.test(raw.tiny_image)
      ?raw.tiny_image:null
    seen.add(raw.id)
    result.push({appid:raw.id,name:raw.name.trim(),
      steamUrl:"https://store.steampowered.com/app/"+raw.id+"/",
      priceInitial:initial,priceFinal:final,currency,
      discountPercent,image})
  }
  return result
}
