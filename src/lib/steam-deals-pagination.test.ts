import {describe,expect,it} from "vitest"
import {DEALS_PAGE_SIZE,appendUniqueGames,nextSteamDealsStart} from "./steam-deals-pagination"
describe("Steam discounts without local database",()=>{
  it("loads 100 per page instead of limiting results to 40",()=>{
    expect(DEALS_PAGE_SIZE).toBe(100)
    expect(nextSteamDealsStart(0,100,13825)).toBe(100)
    expect(nextSteamDealsStart(100,100,13825)).toBe(200)
    expect(nextSteamDealsStart(200,100,13825)).toBe(300)
  })
  it("finishes only at total listings or when Steam returns empty",()=>{
    expect(nextSteamDealsStart(13800,25,13825)).toBeNull()
    expect(nextSteamDealsStart(100,0,13825)).toBeNull()
    expect(nextSteamDealsStart(0,100,null)).toBe(100)
    expect(nextSteamDealsStart(100,90,null)).toBeNull()
  })
  it("deduplicates changing Steam result positions across pages",()=>{
    const all=appendUniqueGames([{appid:1},{appid:2}],[{appid:2},{appid:3},{appid:3},{appid:4}])
    expect(all.map(g=>g.appid)).toEqual([1,2,3,4])
  })
  it("does not mutate earlier games or replace previously enriched objects",()=>{
    const original={appid:1,name:"Enriched",tags:["RPG"]}
    const first=[original]
    const appended=appendUniqueGames(first,[{appid:1,name:"Duplicate",tags:[]},{appid:3,name:"New",tags:[]}])
    expect(appended[0]).toBe(original)
    expect(first).toHaveLength(1)
  })
})
