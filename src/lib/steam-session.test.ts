import {beforeEach,afterEach,describe,expect,it} from "vitest"
import {getSteamToken,clearSteamToken,STEAM_SESSION_KEY,steamLoginUrl} from "./steam-session"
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
})
