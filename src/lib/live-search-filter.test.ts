import {describe,expect,it} from "vitest"
import {filterGames} from "./filtering"
import {DEFAULT_FILTERS,DEFAULT_PROFILE} from "./preferences"
import {fromStoreResult} from "../../convex/live_game_mapping"

const now=Date.UTC(2026,10,10,12,0)
const fullPrice=fromStoreResult({
  appid:1086940,name:"Baldur's Gate 3",steamUrl:"https://store.steampowered.com/app/1086940/",
  image:null,priceFinal:5999,priceInitial:5999,currency:"EUR",discountPercent:0,
},now)
const sale={...fullPrice,appid:2,name:"Another Game",discountPercent:60,priceInitial:1500,priceFinal:600}
describe("no-database explicit title search filters",()=>{
 it("shows full-priced games only when a user is searching a title",()=>{
   expect(filterGames([fullPrice],DEFAULT_FILTERS,DEFAULT_PROFILE,[],now,[])).toHaveLength(0)
   expect(filterGames([fullPrice],DEFAULT_FILTERS,DEFAULT_PROFILE,[],now,[],true)).toHaveLength(1)
 })
 it("keeps genuine discounts in normal current-deals views",()=>{
   expect(filterGames([sale,fullPrice],DEFAULT_FILTERS,DEFAULT_PROFILE,[],now,[]).map(x=>x.game.appid)).toEqual([2])
 })
 it("keeps user min-discount filter effective even in title-search mode",()=>{
   expect(filterGames([sale,fullPrice],{...DEFAULT_FILTERS,minDiscount:20},DEFAULT_PROFILE,[],now,[],true).map(x=>x.game.appid)).toEqual([2])
 })
})
