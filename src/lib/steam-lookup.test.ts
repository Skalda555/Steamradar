import {describe,it,expect} from "vitest"
import {parseVerifiedSearch} from "./steam-lookup"
describe("on-demand Steam search beyond discount catalog",()=>{
 const data=[
  {type:"app",id:1086940,name:"Baldur's Gate 3",price:{currency:"EUR",initial:5999,final:5999}},
  {type:"app",id:2378500,name:"Baldur's Gate 3 - Deluxe DLC",price:{currency:"EUR",initial:975,final:975}},
  {type:"app",id:220,name:"Half-Life 2",price:{currency:"EUR",initial:969,final:499}},
 ]
 it("includes unsaleable full-price base games; never requires discount",()=>{
   const out=parseVerifiedSearch(data,new Set([1086940,220]))
   expect(out.map(g=>g.appid)).toEqual([1086940,220])
   expect(out[0]).toMatchObject({discountPercent:0,priceFinal:5999,currency:"EUR"})
   expect(out[1]).toMatchObject({discountPercent:49,priceFinal:499})
 })
 it("filters Steam-verified DLC even when search API marks type app",()=>{
   expect(parseVerifiedSearch(data,new Set([1086940])).map(g=>g.appid)).toEqual([1086940])
 })
 it("does not invent prices for unavailable / non-EUR offers",()=>{
   const entries=[
    {type:"app",id:1,name:"Game one",price:{currency:"USD",initial:1000,final:500}},
    {type:"app",id:2,name:"Game two"},
    {type:"app",id:3,name:"Game three",price:{currency:"EUR",initial:-10,final:0}},
   ]
   const out=parseVerifiedSearch(entries,new Set([1,2,3]))
   expect(out.every(g=>g.priceFinal===null || g.priceFinal===0)).toBe(true)
   expect(out[0].currency).toBe(null)
 })
 it("deduplicates and respects ten-game result cap",()=>{
   const items=Array.from({length:16},(_,i)=>({type:"app",id:i+1,name:"Game "+(i+1)}))
   items.unshift({...items[0]})
   const out=parseVerifiedSearch(items,new Set(Array.from({length:16},(_,i)=>i+1)))
   expect(out).toHaveLength(10)
   expect(new Set(out.map(g=>g.appid)).size).toBe(10)
 })
})
