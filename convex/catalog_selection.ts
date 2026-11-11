import type {QueryCtx} from "./_generated/server"
import type {Game} from "../src/lib/types"
import {reconcileSteamPrice} from "./price_integrity"

/** Keep selection identical in the public list and periodically precomputed status. */
export const CATALOG_BANDS = [
  {min:0,max:30,take:500},
  {min:30,max:60,take:550},
  {min:60,max:80,take:550},
  {min:80,max:101,take:600},
] as const
export const CATALOG_POPULAR = 750
export const CATALOG_MAX = CATALOG_POPULAR + CATALOG_BANDS.reduce((sum,band)=>sum+band.take,0)
export const FRESH_WINDOW_MS = 9*24*60*60*1000
export const COVERAGE_NOTE = "Čerstvě pozorované slevy, výběr populárních her a všech slevových pásem; nikoliv kompletní katalog Steamu"

export async function selectCatalog(db:QueryCtx["db"],now:number) {
  const batches=await Promise.all(CATALOG_BANDS.map(band=>db.query("games")
    .withIndex("by_discount",q=>q.gte("discountPercent",band.min).lt("discountPercent",band.max))
    .order("desc").take(band.take)))
  const popular=await db.query("games")
    .withIndex("by_review_count").order("desc").take(CATALOG_POPULAR)
  const unique=new Map<number,(typeof popular)[number]>()
  // Preserve existing popular-first insertion order and newest discounted band winners.
  for(const g of [...popular,...batches.flat()]) unique.set(g.appid,g)
  return [...unique.values()].filter(g=>g.lastSeenAt>=now-FRESH_WINDOW_MS)
}
export type SelectedGame=Awaited<ReturnType<typeof selectCatalog>>[number]

/** Exactly preserve the previous 5 computed counters, but calculate them once per sync. */
export function summarizeCatalog(games:readonly SelectedGame[]){
  const eligible=games.filter(g=>g.discountPercent>0 && g.appType!=="dlc" && g.appType!=="software")
  return {
    storedGames:games.length,
    enrichedGames:games.filter(g=>g.enrichedAt!==null).length,
    metacriticGames:eligible.filter(g=>typeof g.metacriticScore==="number").length,
    metacriticChecked:eligible.filter(g=>g.metacriticCheckedAt!=null).length,
    eligibleGames:eligible.length,
    maxGames:CATALOG_MAX,
  }
}

/** Transfer only list/filter/matching fields. Full detail is loaded by indexed App ID on demand.
 * The boolean presence of a description is retained: it affects Match Score confidence.
 */
export function compactCatalogGame(g:SelectedGame):Game {
  const checked=reconcileSteamPrice(g)
  return {
    _id:checked._id,
    appid:checked.appid,
    name:checked.name,
    headerImage:checked.headerImage,
    steamUrl:checked.steamUrl,
    currency:checked.currency,
    priceInitial:checked.priceInitial,
    priceFinal:checked.priceFinal,
    priceInitialText:checked.priceInitialText,
    priceFinalText:checked.priceFinalText,
    discountPercent:checked.discountPercent,
    reviewPercent:checked.reviewPercent,
    metacriticScore:checked.metacriticScore,
    reviewCount:checked.reviewCount,
    reviewLabel:checked.reviewLabel,
    releaseDateText:null,  // detail-only; retrieved by games:byAppid
    releaseYear:checked.releaseYear,
    platforms:checked.platforms,
    genres:checked.genres,
    genreLabels:checked.genreLabels,
    tags:checked.tags,
    steamTagWeights:checked.steamTagWeights?.map(({name,rank})=>({name,rank})),
    tagSource:checked.tagSource,
    tagVerifiedAt:checked.tagVerifiedAt,
    discountFirstObservedAt:checked.discountFirstObservedAt,
    shortDescription:null,  // long detail-only text; availability retained for score confidence
    descriptionAvailable:Boolean(checked.shortDescription),
    developers:[],         // detail-only; fetched on open
    publishers:[],         // detail-only; fetched on open
    appType:checked.appType,
    isFree:checked.isFree,
    categories:checked.categories,
    enrichedAt:checked.enrichedAt,
    enrichedSource:null,   // diagnostic, not needed in lists
    firstSeenAt:checked.firstSeenAt,
    lastSeenAt:checked.lastSeenAt,
    source:checked.source,
  }
}
