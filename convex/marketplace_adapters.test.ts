import {describe,it,expect} from "vitest"
import {quoteFromG2A,quoteFromKinguin,quoteFromHrk} from "./marketplace_adapters"
describe("real marketplace data adapters",()=>{
 const now=Date.now()
 it("accepts cheapest in-stock G2A EUR offer only for matching Steam Key GLOBAL",()=>{
   const sample={data:{name:"Clair Obscur: Expedition 33 Steam Key GLOBAL",currency:"EUR",
     offers:[{price:"4.51",quantity:1},{price:"3.25",quantity:3},{price:"1.00",quantity:0}]}}
   const quote=quoteFromG2A(1903340,"Clair Obscur: Expedition 33",sample,now)
   expect(quote).toMatchObject({appid:1903340,priceCents:325,region:"GLOBAL",provider:"g2a"})
 })
 it("rejects G2A accounts, regional restrictions and edition upgrades",()=>{
   const product=(name:string)=>({data:{name,currency:"EUR",offers:[{price:"3.25",quantity:1}]}})
   expect(quoteFromG2A(1903340,"Clair Obscur: Expedition 33",product("Clair Obscur: Expedition 33 Steam Account GLOBAL"),now)).toBeNull()
   expect(quoteFromG2A(1903340,"Clair Obscur: Expedition 33",product("Clair Obscur: Expedition 33 Steam Key US"),now)).toBeNull()
   expect(quoteFromG2A(1903340,"Clair Obscur: Expedition 33",product("Clair Obscur: Expedition 33 Deluxe Upgrade Steam Key GLOBAL"),now)).toBeNull()
 })
 it("reads Kinguin only with matching official Steam App ID and CZ-valid Steam key",()=>{
   const sample={steam:"1942280",name:"Brotato Steam CD Key GLOBAL",platform:"PC Steam",
     regionalLimitations:"REGION FREE",countryLimitation:[],price:2.49,qty:5}
   expect(quoteFromKinguin(1942280,"Brotato",sample,now)).toMatchObject({priceCents:249,provider:"kinguin"})
   expect(quoteFromKinguin(1942280,"Brotato",{...sample,steam:"1903340"},now)).toBeNull()
   expect(quoteFromKinguin(1942280,"Brotato",{...sample,countryLimitation:["CZ"]},now)).toBeNull()
 })
 it("accepts only explicit in-stock, normalized HRK feed records",()=>{
   const row={appid:1562430,name:"DREDGE Steam Key EU",price:"7.99",currency:"EUR",region:"EU",
     activation:"Steam",edition:"base",delivery:"key",stock:5}
   expect(quoteFromHrk(1562430,"DREDGE",row,now)).toMatchObject({priceCents:799,provider:"hrk",region:"EU"})
   expect(quoteFromHrk(1562430,"DREDGE",{...row,stock:0},now)).toBeNull()
   expect(quoteFromHrk(1562430,"DREDGE",{...row,price:"0,99"},now)).toBeNull()
 })
})
