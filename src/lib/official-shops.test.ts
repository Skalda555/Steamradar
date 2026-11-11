import {describe,it,expect} from "vitest"
import {OFFICIAL_SHOPS,validateAuthorizedOffer,type AuthorizedOffer} from "./official-shops"
describe("authorized retailer partner offers",()=>{
 const q:AuthorizedOffer={appid:1184370,provider:"fanatical",
  title:"Pathfinder Wrath of the Righteous Steam Key",priceCents:399,currency:"EUR",
  region:"EU",activation:"Steam",edition:"base",productUrl:"https://www.fanatical.com/en/game/pathfinder",
  observedAt:Date.now(),partnerSource:"approved-partner-feed"}
 it("registers three legitimate authorized-store candidates",()=>{
  expect(OFFICIAL_SHOPS.map(x=>x.id)).toEqual(["fanatical","gmg","humble"])
  expect(validateAuthorizedOffer(q)).toBe(true)
 })
 it("rejects unsupported merchant, fake domains, dlc, regions and expired quotes",()=>{
  expect(validateAuthorizedOffer({...q,productUrl:"https://fanatical.com.evil.example/"})).toBe(false)
  expect(validateAuthorizedOffer({...q,title:"Pathfinder DLC upgrade"})).toBe(false)
  expect(validateAuthorizedOffer({...q,region:"US" as "EU"})).toBe(false)
  expect(validateAuthorizedOffer({...q,observedAt:Date.now()-25*60*60*1000})).toBe(false)
  expect(validateAuthorizedOffer({...q,priceCents:0})).toBe(false)
  expect(validateAuthorizedOffer({...q,partnerSource:""})).toBe(false)
 })
})
