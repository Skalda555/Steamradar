/** Steam OpenID returns the signed session in a URL fragment, never in search params.
 * Consume immediately on the receiving route and share the session across both Steam pages.
 */
export const STEAM_SESSION_KEY="gameradar:steam-session"
const PUBLISHED_HOST="yuj96dzjg3wszk91v8a0ekxx.macaly.app"
export function steamLoginUrl(site:string,destination:"radar"|"wishlist",host:string):string {
  const url=new URL("/steam/login",site)
  if(destination==="radar")url.searchParams.set("next","radar")
  if(host===PUBLISHED_HOST)url.searchParams.set("client","live")
  return url.toString()
}
export function steamSiteUrl(env:{VITE_CONVEX_SITE_URL?:string;VITE_CONVEX_URL?:string}):string {
  return env.VITE_CONVEX_SITE_URL
    || String(env.VITE_CONVEX_URL||"").replace(".convex.cloud",".convex.site")
}
export function getSteamToken():string|null {
  if(typeof window==="undefined")return null
  const hash=new URLSearchParams(window.location.hash.slice(1))
  const token=hash.get("steam_session")
  if(token){
    window.sessionStorage.setItem(STEAM_SESSION_KEY,token)
    window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search)
    return token
  }
  return window.sessionStorage.getItem(STEAM_SESSION_KEY)
}
export function clearSteamToken():void {
  if(typeof window!=="undefined")window.sessionStorage.removeItem(STEAM_SESSION_KEY)
}
