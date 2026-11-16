import {describe,it,expect} from "vitest"
import {DEFAULT_PROFILE} from "./preferences"
import {isHiddenGem,isRadarMatch,radarFreshMatches,priceVerdict,DEFAULT_RADAR,radarScore} from "./personal-radar"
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
 it("uses verified wishlist similarities without counting the game itself or inventing metadata",()=>{
   const related={...g,appid:123,tags:["RPG","Fantasy","Story Rich"],genres:["rpg"]}
   const base=radarScore(g,DEFAULT_PROFILE)
   const weighted=radarScore(g,DEFAULT_PROFILE,[related])
   expect(weighted.bonus).toBe(8)
   expect(weighted.score).toBe(Math.min(100,base.score!+8))
   expect(radarScore(g,DEFAULT_PROFILE,[g]).bonus).toBe(0)
   expect(radarScore({...g,tags:[],genres:[]},DEFAULT_PROFILE,[related]).score).toBeNull()
   const threshold={...DEFAULT_RADAR,minMatch:Math.min(100,base.score!+1)}
   if(base.score!<100)expect(isRadarMatch(g,DEFAULT_PROFILE,threshold,[related])).toBe(true)
 })
 it("recognizes proven high-fit under-1000-review gems",()=>{
  const high=scoreGame(g,DEFAULT_PROFILE).score
  expect(high).toBeGreaterThan(70)
  expect(isHiddenGem(g,DEFAULT_PROFILE)).toBe(true)
  expect(isHiddenGem({...g,reviewCount:1000},DEFAULT_PROFILE)).toBe(false)
  expect(isHiddenGem({...g,tagSource:undefined},DEFAULT_PROFILE)).toBe(false)
  expect(isHiddenGem({...g,appType:"dlc"},DEFAULT_PROFILE)).toBe(false)
 })
 it("uses the radar sliders as hidden-gem thresholds",()=>{
   expect(isHiddenGem({...g,discountPercent:0},DEFAULT_PROFILE,{...DEFAULT_RADAR,minDiscount:0})).toBe(true)
   expect(isHiddenGem({...g,discountPercent:0},DEFAULT_PROFILE,{...DEFAULT_RADAR,minDiscount:5})).toBe(false)
   expect(isHiddenGem(g,DEFAULT_PROFILE,{...DEFAULT_RADAR,minDiscount:65})).toBe(false)
   expect(isHiddenGem(g,DEFAULT_PROFILE,{...DEFAULT_RADAR,minReviewPercent:95})).toBe(false)
   expect(isHiddenGem(g,DEFAULT_PROFILE,{...DEFAULT_RADAR,minMatch:100})).toBe(false)
 })
 it("filters undiscounted radar games by match and Steam rating",()=>{
   const freeOfDiscount={...g,discountPercent:0}
   const thresholds={...DEFAULT_RADAR,minDiscount:0,minMatch:70,minReviewPercent:90}
   expect(isRadarMatch(freeOfDiscount,DEFAULT_PROFILE,thresholds)).toBe(true)
   expect(isRadarMatch({...freeOfDiscount,reviewPercent:89},DEFAULT_PROFILE,thresholds)).toBe(false)
   expect(isRadarMatch({...freeOfDiscount,reviewPercent:null},DEFAULT_PROFILE,thresholds)).toBe(false)
   expect(isRadarMatch(freeOfDiscount,DEFAULT_PROFILE,{...thresholds,minMatch:100})).toBe(false)
   expect(isRadarMatch(freeOfDiscount,DEFAULT_PROFILE,{...thresholds,minDiscount:5})).toBe(false)
 })
 it("filters radar matches and hidden gems by the selected release years",()=>{
   const radar={...DEFAULT_RADAR,releaseYearFrom:2020,releaseYearTo:2025}
   expect(isRadarMatch(g,DEFAULT_PROFILE,radar)).toBe(true)
   expect(isHiddenGem(g,DEFAULT_PROFILE,radar)).toBe(true)
   for(const releaseYear of [2019,2026,null]){
     expect(isRadarMatch({...g,releaseYear},DEFAULT_PROFILE,radar)).toBe(false)
     expect(isHiddenGem({...g,releaseYear},DEFAULT_PROFILE,radar)).toBe(false)
   }
   expect(isRadarMatch({...g,releaseYear:null},DEFAULT_PROFILE,DEFAULT_RADAR)).toBe(true)
   expect(isRadarMatch({...g,releaseYear:2020},DEFAULT_PROFILE,radar)).toBe(true)
 })
 it("excludes Teacup when any of its unwanted tags is selected, even with a wishlist bonus",()=>{
   const teacup={...g,appid:1444300,name:"Teacup",discountPercent:75,reviewPercent:96,reviewCount:807,
     genres:["exploration","adventure","indie","casual"],
     tags:["Cute","Exploration","Story Rich","Female Protagonist","Side Scroller","Funny","Narrative","Colorful","Nonlinear","Relaxing","Atmospheric","Family Friendly","2D","Adventure","Indie","Singleplayer","Casual","Short"]}
   const profile={...DEFAULT_PROFILE,strongNegatives:[],moderateNegatives:[]}
   const radar={...DEFAULT_RADAR,minMatch:0,minReviewPercent:0,minDiscount:0}
   expect(isRadarMatch(teacup,profile,radar,[g])).toBe(true)
   for(const key of ["relaxing","family_friendly","two_dimensional","casual"]){
     const filtered={...profile,strongNegatives:[key]}
     expect(isRadarMatch(teacup,filtered,radar,[g])).toBe(false)
     expect(isHiddenGem(teacup,filtered,radar,[g])).toBe(false)
   }
   expect(isRadarMatch({...teacup,tags:[],genres:["adventure"]},{...profile,strongNegatives:["relaxing"]},radar)).toBe(true)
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
