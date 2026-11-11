import {describe,expect,it} from "vitest"
import {steamLoginDestination,steamLoginState,steamLoginReturnPath,steamLoginClientParam,steamLoginClientFromState} from "./steam_login_redirect"

describe("safe Steam OpenID return to originating page",()=>{
 const nonce="random-cryptographic-nonce-123456789abcdef"
 it("returns personal radar only for explicit supported destination",()=>{
   const state=steamLoginState(nonce,steamLoginDestination("radar"))
   expect(state).toBe(nonce+".r")
   expect(steamLoginReturnPath(state)).toBe("/osobni-radar")
 })
 it("keeps wishlist login unchanged and rejects arbitrary target URLs",()=>{
   for(const next of [null,"wishlist","/osobni-radar","https://evil.example","//evil.example","../settings"]){
     const state=steamLoginState(nonce,steamLoginDestination(next))
     expect(steamLoginReturnPath(state)).toBe("/steam-wishlist")
   }
 })
 it("returns to published site only for explicit live client marker in CSRF state",()=>{
   const live=steamLoginState(nonce,steamLoginDestination("radar"),steamLoginClientParam("live"))
   expect(live.endsWith(".l.r")).toBe(true)
   expect(steamLoginClientFromState(live)).toBe("live")
   expect(steamLoginReturnPath(live)).toBe("/osobni-radar")
   expect(steamLoginClientFromState(steamLoginState(nonce,"radar"))).toBe("preview")
   expect(steamLoginClientFromState(null)).toBe("preview")
   expect(steamLoginClientParam("https://evil.example")).toBe("preview")
 })
 it("untrusted absent/modified states never redirect to radar",()=>{
   expect(steamLoginReturnPath(null)).toBe("/steam-wishlist")
   expect(steamLoginReturnPath("not-a-valid-state")).toBe("/steam-wishlist")
 })
})
