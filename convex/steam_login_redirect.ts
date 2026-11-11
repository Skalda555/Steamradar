/** The redirect is chosen only from two fixed routes, never from a user-provided URL.
 * The OpenID state is a random nonce plus a server-chosen destination marker.
 * The complete state is stored in the original HttpOnly SameSite nonce cookie.
 */
export type SteamLoginDestination = "radar" | "wishlist"
export type SteamLoginClient = "preview" | "live"
export function steamLoginClientParam(input:string|null):SteamLoginClient{
  return input==="live" ? "live" : "preview"
}
export function steamLoginDestination(input: string | null): SteamLoginDestination {
  return input === "radar" ? "radar" : "wishlist"
}
export function steamLoginState(nonce: string,destination:SteamLoginDestination,client:SteamLoginClient="preview"):string {
  return nonce + (client==="live"?".l":"") + (destination === "radar" ? ".r" : ".w")
}
export function steamLoginClientFromState(state:string|null):SteamLoginClient {
  return typeof state==="string" && /\.l\.[rw]$/.test(state) ? "live" : "preview"
}
export function steamLoginReturnPath(state:string|null):"/osobni-radar"|"/steam-wishlist" {
  return typeof state==="string" && state.endsWith(".r") ? "/osobni-radar" : "/steam-wishlist"
}
