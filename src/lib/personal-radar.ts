import type {Game,Profile} from "./types"
import {scoreGame} from "./match"
import {isDlc} from "./dlc"

export type RadarPreferences={enabled:boolean;minMatch:number;minReviewPercent:number;minDiscount:number;lastCheckedAt:number}
export const DEFAULT_RADAR:RadarPreferences={enabled:false,minMatch:80,minReviewPercent:80,minDiscount:50,lastCheckedAt:0}

export function isHiddenGem(game:Game,profile:Profile):boolean {
  const score=scoreGame(game,profile)
  return !isDlc(game) && game.discountPercent>0
    && game.reviewCount!==null && game.reviewCount>=25 && game.reviewCount<1000
    && game.reviewPercent!==null && game.reviewPercent>=85
    && game.tagSource==="steam-store-browse" && game.tags.length>=5
    && score.score!==null && score.score>=70
    && score.confidence!=="Nízká"
}
export function isRadarMatch(game:Game,profile:Profile,radar:RadarPreferences):boolean {
  const score=scoreGame(game,profile)
  return !isDlc(game) && game.discountPercent>=radar.minDiscount
    && game.reviewPercent!==null && game.reviewPercent>=radar.minReviewPercent
    && game.tagSource==="steam-store-browse" && game.tags.length>=5
    && score.score!==null && score.score>=radar.minMatch
    && score.confidence!=="Nízká"
}
/** A matched offer is 'new' only if first observed discounted after the user opted in.
 * Legacy firstSeenAt is NOT sale start and is insufficient for an alert.
 */
export function radarFreshMatches(games:Game[],profile:Profile,radar:RadarPreferences,
  ownedIds:readonly number[],dislikedIds:readonly number[]):Game[]{
  if(!radar.enabled||!radar.lastCheckedAt)return []
  const skip=new Set([...ownedIds,...dislikedIds])
  return games.filter(g=>!skip.has(g.appid)
    && typeof g.discountFirstObservedAt==="number"
    && g.discountFirstObservedAt>radar.lastCheckedAt
    && isRadarMatch(g,profile,radar))
    .sort((a,b)=>(b.discountFirstObservedAt??0)-(a.discountFirstObservedAt??0))
}
export type ObservedPrice={priceCents:number;observedAt:number;currency:string}
export function priceVerdict(entries:ObservedPrice[],current:number|null,currency:string|null){
  const matching=entries.filter(x=>x.currency===currency&&x.priceCents>=0&&Number.isFinite(x.priceCents))
  if(current===null||!matching.length)return {label:"Zatím bez historie",min:null,sampleCount:0} as const
  const min=Math.min(...matching.map(x=>x.priceCents))
  if(matching.length<2)return {label:"První cenové pozorování",min,sampleCount:matching.length} as const
  return {label:current<=min?"Nejnižší cena v načtené historii":"Cena nad minimem načtené historie",min,sampleCount:matching.length} as const
}
