import {describe,it,expect} from "vitest"
import {compactCatalogGame,summarizeCatalog,CATALOG_MAX,type SelectedGame} from "./catalog_selection"
import {scoreGame} from "../src/lib/match"
import {DEFAULT_PROFILE} from "../src/lib/preferences"
import type {Game} from "../src/lib/types"

const game:Game={
  _id:"id",appid:1184370,name:"Tactical Game",headerImage:null,
  steamUrl:"https://store.steampowered.com/app/1184370/",currency:"EUR",
  priceInitial:3000,priceFinal:1500,priceInitialText:"30,00 €",priceFinalText:"15,00 €",
  discountPercent:50,reviewPercent:92,metacriticScore:84,reviewCount:850,reviewLabel:null,
  releaseDateText:"November 2025",releaseYear:2025,platforms:["win"],
  genres:["rpg","crpg"],genreLabels:["RPG","CRPG"],tags:["RPG","CRPG","Turn-Based Combat","Strategy"],
  steamTagWeights:[{id:1,name:"CRPG",weight:200,rank:1}],
  tagSource:"steam-store-browse",shortDescription:"A long tactical game description...",
  developers:["Publisher Developer"],publishers:["Publisher Inc"],
  appType:"game",isFree:false,categories:["single_player"],
  enrichedAt:100,enrichedSource:"steam-appdetails",firstSeenAt:100,lastSeenAt:200,
  source:"steam-store-search",
}
function doc(g:Game,extra:Record<string,unknown>={}):SelectedGame{
  return {...g,_creationTime:123,metacriticCheckedAt:100,...extra} as SelectedGame
}

describe("precomputed catalog parity and compact client transfer",()=>{
 it("preserves all coverage counters with previous eligible-game definitions",()=>{
  const games=[doc(game),doc({...game,appid:2,appType:"dlc",metacriticScore:79}),
    doc({...game,appid:3,appType:"software"}),doc({...game,appid:4,appType:null,metacriticScore:null,enrichedAt:null}, {metacriticCheckedAt:null}),
    doc({...game,appid:5,discountPercent:0,metacriticScore:50})]
  expect(summarizeCatalog(games)).toEqual({
    storedGames:5,enrichedGames:4,metacriticGames:1,
    metacriticChecked:1,eligibleGames:2,maxGames:CATALOG_MAX,
  })
 })
 it("keeps real Steam discount, profile Match Score and metadata confidence",()=>{
  const full=scoreGame(game,DEFAULT_PROFILE)
  const compact=compactCatalogGame(doc(game))
  const fromList=scoreGame(compact,DEFAULT_PROFILE)
  expect(fromList).toEqual(full)
  expect(compact).toMatchObject({appid:game.appid,priceFinal:1500,discountPercent:50,
    reviewCount:850,tagSource:"steam-store-browse",descriptionAvailable:true})
  expect(compact.shortDescription).toBeNull()
  expect(compact.developers).toEqual([])
  expect(compact.publishers).toEqual([])
  expect(compact.steamTagWeights).toEqual(game.steamTagWeights?.map(({name,rank})=>({name,rank})))
 })
 it("keeps no-description confidence and verified Steam review information",()=>{
  const noDesc={...game,shortDescription:null,reviewPercent:75}
  const compact=compactCatalogGame(doc(noDesc))
  expect(compact.descriptionAvailable).toBe(false)
  expect(scoreGame(compact,DEFAULT_PROFILE)).toEqual(scoreGame(noDesc,DEFAULT_PROFILE))
 })
})
