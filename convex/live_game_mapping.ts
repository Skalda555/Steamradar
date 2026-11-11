import type {Game} from "../src/lib/types"
import type {VerifiedStoreResult} from "../src/lib/steam-lookup"
import {normalizeGenres,type AppDetails,type SteamSpyDetails,type ParsedRow} from "./steam"

/** A Steam game in memory, not a persistent Convex document.
 * No fabricated sale-start, verification or historical-price observations.
 */
export function fromStoreResult(entry:VerifiedStoreResult,searchedAt:number):Game {
  return {
    _id:"steam-"+entry.appid,appid:entry.appid,name:entry.name,headerImage:entry.image,
    steamUrl:entry.steamUrl,currency:entry.currency,
    priceInitial:entry.priceInitial,priceFinal:entry.priceFinal,
    priceInitialText:null,priceFinalText:null,discountPercent:entry.discountPercent,
    reviewPercent:null,reviewCount:null,reviewLabel:null,metacriticScore:null,
    releaseDateText:null,releaseYear:null,platforms:[],genres:[],genreLabels:[],tags:[],
    shortDescription:null,developers:[],publishers:[],appType:"game",isFree:false,categories:[],
    enrichedAt:null,enrichedSource:null,firstSeenAt:0,lastSeenAt:searchedAt,source:"steam-store-live",
  }
}

export function fromSaleRow(row:ParsedRow,searchedAt:number):Game {
  return {
    _id:"steam-"+row.appid,appid:row.appid,name:row.name,headerImage:row.headerImage,
    steamUrl:row.steamUrl,currency:row.currency,priceInitial:row.priceInitial,
    priceFinal:row.priceFinal,priceInitialText:row.priceInitialText,
    priceFinalText:row.priceFinalText,discountPercent:row.discountPercent,
    reviewPercent:row.reviewPercent,reviewCount:row.reviewCount,reviewLabel:row.reviewLabel,
    metacriticScore:null,releaseDateText:row.releaseDateText,releaseYear:row.releaseYear,
    platforms:row.platforms,genres:[],genreLabels:[],tags:[],shortDescription:null,
    developers:[],publishers:[],appType:null,isFree:false,categories:[],
    enrichedAt:null,enrichedSource:null,firstSeenAt:0,lastSeenAt:searchedAt,source:"steam-store-live",
  }
}

/** Applies available current metadata to a game without replacing verified current price
 * with a blank AppDetails value. SteamSpy tags are NOT marked as officially verified.
 */
export function withLiveMetadata(game:Game,details:AppDetails|null,spy:SteamSpyDetails|null,now:number):Game {
  const tags=spy?.tags??game.tags
  const normalized=normalizeGenres(details?.genreIds??[],tags)
  const currency=details?.currency??game.currency
  const priceFinal=details?.currency && details.priceFinal!==null?details.priceFinal:game.priceFinal
  const priceInitial=details?.currency && details.priceInitial!==null?details.priceInitial:game.priceInitial
  return {
    ...game,
    headerImage:details?.headerImage??game.headerImage,
    currency,priceFinal,priceInitial,
    priceInitialText:details?.priceInitialText??game.priceInitialText,
    priceFinalText:details?.priceFinalText??game.priceFinalText,
    discountPercent:details?.discountPercent??game.discountPercent,
    reviewPercent:spy?.reviewPercent??game.reviewPercent,
    reviewCount:spy?.reviewCount??game.reviewCount,
    genres:normalized.genres.length?normalized.genres:game.genres,
    genreLabels:normalized.genreLabels.length?normalized.genreLabels:game.genreLabels,
    tags,
    shortDescription:details?.shortDescription??game.shortDescription,
    developers:details?.developers??game.developers,
    publishers:details?.publishers??game.publishers,
    appType:details?.appType??game.appType,
    isFree:details?.isFree??game.isFree,
    categories:details?.categories??game.categories,
    releaseDateText:details?.releaseDateText??game.releaseDateText,
    releaseYear:details?.releaseYear??game.releaseYear,
    platforms:details?.platforms?.length?details.platforms:game.platforms,
    metacriticScore:details?.metacriticScore??game.metacriticScore,
    enrichedAt:details||spy?now:game.enrichedAt,
    enrichedSource:details&&spy?"steam-appdetails+steamspy":details?"steam-appdetails":spy?"steamspy":game.enrichedSource,
  }
}
