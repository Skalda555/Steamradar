import {beforeEach,afterEach,describe,expect,it} from "vitest"
import {getSteamToken,clearSteamToken,STEAM_SESSION_KEY,steamSiteUrl,steamLoginUrl} from "./steam-session"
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
 it("selects live client only on exact published hostname",()=>{
   const site="https://example.convex.site"
   expect(new URL(steamLoginUrl(site,"radar","yuj96dzjg3wszk91v8a0ekxx.macaly.app")).searchParams.get("client")).toBe("live")
   expect(new URL(steamLoginUrl(site,"radar","yuj96dzjg3wszk91v8a0ekxx.macaly.dev")).searchParams.get("client")).toBeNull()
   expect(new URL(steamLoginUrl(site,"wishlist","yuj96dzjg3wszk91v8a0ekxx.macaly.app")).searchParams.get("next")).toBeNull()
   expect(new URL(steamLoginUrl(site,"radar","evil.example")).searchParams.get("client")).toBeNull()
 })
 it("resolves only configured Convex site base URL",()=>{
   expect(steamSiteUrl({VITE_CONVEX_SITE_URL:"https://example.convex.site"})).toBe("https://example.convex.site")
   expect(steamSiteUrl({VITE_CONVEX_URL:"https://example.convex.cloud"})).toBe("https://example.convex.site")
 })
})
