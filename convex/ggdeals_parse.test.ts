import {describe,expect,it} from "vitest"
import {parseGGDealsPrices} from "./ggdeals_parse"

const appid=1086940
const response={
  success:true,
  data:{
    "1086940":{
      title:"Baldur's Gate 3",
      url:"https://gg.deals/game/baldurs-gate-3/",
      prices:{
        currentRetail:"39.99",currentKeyshops:"25.4",
        historicalRetail:"20.00",historicalKeyshops:"10.99",currency:"EUR",
      },
    },
  },
}
describe("GG.deals API response validation",()=>{
  it("parses current and historical lowest retail/keyshop EUR prices with no rounding errors",()=>{
    expect(parseGGDealsPrices(response,appid)).toEqual({
      appid,title:"Baldur's Gate 3",url:"https://gg.deals/game/baldurs-gate-3/",currency:"EUR",
      currentRetailCents:3999,currentKeyshopsCents:2540,
      historicalRetailCents:2000,historicalKeyshopsCents:1099,
    })
  })
  it("returns null if GG.deals doesn't list the Steam App ID",()=>{
    expect(parseGGDealsPrices({success:true,data:{[appid]:null}},appid)).toBeNull()
  })
  it("keeps absent prices as unavailable instead of guessing a zero",()=>{
    const payload={success:true,data:{[appid]:{
      title:"Example",url:"https://gg.deals/game/test/",
      prices:{currentRetail:null,currentKeyshops:"",historicalRetail:"abc",historicalKeyshops:"0.00",currency:"EUR"},
    }}}
    const value=parseGGDealsPrices(payload,appid)
    expect(value?.currentRetailCents).toBeNull()
    expect(value?.currentKeyshopsCents).toBeNull()
    expect(value?.historicalRetailCents).toBeNull()
    expect(value?.historicalKeyshopsCents).toBe(0)
  })
  it("never passes a third-party or javascript URL through to the UI",()=>{
    const payload={success:true,data:{[appid]:{
      title:"Test",url:"https://evil.example/steal",prices:{currency:"EUR"},
    }}}
    expect(parseGGDealsPrices(payload,appid)?.url).toBe("https://gg.deals/steam/app/"+appid+"/")
  })
  it("rejects bad or untrusted payloads",()=>{
    expect(()=>parseGGDealsPrices({},appid)).toThrow()
    expect(()=>parseGGDealsPrices({success:false,data:{}},appid)).toThrow()
    expect(()=>parseGGDealsPrices({success:true,data:{[appid]:{prices:{currency:"!"}}}},appid)).toThrow()
  })
})
