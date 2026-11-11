/** Client and Convex share the same bounded Steam page size.
 * Counts reflect Steam sale listings, not necessarily unique base games.
 */
export const DEALS_PAGE_SIZE=100
// One explicit user click reads at most five public Steam pages; never a full background scan.
export const DEALS_BATCH_PAGES=5
export const DEALS_BATCH_SIZE=DEALS_PAGE_SIZE*DEALS_BATCH_PAGES

export function nextSteamDealsStart(
  start:number,received:number,totalCount:number|null,
):number|null{
  if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(received)||received<=0)return null
  const next=start+DEALS_PAGE_SIZE
  if(totalCount!==null && Number.isSafeInteger(totalCount) && totalCount>=0)
    return next<totalCount?next:null
  return received>=DEALS_PAGE_SIZE?next:null
}

export function appendUniqueGames<T extends {appid:number}>(current:readonly T[],incoming:readonly T[]):T[]{
  const seen=new Set(current.map(g=>g.appid))
  return [...current,...incoming.filter(game=>{
    if(seen.has(game.appid))return false
    seen.add(game.appid)
    return true
  })]
}
