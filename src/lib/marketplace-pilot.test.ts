import {describe,it,expect} from "vitest"
import {PILOT_APPIDS,PROVIDERS,euroCents,verifyMarketplaceVariant,usableQuote,type MarketplaceQuote} from "./marketplace-pilot"

describe("20-game HRK, G2A and Kinguin pilot",()=>{
 const good = {expectedAppid:1903340,mappedAppid:1903340,title:"Clair Obscur: Expedition 33 Steam Key",activation:"Steam",region:"EU",edition:"standard",delivery:"digital key"}
 it("limits work to 20 unique Steam games and exactly three providers",()=>{
   expect(PILOT_APPIDS).toHaveLength(20)
   expect(new Set(PILOT_APPIDS).size).toBe(20)
   expect(PROVIDERS).toEqual(["hrk","g2a","kinguin"])
 })
 it("accepts verified EUR base Steam keys valid in Czechia",()=>{
   expect(verifyMarketplaceVariant(good).valid).toBe(true)
   expect(verifyMarketplaceVariant({...good,region:"GLOBAL"}).valid).toBe(true)
 })
 it("refuses mismatched games, unknown region and other platforms",()=>{
   expect(verifyMarketplaceVariant({...good,mappedAppid:1942280}).valid).toBe(false)
   expect(verifyMarketplaceVariant({...good,region:"US"}).valid).toBe(false)
   expect(verifyMarketplaceVariant({...good,activation:"Epic Games"}).valid).toBe(false)
 })
 it("refuses Steam accounts, DLC, edition upgrades and uncertain delivery",()=>{
   expect(verifyMarketplaceVariant({...good,delivery:"Account"}).valid).toBe(false)
   expect(verifyMarketplaceVariant({...good,title:"Expedition 33 Deluxe Edition Upgrade"}).valid).toBe(false)
   expect(verifyMarketplaceVariant({...good,edition:"deluxe"}).valid).toBe(false)
 })
 it("strictly parses EUR to eurocents, rejecting currency guesses",()=>{
   expect(euroCents("3.99")).toBe(399)
   expect(euroCents("3.9")).toBe(390)
   expect(euroCents("0.01")).toBe(1)
   expect(euroCents("3,99")).toBe(null)
   expect(euroCents("-5")).toBe(null)
   expect(euroCents("NaN")).toBe(null)
 })
 it("never displays expired or invalid offers as live",()=>{
   const now=Date.now()
   const q:MarketplaceQuote={appid:1903340,provider:"g2a",title:good.title,priceCents:399,currency:"EUR",region:"EU",activation:"Steam",edition:"base",checkedAt:now,productUrl:null,note:"Checkout fees not verified"}
   expect(usableQuote(q,now)).toBe(true)
   expect(usableQuote({...q,checkedAt:now-25*60*60*1000},now)).toBe(false)
   expect(usableQuote({...q,priceCents:0},now)).toBe(false)
 })
})
