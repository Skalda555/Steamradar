import {describe,it,expect} from "vitest"
import {fromStoreResult,fromSaleRow,withLiveMetadata} from "./live_game_mapping"
import {scoreGame} from "../src/lib/match"
import {DEFAULT_PROFILE} from "../src/lib/preferences"
import type {AppDetails,SteamSpyDetails} from "./steam"

const at=Date.UTC(2026,10,10,14,0)
const basic={
  appid:1086940,name:"Baldur's Gate 3",
  steamUrl:"https://store.steampowered.com/app/1086940/",
  priceInitial:5999,priceFinal:5999,currency:"EUR",discountPercent:0,
  image:"https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1086940/header.jpg",
}
describe("no-database live Steam games",()=>{
  it("does not fabricate new-sale dates, historical prices or verified Steam community tags",()=>{
    const game=fromStoreResult(basic,at)
    expect(game.appid).toBe(1086940)
    expect(game.source).toBe("steam-store-live")
    expect(game.firstSeenAt).toBe(0)
    expect(game.discountFirstObservedAt).toBeUndefined()
    expect(game.tagSource).toBeUndefined()
    expect(game.reviewCount).toBeNull()
    expect(game.priceFinal).toBe(5999)
    expect(game._id).toBe("steam-1086940")
  })
  it("normalizes a Steam deal from public search without writing a document",()=>{
    const g=fromSaleRow({
      appid:1,name:"A game",headerImage:null,steamUrl:"https://store.steampowered.com/app/1/",
      currency:"EUR",priceInitial:2000,priceFinal:500,priceInitialText:"20 €",priceFinalText:"5 €",
      discountPercent:75,reviewPercent:90,reviewCount:250,reviewLabel:null,
      releaseDateText:"2025",releaseYear:2025,platforms:["win"],
    },at)
    expect(g).toMatchObject({discountPercent:75,priceFinal:500,reviewCount:250,firstSeenAt:0})
  })
  it("adds Steam metadata on request but preserves original price when details lack pricing",()=>{
    const base=fromStoreResult(basic,at)
    const details:AppDetails={
      genreIds:["2","3"],genres:[],genreLabels:[],categories:["single_player"],
      shortDescription:"A tactical RPG",developers:["Developer"],publishers:["Publisher"],
      appType:"game",isFree:false,releaseDateText:"2023",releaseYear:2023,platforms:["win"],
      headerImage:null,currency:null,priceInitial:null,priceFinal:null,
      priceInitialText:null,priceFinalText:null,discountPercent:null,metacriticScore:90,
    }
    const spy:SteamSpyDetails={tags:["CRPG","Turn-Based Combat"],reviewPercent:96,reviewCount:10000}
    const updated=withLiveMetadata(base,details,spy,at+100)
    expect(updated.priceFinal).toBe(5999)
    expect(updated.genres).toEqual(expect.arrayContaining(["strategy","rpg","crpg","turn_based_tactics"]))
    expect(updated.tagSource).toBeUndefined()
    expect(updated.tags).toContain("CRPG")
    expect(updated.enrichedSource).toBe("steam-appdetails+steamspy")
    expect(scoreGame(base,DEFAULT_PROFILE).score).toBeNull()
    expect(scoreGame(updated,DEFAULT_PROFILE).score).toBeGreaterThan(0)
  })
})
