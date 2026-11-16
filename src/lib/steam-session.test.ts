import {beforeEach,afterEach,describe,expect,it} from "vitest"
import {getSteamToken,clearSteamToken,STEAM_SESSION_KEY,steamLoginUrl,rememberSteamId,getRememberedSteamId,STEAM_ID_KEY} from "./steam-session"
describe("Steam OpenID session shared by Radar and Wishlist",()=>{
 const original=window.location.href
 beforeEach(()=>{clearSteamToken();window.history.replaceState({},"","/osobni-radar")})
 afterEach(()=>{clearSteamToken();window.history.replaceState({},"",original)})
 it("consumes the Steam redirect fragment on personal radar without leaving credentials in URL",()=>{
   window.history.replaceState({},"","/osobni-radar#steam_session=test-session-value")
   expect(getSteamToken()).toBe("test-session-value")
   expect(window.location.hash).toBe("")
   expect(window.location.pathname).toBe("/osobni-radar")
   expect(window.sessionStorage.getItem(STEAM_SESSION_KEY)).toBe("test-session-value")
 })
 it("reuses a signed session from Radar on Steam Wishlist without another login",()=>{
   window.history.replaceState({},"","/osobni-radar#steam_session=existing-session")
   expect(getSteamToken()).toBe("existing-session")
   window.history.replaceState({},"","/steam-wishlist")
   expect(getSteamToken()).toBe("existing-session")
   clearSteamToken()
   expect(getSteamToken()).toBeNull()
 })
 it("starts the local Steam OpenID flow with a fixed return destination",()=>{
   const radar=new URL(steamLoginUrl("radar"),window.location.origin)
   expect(radar.pathname).toBe("/steam/login")
   expect(radar.searchParams.get("next")).toBe("radar")
   const wishlist=new URL(steamLoginUrl("wishlist"),window.location.origin)
   expect(wishlist.pathname).toBe("/steam/login")
   expect(wishlist.searchParams.get("next")).toBe("wishlist")
   expect(steamLoginUrl("radar")).not.toContain("convex")
 })
 it("remembers a verified account identifier without treating it as a login",()=>{
   const originalStorage=Object.getOwnPropertyDescriptor(window,"localStorage")
   const values=new Map<string,string>()
   Object.defineProperty(window,"localStorage",{configurable:true,value:{setItem:(key:string,value:string)=>values.set(key,value),getItem:(key:string)=>values.get(key)??null}})
   try {
     rememberSteamId("76561198000000001")
     clearSteamToken()
     expect(getRememberedSteamId()).toBe("76561198000000001")
     expect(getSteamToken()).toBeNull()
     rememberSteamId("invalid")
     expect(values.get(STEAM_ID_KEY)).toBe("76561198000000001")
   } finally {
     if(originalStorage)Object.defineProperty(window,"localStorage",originalStorage)
   }
 })
})
