import {describe,it,expect} from "vitest"
import {DEFAULT_PROFILE} from "./preferences"
import {isHiddenGem,isRadarMatch,radarFreshMatches,priceVerdict,DEFAULT_RADAR} from "./personal-radar"
import {scoreGame} from "./match"
import type {Game} from "./types"

const g:Game={_id:"test",appid:1184370,name:"Tactical Game",headerImage:null,
  steamUrl:"https://store.steampowered.com/app/1184370",currency:"EUR",
  priceInitial:5000,priceFinal:1999,priceInitialText:null,priceFinalText:null,
  discountPercent:60,reviewPercent:94,reviewCount:320,reviewLabel:null,
  releaseDateText:null,releaseYear:2025,platforms:["win"],
  genres:["rpg","crpg","turn_based_tactics"],genreLabels:["RPG","CRPG","Tahová taktika"],
  tags:["RPG","CRPG","Turn-Based Combat","Choices Matter","Story Rich","Singleplayer","Fantasy","Turn-Based Tactics"],
  tagSource:"steam-store-browse",
  steamTagWeights:[{id:1,name:"CRPG",weight:100,rank:1}],
  shortDescription:"Tactical turn-based RPG",developers:[],publishers:[],appType:"game",
  isFree:false,categories:[],enrichedAt:null,enrichedSource:null,firstSeenAt:1000,lastSeenAt:1000,source:"test",
}
describe("personal radar, hidden gems and honest historical prices",()=>{
 it("recognizes proven high-fit under-1000-review gems",()=>{
  const high=scoreGame(g,DEFAULT_PROFILE).score
  expect(high).toBeGreaterThan(70)
  expect(isHiddenGem(g,DEFAULT_PROFILE)).toBe(true)
  expect(isHiddenGem({...g,reviewCount:1000},DEFAULT_PROFILE)).toBe(false)
  expect(isHiddenGem({...g,tagSource:undefined},DEFAULT_PROFILE)).toBe(false)
  expect(isHiddenGem({...g,appType:"dlc"},DEFAULT_PROFILE)).toBe(false)
 })
 it("personal radar is opt-in and only counts genuinely newly observed promotions",()=>{
   const p={...DEFAULT_RADAR,enabled:true,minMatch:65,lastCheckedAt:2000}
   const current={...g,discountFirstObservedAt:3000}
   expect(isRadarMatch(current,DEFAULT_PROFILE,p)).toBe(true)
   expect(radarFreshMatches([current],DEFAULT_PROFILE,p,[],[])).toHaveLength(1)
   expect(radarFreshMatches([current],DEFAULT_PROFILE,{...p,enabled:false},[],[])).toHaveLength(0)
   expect(radarFreshMatches([{...current,discountFirstObservedAt:1500}],DEFAULT_PROFILE,p,[],[])).toHaveLength(0)
   expect(radarFreshMatches([{...current,discountFirstObservedAt:undefined}],DEFAULT_PROFILE,p,[],[])).toHaveLength(0)
   expect(radarFreshMatches([current],DEFAULT_PROFILE,p,[g.appid],[])).toHaveLength(0)
   expect(radarFreshMatches([current],DEFAULT_PROFILE,p,[],[g.appid])).toHaveLength(0)
 })
 it("price history never invents older data and requires comparable currencies",()=>{
   expect(priceVerdict([],1999,"EUR").sampleCount).toBe(0)
   expect(priceVerdict([{observedAt:1,priceCents:1999,currency:"EUR"}],1999,"EUR").label)
     .toBe("První cenové pozorování")
   expect(priceVerdict([{observedAt:1,priceCents:2499,currency:"EUR"},{observedAt:2,priceCents:1999,currency:"EUR"}],1999,"EUR").min).toBe(1999)
   expect(priceVerdict([{observedAt:1,priceCents:100,currency:"USD"}],1999,"EUR").sampleCount).toBe(0)
 })
})
