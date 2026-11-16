import type {Game,Profile} from "./types"
import {scoreGame} from "./match"
import {isDlc} from "./dlc"
import {STRONG_NEGATIVES} from "./preferences"

export type RadarPreferences={enabled:boolean;minMatch:number;minReviewPercent:number;minDiscount:number;releaseYearFrom:number|null;releaseYearTo:number|null;lastCheckedAt:number}
export const DEFAULT_RADAR:RadarPreferences={enabled:false,minMatch:80,minReviewPercent:80,minDiscount:50,releaseYearFrom:null,releaseYearTo:null,lastCheckedAt:0}

function matchesReleaseYear(game:Game,radar:RadarPreferences):boolean {
  const from=radar.releaseYearFrom??null
  const to=radar.releaseYearTo??null
  if(from===null&&to===null)return true
  if(game.releaseYear===null||game.releaseYear===undefined)return false
  return (from===null||game.releaseYear>=from)&&(to===null||game.releaseYear<=to)
}

export function hasRadarExclusion(game:Game,profile:Profile):boolean {
  const tags=new Set(game.tags.map(tag=>tag.toLowerCase()))
  const genres=new Set(game.genres.map(genre=>genre.toLowerCase()))
  const selected=new Set(profile.strongNegatives)
  return STRONG_NEGATIVES.some(option=>selected.has(option.key)
    && (option.tags.some(tag=>tags.has(tag.toLowerCase()))
      || option.genres.some(genre=>genres.has(genre.toLowerCase()))))
}

export function radarScore(game:Game,profile:Profile,wishlistGames:readonly Game[]=[]){
  const base=scoreGame(game,profile)
  if(base.score===null)return {score:null,bonus:0,confidence:base.confidence}
  const tags=new Set(game.tags.map(tag=>tag.toLowerCase()))
  const genres=new Set(game.genres.map(genre=>genre.toLowerCase()))
  const candidates=wishlistGames.filter(item=>item.appid!==game.appid&&(item.tags.length>0||item.genres.length>0))
  const overlap=candidates.reduce((best,item)=>{
    const itemTags=new Set(item.tags.map(tag=>tag.toLowerCase()))
    const itemGenres=new Set(item.genres.map(genre=>genre.toLowerCase()))
    const tagHits=[...itemTags].filter(tag=>tags.has(tag)).length
    const genreHits=[...itemGenres].filter(genre=>genres.has(genre)).length
    return Math.max(best,Math.min(10,tagHits*2+genreHits*2))
  },0)
  return {score:Math.min(100,base.score+overlap),bonus:overlap,confidence:base.confidence}
}

export function isHiddenGem(game:Game,profile:Profile,radar:RadarPreferences=DEFAULT_RADAR,wishlistGames:readonly Game[]=[],cachedScore?:ReturnType<typeof radarScore>):boolean {
  if(hasRadarExclusion(game,profile))return false
  const score=cachedScore??radarScore(game,profile,wishlistGames)
  return !isDlc(game) && matchesReleaseYear(game,radar) && game.discountPercent>=radar.minDiscount
    && game.reviewCount!==null && game.reviewCount>=25 && game.reviewCount<1000
    && game.reviewPercent!==null && game.reviewPercent>=radar.minReviewPercent
    && game.tagSource==="steam-store-browse" && game.tags.length>=5
    && score.score!==null && score.score>=radar.minMatch
    && score.confidence!=="Nízká"
}
export function isRadarMatch(game:Game,profile:Profile,radar:RadarPreferences,wishlistGames:readonly Game[]=[],cachedScore?:ReturnType<typeof radarScore>):boolean {
  if(hasRadarExclusion(game,profile))return false
  const score=cachedScore??radarScore(game,profile,wishlistGames)
  return !isDlc(game) && matchesReleaseYear(game,radar) && game.discountPercent>=radar.minDiscount
    && game.reviewPercent!==null && game.reviewPercent>=radar.minReviewPercent
    && score.score!==null && score.score>=radar.minMatch
}
/** A matched offer is 'new' only if first observed discounted after the user opted in.
 * Legacy firstSeenAt is NOT sale start and is insufficient for an alert.
 */
export function radarFreshMatches(games:Game[],profile:Profile,radar:RadarPreferences,
  ownedIds:readonly number[],dislikedIds:readonly number[],wishlistGames:readonly Game[]=[]):Game[]{
  if(!radar.enabled||!radar.lastCheckedAt)return []
  const skip=new Set([...ownedIds,...dislikedIds])
  return games.filter(g=>!skip.has(g.appid)
    && typeof g.discountFirstObservedAt==="number"
    && g.discountFirstObservedAt>radar.lastCheckedAt
    && isRadarMatch(g,profile,radar,wishlistGames))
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
